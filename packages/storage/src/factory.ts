import { asStorageError, clone, type StorageMutationTrace } from "./base.js";
import { DexieStorage } from "./dexie.js";
import { MemoryStorage } from "./memory.js";
import type {
  ImportCommitDecision,
  ImportPreviewSaveInput,
  ProviderCacheRecord,
  SettingRecord,
  SnapshotRecord,
  StorageBackend,
  StorageError,
  StorageFactoryOptions,
  StorageRepositories,
  StorageResult
} from "./types.js";

/**
 * Keeps a warm in-memory shadow of every repository. Every successful Dexie mutation exports
 * and replaces that shadow, so instance-local clocks and snapshot sequences cannot drift. If a
 * successful durable mutation cannot be exported because storage became unavailable, its captured
 * generation trace replays the same operation against the known-current shadow before failover.
 * This is session-consistent for repository calls made through one createStorage() backend; M3
 * deliberately does not synchronize independent writes from other browser tabs or processes.
 */
class RuntimeFailoverBackend implements StorageBackend {
  private active: DexieStorage | MemoryStorage;
  private failure: StorageError | undefined;
  private shadowReady = true;
  /** Whether Memory still holds the exact state at the start of the pending replay journal. */
  private shadowBaseReady = true;
  private shadowFailure: StorageError | undefined;
  private shadowJournal: Array<{
    operation: StorageError["operation"];
    trace: StorageMutationTrace;
    replay: () => Promise<StorageResult<unknown>>;
  }> = [];
  private operationTail: Promise<void> = Promise.resolve();
  readonly repositories: StorageRepositories;

  constructor(
    private readonly dexie: DexieStorage,
    private readonly memory: MemoryStorage,
    initialShadow: { ready: boolean; error?: StorageError }
  ) {
    this.active = dexie;
    this.shadowReady = initialShadow.ready;
    this.shadowBaseReady = initialShadow.ready;
    this.shadowFailure = initialShadow.error;
    this.repositories = {
      workspaces: {
        get: (id) =>
          this.read(
            () => this.dexie.workspaces.get(id),
            () => this.memory.workspaces.get(id)
          ),
        save: (workspace) =>
          this.mutateInput(
            "workspace.save",
            workspace,
            (input) => this.dexie.workspaces.save(input),
            (input) => this.memory.workspaces.save(input)
          ),
        remove: (id) =>
          this.mutate(
            "workspace.remove",
            () => this.dexie.workspaces.remove(id),
            () => this.memory.workspaces.remove(id)
          ),
        getMostRecent: () =>
          this.read(
            () => this.dexie.workspaces.getMostRecent(),
            () => this.memory.workspaces.getMostRecent()
          ),
        commitImport: (decision: ImportCommitDecision) =>
          this.mutateInput(
            "workspace.commitImport",
            decision,
            (input) => this.dexie.workspaces.commitImport(input),
            (input) => this.memory.workspaces.commitImport(input)
          )
      },
      snapshots: {
        create: (snapshot: SnapshotRecord) =>
          this.mutateInput(
            "snapshot.create",
            snapshot,
            (input) => this.dexie.snapshots.create(input),
            (input) => this.memory.snapshots.create(input)
          ),
        list: (workspaceId) =>
          this.read(
            () => this.dexie.snapshots.list(workspaceId),
            () => this.memory.snapshots.list(workspaceId)
          ),
        restore: (snapshotId) =>
          this.mutate(
            "snapshot.restore",
            () => this.dexie.snapshots.restore(snapshotId),
            () => this.memory.snapshots.restore(snapshotId)
          )
      },
      importPreviews: {
        get: (id) =>
          this.read(
            () => this.dexie.importPreviews.get(id),
            () => this.memory.importPreviews.get(id)
          ),
        save: (preview: ImportPreviewSaveInput) =>
          this.mutateInput(
            "preview.save",
            preview,
            (input) => this.dexie.importPreviews.save(input),
            (input) => this.memory.importPreviews.save(input)
          )
      },
      providerCache: {
        get: (providerId, requestFingerprint) =>
          this.mutate(
            "providerCache",
            () => this.dexie.providerCache.get(providerId, requestFingerprint),
            () => this.memory.providerCache.get(providerId, requestFingerprint)
          ),
        save: (entry: ProviderCacheRecord) =>
          this.mutateInput(
            "providerCache",
            entry,
            (input) => this.dexie.providerCache.save(input),
            (input) => this.memory.providerCache.save(input)
          )
      },
      settings: {
        get: (key) =>
          this.read(
            () => this.dexie.settings.get(key),
            () => this.memory.settings.get(key)
          ),
        set: (record: SettingRecord) =>
          this.mutateInput(
            "settings",
            record,
            (input) => this.dexie.settings.set(input),
            (input) => this.memory.settings.set(input)
          )
      },
      clearWorkspace: (id) =>
        this.mutate(
          "workspace.remove",
          () => this.dexie.clearWorkspace(id),
          () => this.memory.clearWorkspace(id)
        ),
      cleanup: (now) =>
        this.mutateInput(
          "cleanup",
          now,
          (input) => this.dexie.cleanup(input),
          (input) => this.memory.cleanup(input)
        ),
      close: () => {
        this.dexie.close();
        this.memory.close();
      }
    };
  }

  get kind(): "dexie" | "memory" {
    return this.active === this.dexie ? "dexie" : "memory";
  }

  get runtimeFailure(): StorageError | undefined {
    return this.failure;
  }

  get fallbackReady(): boolean {
    return this.active === this.memory || this.shadowReady;
  }

  get fallbackError(): StorageError | undefined {
    return this.shadowFailure;
  }

  private async read<T>(
    durable: () => Promise<StorageResult<T>>,
    shadow: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    return this.enqueueOperation(() => this.runRead(durable, shadow));
  }

  private async runRead<T>(
    durable: () => Promise<StorageResult<T>>,
    shadow: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    if (this.active === this.memory) return shadow();
    const result = await durable();
    if (!this.shouldFailover(result)) return result;
    await this.failover(result.error, shadow);
    return result;
  }

  private async mutate<T>(
    operation: StorageError["operation"],
    durable: () => Promise<StorageResult<T>>,
    shadow: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    return this.enqueueOperation(() => this.runMutation(operation, durable, shadow));
  }

  /** Clones mutable public inputs before enqueueing so journal replays cannot observe later edits. */
  private mutateInput<I, T>(
    operation: StorageError["operation"],
    input: I,
    durable: (input: I) => Promise<StorageResult<T>>,
    shadow: (input: I) => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    let frozenInput: I;
    try {
      frozenInput = clone(input);
    } catch (error) {
      return Promise.resolve({ ok: false, error: asStorageError(operation, error) });
    }
    return this.mutate(
      operation,
      () => durable(frozenInput),
      () => shadow(frozenInput)
    );
  }

  private async runMutation<T>(
    operation: StorageError["operation"],
    durable: () => Promise<StorageResult<T>>,
    shadow: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    if (this.active === this.memory) return shadow();
    const captured = await this.dexie.captureMutationTrace(operation, durable);
    const result = captured.result;
    if (result.ok) {
      this.shadowJournal.push({ operation, trace: captured.trace, replay: shadow });
      const synchronized = await this.resynchronizeShadow();
      if (!synchronized.ok && this.shouldFailover(synchronized))
        await this.failoverAfterDurableSuccess(synchronized.error);
      return result;
    }
    if (this.shouldFailover(result)) {
      await this.failover(result.error, shadow);
      return result;
    }
    return result;
  }

  /**
   * Serializes every repository operation, including reads that can trigger failover. This keeps
   * a blocked durable read from switching to an older shadow while a later write is resynchronizing.
   */
  private enqueueOperation<T>(action: () => Promise<StorageResult<T>>): Promise<StorageResult<T>> {
    const queued = this.operationTail.then(action, action);
    this.operationTail = queued.then(
      () => undefined,
      () => undefined
    );
    return queued;
  }

  /** A durable success remains successful even if its safety shadow cannot be refreshed. */
  private async resynchronizeShadow(): Promise<StorageResult<void>> {
    const exported = await this.dexie.exportForFailover();
    if (!exported.ok) {
      this.markShadowUnavailable(exported.error);
      return exported;
    }
    const hydrated = this.memory.hydrateForFailover(exported.value);
    if (!hydrated.ok) {
      this.markShadowUnavailable(hydrated.error);
      return hydrated;
    }
    this.shadowReady = true;
    this.shadowBaseReady = true;
    this.shadowFailure = undefined;
    this.shadowJournal = [];
    return { ok: true, value: undefined };
  }

  /**
   * An export failure after a durable commit is recoverable only when the exact pre-mutation
   * shadow can apply the same captured timestamps and snapshot ids. The durable success remains
   * visible to the caller while the runtime transitions to the reconstructed memory state.
   */
  private async failoverAfterDurableSuccess(error: StorageError): Promise<void> {
    this.failure = error;
    if (!(await this.reconstructShadowFromJournal())) return;
    this.dexie.close();
    this.active = this.memory;
  }

  /** Never switch to a stale shadow: the original durable failure stays observable instead. */
  private async failover<T>(
    error: StorageError,
    replay: () => Promise<StorageResult<T>>
  ): Promise<void> {
    this.failure = error;
    if (!this.shadowReady && !(await this.reconstructShadowFromJournal())) return;
    const replayed = await replay();
    if (!replayed.ok) {
      this.markShadowUnavailable(replayed.error);
      return;
    }
    this.dexie.close();
    this.active = this.memory;
  }

  /** Replays every durable success since the last exact Dexie export before changing backends. */
  private async reconstructShadowFromJournal(): Promise<boolean> {
    if (!this.shadowBaseReady) return false;
    const base = this.memory.exportForFailover();
    if (!base.ok) {
      this.shadowBaseReady = false;
      this.markShadowUnavailable(base.error);
      return false;
    }
    for (const entry of this.shadowJournal) {
      const replayed = await this.memory.replayMutationTrace(
        entry.operation,
        entry.trace,
        entry.replay
      );
      if (!replayed.ok) {
        const rolledBack = this.memory.hydrateForFailover(base.value);
        if (!rolledBack.ok) {
          this.shadowBaseReady = false;
          this.markShadowUnavailable(rolledBack.error);
          return false;
        }
        this.markShadowUnavailable(replayed.error);
        return false;
      }
    }
    this.shadowJournal = [];
    this.shadowReady = true;
    this.shadowFailure = undefined;
    return true;
  }

  private markShadowUnavailable(error: StorageError): void {
    this.shadowReady = false;
    this.shadowFailure = error;
  }

  private shouldFailover<T>(
    result: StorageResult<T>
  ): result is { ok: false; error: StorageError } {
    return !result.ok && (result.error.kind === "quota" || result.error.kind === "unavailable");
  }
}

function memoryOptions(options: StorageFactoryOptions): StorageFactoryOptions {
  const {
    operationFailureInjector: ignoredOperationFailure,
    failoverSnapshotFailureInjector: ignoredSnapshotFailure,
    failoverSnapshotObserver: ignoredSnapshotObserver,
    ...memory
  } = options;
  void ignoredOperationFailure;
  void ignoredSnapshotFailure;
  void ignoredSnapshotObserver;
  return memory;
}

/** Opens IndexedDB when possible and otherwise returns a fully usable memory repository set. */
export async function createStorage(options: StorageFactoryOptions = {}): Promise<StorageBackend> {
  if (options.forceMemory || typeof indexedDB === "undefined")
    return {
      kind: "memory",
      repositories: new MemoryStorage(memoryOptions(options)),
      unavailableReason: {
        kind: "unavailable",
        operation: "open",
        message: "IndexedDB is unavailable."
      }
    };
  const dexie = new DexieStorage(options);
  const opened = await dexie.open();
  if (opened.ok) {
    const memory = new MemoryStorage(memoryOptions(options));
    let exported = await dexie.exportForFailover();
    // A first quota/unavailable export can be transient; retry before hiding readable durable data.
    if (!exported.ok && (exported.error.kind === "quota" || exported.error.kind === "unavailable"))
      exported = await dexie.exportForFailover();
    if (exported.ok) {
      const hydrated = memory.hydrateForFailover(exported.value);
      if (hydrated.ok) return new RuntimeFailoverBackend(dexie, memory, { ready: true });
      return new RuntimeFailoverBackend(dexie, memory, { ready: false, error: hydrated.error });
    }
    // An export failure does not prove individual durable repository reads are unavailable.
    // Keep Dexie readable and refuse stale-memory failover until a later resynchronization succeeds.
    return new RuntimeFailoverBackend(dexie, memory, { ready: false, error: exported.error });
  }
  dexie.close();
  return {
    kind: "memory",
    repositories: new MemoryStorage(memoryOptions(options)),
    unavailableReason: opened.error
  };
}
