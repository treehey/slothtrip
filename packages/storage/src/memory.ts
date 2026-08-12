import {
  BaseStorage,
  asStorageError,
  cacheId,
  clone,
  cloneOptional,
  compareSnapshotsNewestFirst,
  compareSnapshotsForRetention,
  normalizeTimestampFields,
  ok,
  sanitizeStoredImportPreview,
  StorageException,
  validateImportCommitDecision,
  validateImportPreviewSaveInput
} from "./base.js";
import {
  MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES,
  type ImportCommitDecision,
  type ImportPreviewSaveInput,
  type ProviderCacheRecord,
  type SettingRecord,
  type SnapshotRecord,
  type StorageCleanupResult,
  type StorageOperation,
  type StorageOptions,
  type StorageResult,
  type StorageStateSnapshot,
  type StoredImportPreview,
  type WorkspaceRecord
} from "./types.js";

type MemoryState = {
  workspaces: Map<string, WorkspaceRecord>;
  snapshots: Map<string, SnapshotRecord>;
  importPreviews: Map<string, StoredImportPreview>;
  providerCache: Map<string, ProviderCacheRecord>;
  settings: Map<string, SettingRecord>;
};

const empty = (): MemoryState => ({
  workspaces: new Map(),
  snapshots: new Map(),
  importPreviews: new Map(),
  providerCache: new Map(),
  settings: new Map()
});
const copy = (state: MemoryState): MemoryState => ({
  workspaces: new Map([...state.workspaces].map(([key, value]) => [key, clone(value)])),
  snapshots: new Map([...state.snapshots].map(([key, value]) => [key, clone(value)])),
  importPreviews: new Map([...state.importPreviews].map(([key, value]) => [key, clone(value)])),
  providerCache: new Map([...state.providerCache].map(([key, value]) => [key, clone(value)])),
  settings: new Map([...state.settings].map(([key, value]) => [key, clone(value)]))
});

/** Enforces both the opaque primary id and provider/request identity as unique cache keys. */
function putProviderCache(state: MemoryState, entry: ProviderCacheRecord): void {
  const identity = cacheId(entry.providerId, entry.requestFingerprint);
  for (const [key, existing] of state.providerCache)
    if (existing.id === entry.id || key === identity) state.providerCache.delete(key);
  state.providerCache.set(identity, entry);
}

/** In-memory implementation for unavailable IndexedDB and deterministic repository contract tests. */
export class MemoryStorage extends BaseStorage {
  private state = empty();

  readonly workspaces = {
    get: async (id: string) =>
      this.result("workspace.get", async () => cloneOptional(this.state.workspaces.get(id))),
    save: async (record: WorkspaceRecord) =>
      this.result("workspace.save", async () => {
        const injected = this.failOperation("workspace.save");
        if (injected !== undefined) await injected;
        const saved = normalizeTimestampFields(record, ["updatedAt"]);
        this.state.workspaces.set(saved.id, saved);
        return clone(saved);
      }),
    remove: async (id: string) => this.clearWorkspace(id),
    getMostRecent: async () =>
      this.result("workspace.get", async () => {
        const recent = this.state.settings.get("recentWorkspaceId");
        return recent === undefined || typeof recent.value !== "string"
          ? undefined
          : cloneOptional(this.state.workspaces.get(recent.value));
      }),
    commitImport: async (decision: ImportCommitDecision) => this.commitImport(decision)
  };

  readonly snapshots = {
    create: async (snapshot: SnapshotRecord) =>
      this.result("snapshot.create", async () => {
        const transaction = copy(this.state);
        const saved = normalizeTimestampFields(snapshot, ["createdAt"]);
        transaction.snapshots.set(saved.id, saved);
        const injected = this.fail("before-create-retention");
        if (injected !== undefined) await injected;
        this.trim(transaction);
        this.state = transaction;
        return clone(saved);
      }),
    list: async (workspaceId: string) =>
      this.result("snapshot.list", async () =>
        clone(
          [...this.state.snapshots.values()]
            .filter((item) => item.workspaceId === workspaceId)
            .sort(compareSnapshotsNewestFirst)
        )
      ),
    restore: async (snapshotId: string) =>
      this.result("snapshot.restore", async () => {
        const transaction = copy(this.state);
        const snapshot = transaction.snapshots.get(snapshotId);
        if (snapshot === undefined)
          throw new StorageException("not-found", "snapshot.restore", "Snapshot was not found.");
        const afterTarget = this.fail("after-restore-target");
        if (afterTarget !== undefined) await afterTarget;
        const current = transaction.workspaces.get(snapshot.workspaceId);
        if (current !== undefined) {
          const beforeRestore = this.createSnapshot(current, "before_restore");
          transaction.snapshots.set(beforeRestore.id, beforeRestore);
        }
        const restored = this.createWorkspace(snapshot.workspaceId, snapshot.domain, current);
        transaction.workspaces.set(restored.id, clone(restored));
        const beforeRetention = this.fail("before-restore-retention");
        if (beforeRetention !== undefined) await beforeRetention;
        this.trim(transaction);
        this.state = transaction;
        return clone(restored);
      })
  };

  readonly importPreviews = {
    get: async (id: string) =>
      this.result("preview.get", async () => cloneOptional(this.state.importPreviews.get(id))),
    save: async (preview: ImportPreviewSaveInput) =>
      this.result("preview.save", async () => {
        const injected = this.failOperation("preview.save");
        if (injected !== undefined) await injected;
        validateImportPreviewSaveInput(preview);
        const saved = normalizeTimestampFields(
          sanitizeStoredImportPreview(preview, MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES),
          ["createdAt", "expiresAt"]
        );
        const transaction = copy(this.state);
        if (transaction.importPreviews.get(saved.id)?.status === "committed")
          throw new StorageException(
            "operation",
            "preview.save",
            "Committed previews are terminal and cannot be overwritten."
          );
        transaction.importPreviews.set(saved.id, saved);
        this.state = transaction;
        return clone(saved);
      })
  };

  readonly providerCache = {
    get: async (providerId: string, requestFingerprint: string) =>
      this.result("providerCache", async () => {
        const key = cacheId(providerId, requestFingerprint);
        const entry = this.state.providerCache.get(key);
        if (entry !== undefined && Date.parse(entry.expiresAt) <= this.now().getTime()) {
          this.state.providerCache.delete(key);
          return undefined;
        }
        return cloneOptional(entry);
      }),
    save: async (entry: ProviderCacheRecord) =>
      this.result("providerCache", async () => {
        const saved = normalizeTimestampFields(entry, ["createdAt", "expiresAt"]);
        const transaction = copy(this.state);
        putProviderCache(transaction, saved);
        this.state = transaction;
        return clone(saved);
      })
  };

  readonly settings = {
    get: async (key: string) =>
      this.result("settings", async () => cloneOptional(this.state.settings.get(key))),
    set: async (record: SettingRecord) =>
      this.result("settings", async () => {
        const saved = normalizeTimestampFields(record, ["updatedAt"]);
        this.state.settings.set(saved.key, saved);
        return clone(saved);
      })
  };

  constructor(options: StorageOptions = {}) {
    super(options);
  }

  async cleanup(now = this.now()): Promise<StorageResult<StorageCleanupResult>> {
    return this.result("cleanup", async () => {
      const transaction = copy(this.state);
      let importPreviews = 0;
      let providerCache = 0;
      for (const [id, item] of transaction.importPreviews)
        if (Date.parse(item.expiresAt) <= now.getTime()) {
          transaction.importPreviews.delete(id);
          importPreviews += 1;
        }
      for (const [id, item] of transaction.providerCache)
        if (Date.parse(item.expiresAt) <= now.getTime()) {
          transaction.providerCache.delete(id);
          providerCache += 1;
        }
      const snapshots = this.trim(transaction);
      this.state = transaction;
      return { importPreviews, providerCache, snapshots };
    });
  }

  close(): void {
    this.state = empty();
  }

  /** @internal Seeds the fallback store with a coherent Dexie snapshot before replaying a write. */
  hydrateForFailover(records: StorageStateSnapshot): StorageResult<void> {
    try {
      const state: MemoryState = {
        workspaces: new Map(records.workspaces.map((item) => [item.id, clone(item)])),
        snapshots: new Map(records.snapshots.map((item) => [item.id, clone(item)])),
        importPreviews: new Map(records.importPreviews.map((item) => [item.id, clone(item)])),
        providerCache: new Map(),
        settings: new Map(records.settings.map((item) => [item.key, clone(item)]))
      };
      // Last item wins for either duplicated id or identity, matching sequential save semantics.
      for (const item of records.providerCache) putProviderCache(state, clone(item));
      this.state = state;
      return ok(undefined);
    } catch (error) {
      return { ok: false, error: asStorageError("open", error) };
    }
  }

  /** @internal Takes an isolated snapshot so a non-failover Dexie error can roll back the shadow. */
  exportForFailover(): StorageResult<StorageStateSnapshot> {
    try {
      return ok({
        workspaces: [...this.state.workspaces.values()].map((item) => clone(item)),
        snapshots: [...this.state.snapshots.values()].map((item) => clone(item)),
        importPreviews: [...this.state.importPreviews.values()].map((item) => clone(item)),
        providerCache: [...this.state.providerCache.values()].map((item) => clone(item)),
        settings: [...this.state.settings.values()].map((item) => clone(item))
      });
    } catch (error) {
      return { ok: false, error: asStorageError("open", error) };
    }
  }

  async clearWorkspace(id: string): Promise<StorageResult<void>> {
    return this.result("workspace.remove", async () => {
      const transaction = copy(this.state);
      transaction.workspaces.delete(id);
      for (const [snapshotId, snapshot] of transaction.snapshots)
        if (snapshot.workspaceId === id) transaction.snapshots.delete(snapshotId);
      if (transaction.settings.get("recentWorkspaceId")?.value === id)
        transaction.settings.delete("recentWorkspaceId");
      this.state = transaction;
    });
  }

  private async commitImport(
    decision: ImportCommitDecision
  ): Promise<StorageResult<WorkspaceRecord>> {
    return this.result("workspace.commitImport", async () => {
      const transaction = copy(this.state);
      const preview = transaction.importPreviews.get(decision.previewId);
      if (
        preview === undefined ||
        preview.normalizedCandidate === undefined ||
        (preview.status !== "conformant" && preview.status !== "recovered")
      )
        throw new StorageException(
          "invalid-preview",
          "workspace.commitImport",
          "Preview cannot be committed."
        );
      validateImportCommitDecision(preview, decision);
      const recent = transaction.settings.get("recentWorkspaceId");
      const workspaceId =
        decision.workspaceId ??
        (typeof recent?.value === "string" ? recent.value : `workspace:${preview.id}`);
      const existing = transaction.workspaces.get(workspaceId);
      const beforeSnapshot = this.fail("before-snapshot");
      if (beforeSnapshot !== undefined) await beforeSnapshot;
      if (existing !== undefined) {
        const snapshot = this.createImportSnapshot(existing);
        transaction.snapshots.set(snapshot.id, snapshot);
      }
      const afterSnapshot = this.fail("after-snapshot");
      if (afterSnapshot !== undefined) await afterSnapshot;
      const saved = this.createWorkspace(workspaceId, preview.normalizedCandidate, existing);
      transaction.workspaces.set(workspaceId, clone(saved));
      const afterWorkspace = this.fail("after-workspace");
      if (afterWorkspace !== undefined) await afterWorkspace;
      transaction.importPreviews.set(preview.id, { ...clone(preview), status: "committed" });
      const afterPreview = this.fail("after-preview");
      if (afterPreview !== undefined) await afterPreview;
      transaction.settings.set("recentWorkspaceId", {
        key: "recentWorkspaceId",
        value: workspaceId,
        updatedAt: this.now().toISOString()
      });
      const afterSettings = this.fail("after-settings");
      if (afterSettings !== undefined) await afterSettings;
      const beforeRetention = this.fail("before-retention");
      if (beforeRetention !== undefined) await beforeRetention;
      this.trim(transaction);
      this.state = transaction;
      return clone(saved);
    });
  }

  private trim(state: MemoryState): number {
    let deleted = 0;
    for (const workspaceId of new Set(
      [...state.snapshots.values()].map((snapshot) => snapshot.workspaceId)
    )) {
      const snapshots = [...state.snapshots.values()]
        .filter((snapshot) => snapshot.workspaceId === workspaceId)
        .sort(compareSnapshotsForRetention);
      for (const snapshot of snapshots.slice(
        0,
        Math.max(0, snapshots.length - this.snapshotRetention)
      )) {
        state.snapshots.delete(snapshot.id);
        deleted += 1;
      }
    }
    return deleted;
  }

  private async result<T>(
    operation: StorageOperation,
    action: () => Promise<T>
  ): Promise<StorageResult<T>> {
    try {
      return ok(await action());
    } catch (error) {
      return { ok: false, error: asStorageError(operation, error) };
    }
  }
}
