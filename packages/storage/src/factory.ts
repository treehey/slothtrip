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
  WorkspaceRecord
} from "./types.js";

/**
 * Delegates to Dexie until quota/unavailability occurs, then preserves the current in-memory
 * workspace while returning the original structured failure to the caller.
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
        get: (id) => this.active.workspaces.get(id),
        save: (workspace) => this.saveWorkspace(workspace),
        remove: (id) => this.active.workspaces.remove(id),
        getMostRecent: () => this.active.workspaces.getMostRecent(),
        commitImport: (decision: ImportCommitDecision) =>
          this.active.workspaces.commitImport(decision)
      },
      snapshots: {
        create: (snapshot: SnapshotRecord) => this.active.snapshots.create(snapshot),
        list: (workspaceId) => this.active.snapshots.list(workspaceId),
        restore: (snapshotId) => this.active.snapshots.restore(snapshotId)
      },
      importPreviews: {
        get: (id) => this.active.importPreviews.get(id),
        save: (preview: ImportPreviewSaveInput) => this.active.importPreviews.save(preview)
      },
      providerCache: {
        get: (providerId, requestFingerprint) =>
          this.active.providerCache.get(providerId, requestFingerprint),
        save: (entry: ProviderCacheRecord) => this.active.providerCache.save(entry)
      },
      settings: {
        get: (key) => this.active.settings.get(key),
        set: (record: SettingRecord) => this.active.settings.set(record)
      },
      clearWorkspace: (id) => this.active.clearWorkspace(id),
      cleanup: (now) => this.active.cleanup(now),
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

  private async saveWorkspace(workspace: WorkspaceRecord) {
    const saved = await this.active.workspaces.save(workspace);
    if (
      this.active === this.dexie &&
      !saved.ok &&
      (saved.error.kind === "quota" || saved.error.kind === "unavailable")
    ) {
      this.failure = saved.error;
      const memorySaved = await this.memory.workspaces.save(workspace);
      if (memorySaved.ok) this.active = this.memory;
    }
    return saved;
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
  if (opened.ok)
    return new RuntimeFailoverBackend(dexie, new MemoryStorage(memoryOptions(options)));
  dexie.close();
  return {
    kind: "memory",
    repositories: new MemoryStorage(memoryOptions(options)),
    unavailableReason: opened.error
  };
}
