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
 * and replaces that shadow, so instance-local clocks and snapshot sequences cannot drift. On
 * quota/unavailability it replays the failed mutation only against a known-current shadow.
 */
class RuntimeFailoverBackend implements StorageBackend {
  private active: DexieStorage | MemoryStorage;
  private failure: StorageError | undefined;
  private shadowReady = true;
  private shadowFailure: StorageError | undefined;
  private operationTail: Promise<void> = Promise.resolve();
  readonly repositories: StorageRepositories;

  constructor(
    private readonly dexie: DexieStorage,
    private readonly memory: MemoryStorage,
    initialShadow: { ready: boolean; error?: StorageError }
  ) {
    this.active = dexie;
    this.shadowReady = initialShadow.ready;
    this.shadowFailure = initialShadow.error;
    this.repositories = {
      workspaces: {
        get: (id) =>
          this.read(
            () => this.dexie.workspaces.get(id),
            () => this.memory.workspaces.get(id)
          ),
        save: (workspace) =>
          this.mutate(
            () => this.dexie.workspaces.save(workspace),
            () => this.memory.workspaces.save(workspace)
          ),
        remove: (id) =>
          this.mutate(
            () => this.dexie.workspaces.remove(id),
            () => this.memory.workspaces.remove(id)
          ),
        getMostRecent: () =>
          this.read(
            () => this.dexie.workspaces.getMostRecent(),
            () => this.memory.workspaces.getMostRecent()
          ),
        commitImport: (decision: ImportCommitDecision) =>
          this.mutate(
            () => this.dexie.workspaces.commitImport(decision),
            () => this.memory.workspaces.commitImport(decision)
          )
      },
      snapshots: {
        create: (snapshot: SnapshotRecord) =>
          this.mutate(
            () => this.dexie.snapshots.create(snapshot),
            () => this.memory.snapshots.create(snapshot)
          ),
        list: (workspaceId) =>
          this.read(
            () => this.dexie.snapshots.list(workspaceId),
            () => this.memory.snapshots.list(workspaceId)
          ),
        restore: (snapshotId) =>
          this.mutate(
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
          this.mutate(
            () => this.dexie.importPreviews.save(preview),
            () => this.memory.importPreviews.save(preview)
          )
      },
      providerCache: {
        get: (providerId, requestFingerprint) =>
          this.mutate(
            () => this.dexie.providerCache.get(providerId, requestFingerprint),
            () => this.memory.providerCache.get(providerId, requestFingerprint)
          ),
        save: (entry: ProviderCacheRecord) =>
          this.mutate(
            () => this.dexie.providerCache.save(entry),
            () => this.memory.providerCache.save(entry)
          )
      },
      settings: {
        get: (key) =>
          this.read(
            () => this.dexie.settings.get(key),
            () => this.memory.settings.get(key)
          ),
        set: (record: SettingRecord) =>
          this.mutate(
            () => this.dexie.settings.set(record),
            () => this.memory.settings.set(record)
          )
      },
      clearWorkspace: (id) =>
        this.mutate(
          () => this.dexie.clearWorkspace(id),
          () => this.memory.clearWorkspace(id)
        ),
      cleanup: (now) =>
        this.mutate(
          () => this.dexie.cleanup(now),
          () => this.memory.cleanup(now)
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
    durable: () => Promise<StorageResult<T>>,
    shadow: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    return this.enqueueOperation(() => this.runMutation(durable, shadow));
  }

  private async runMutation<T>(
    durable: () => Promise<StorageResult<T>>,
    shadow: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    if (this.active === this.memory) return shadow();
    const result = await durable();
    if (result.ok) {
      await this.resynchronizeShadow();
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
  private async resynchronizeShadow(): Promise<void> {
    const exported = await this.dexie.exportForFailover();
    if (!exported.ok) {
      this.markShadowUnavailable(exported.error);
      return;
    }
    const hydrated = this.memory.hydrateForFailover(exported.value);
    if (!hydrated.ok) {
      this.markShadowUnavailable(hydrated.error);
      return;
    }
    this.shadowReady = true;
    this.shadowFailure = undefined;
  }

  /** Never switch to a stale shadow: the original durable failure stays observable instead. */
  private async failover<T>(
    error: StorageError,
    replay: () => Promise<StorageResult<T>>
  ): Promise<void> {
    this.failure = error;
    if (!this.shadowReady) return;
    const replayed = await replay();
    if (!replayed.ok) {
      this.markShadowUnavailable(replayed.error);
      return;
    }
    this.dexie.close();
    this.active = this.memory;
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
    const exported = await dexie.exportForFailover();
    if (exported.ok) {
      const hydrated = memory.hydrateForFailover(exported.value);
      if (hydrated.ok) return new RuntimeFailoverBackend(dexie, memory, { ready: true });
      return new RuntimeFailoverBackend(dexie, memory, { ready: false, error: hydrated.error });
    }
    if (exported.error.kind === "quota" || exported.error.kind === "unavailable") {
      dexie.close();
      return { kind: "memory", repositories: memory, unavailableReason: exported.error };
    }
    return new RuntimeFailoverBackend(dexie, memory, { ready: false, error: exported.error });
  }
  dexie.close();
  return {
    kind: "memory",
    repositories: new MemoryStorage(memoryOptions(options)),
    unavailableReason: opened.error
  };
}
