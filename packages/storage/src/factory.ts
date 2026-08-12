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
 * Keeps a warm in-memory shadow of every repository. On quota/unavailability it replays the
 * already-mirrored call against that shadow, switches backend, and still exposes the original
 * structured durable failure to prevent a false “saved” label.
 */
class RuntimeFailoverBackend implements StorageBackend {
  private active: DexieStorage | MemoryStorage;
  private failure: StorageError | undefined;
  readonly repositories: StorageRepositories;

  constructor(
    private readonly dexie: DexieStorage,
    private readonly memory: MemoryStorage
  ) {
    this.active = dexie;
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

  private async read<T>(
    durable: () => Promise<StorageResult<T>>,
    shadow: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    if (this.active === this.memory) return shadow();
    const result = await durable();
    if (!this.shouldFailover(result)) return result;
    this.activateMemory(result.error);
    return result;
  }

  private async mutate<T>(
    durable: () => Promise<StorageResult<T>>,
    shadow: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    if (this.active === this.memory) return shadow();
    const before = this.memory.exportForFailover();
    if (!before.ok) return before;
    const shadowed = await shadow();
    if (!shadowed.ok) return shadowed;
    const result = await durable();
    if (result.ok) return result;
    const durableError = result.error;
    if (this.shouldFailover(result)) {
      this.activateMemory(durableError);
      return result;
    }
    const restored = this.memory.hydrateForFailover(before.value);
    if (!restored.ok) this.activateMemory(durableError);
    return result;
  }

  private activateMemory(error: StorageError): void {
    this.failure = error;
    this.dexie.close();
    this.active = this.memory;
  }

  private shouldFailover<T>(
    result: StorageResult<T>
  ): result is { ok: false; error: StorageError } {
    return !result.ok && (result.error.kind === "quota" || result.error.kind === "unavailable");
  }
}

function memoryOptions(options: StorageFactoryOptions): StorageFactoryOptions {
  const { operationFailureInjector: ignored, ...memory } = options;
  void ignored;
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
      if (hydrated.ok) return new RuntimeFailoverBackend(dexie, memory);
      dexie.close();
      return { kind: "memory", repositories: memory, unavailableReason: hydrated.error };
    }
    dexie.close();
    return { kind: "memory", repositories: memory, unavailableReason: exported.error };
  }
  dexie.close();
  return {
    kind: "memory",
    repositories: new MemoryStorage(memoryOptions(options)),
    unavailableReason: opened.error
  };
}
