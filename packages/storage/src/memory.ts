import {
  BaseStorage,
  asStorageError,
  cacheId,
  clone,
  cloneOptional,
  err,
  ok,
  sanitizeStoredImportPreview
} from "./base.js";
import type {
  ImportCommitDecision,
  ProviderCacheRecord,
  SettingRecord,
  SnapshotRecord,
  StorageCleanupResult,
  StorageOptions,
  StorageResult,
  StoredImportPreview,
  WorkspaceRecord
} from "./types.js";
import { MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES } from "./types.js";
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
  workspaces: new Map([...state.workspaces].map(([k, v]) => [k, clone(v)])),
  snapshots: new Map([...state.snapshots].map(([k, v]) => [k, clone(v)])),
  importPreviews: new Map([...state.importPreviews].map(([k, v]) => [k, clone(v)])),
  providerCache: new Map([...state.providerCache].map(([k, v]) => [k, clone(v)])),
  settings: new Map([...state.settings].map(([k, v]) => [k, clone(v)]))
});
export class MemoryStorage extends BaseStorage {
  private state = empty();
  readonly workspaces = {
    get: async (id: string) => ok(cloneOptional(this.state.workspaces.get(id))),
    save: async (record: WorkspaceRecord) => {
      this.state.workspaces.set(record.id, clone(record));
      return ok(clone(record));
    },
    remove: async (id: string) => {
      return this.clearWorkspace(id);
    },
    getMostRecent: async () => {
      const recent = this.state.settings.get("recentWorkspaceId");
      return ok(
        recent === undefined || typeof recent.value !== "string"
          ? undefined
          : cloneOptional(this.state.workspaces.get(recent.value))
      );
    },
    commitImport: async (decision: ImportCommitDecision) => this.commitImport(decision)
  };
  readonly snapshots = {
    create: async (snapshot: SnapshotRecord) => {
      this.state.snapshots.set(snapshot.id, clone(snapshot));
      this.trim(this.state);
      return ok(clone(snapshot));
    },
    list: async (workspaceId: string) =>
      ok(
        clone(
          [...this.state.snapshots.values()]
            .filter((item) => item.workspaceId === workspaceId)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        )
      ),
    restore: async (snapshotId: string) => {
      const snapshot = this.state.snapshots.get(snapshotId);
      if (snapshot === undefined)
        return err("not-found", "snapshot.create", "Snapshot was not found.");
      const current = this.state.workspaces.get(snapshot.workspaceId);
      if (current !== undefined) {
        const beforeRestore = this.createSnapshot(current, "before_restore");
        this.state.snapshots.set(beforeRestore.id, beforeRestore);
      }
      const restored = this.createWorkspace(snapshot.workspaceId, snapshot.domain, current);
      this.state.workspaces.set(restored.id, clone(restored));
      this.trim(this.state);
      return ok(clone(restored));
    }
  };
  readonly importPreviews = {
    get: async (id: string) => ok(cloneOptional(this.state.importPreviews.get(id))),
    save: async (preview: StoredImportPreview) => {
      const saved = sanitizeStoredImportPreview(preview, MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES);
      this.state.importPreviews.set(saved.id, saved);
      return ok(clone(saved));
    }
  };
  readonly providerCache = {
    get: async (providerId: string, requestFingerprint: string) => {
      const key = cacheId(providerId, requestFingerprint);
      const entry = this.state.providerCache.get(key);
      if (entry !== undefined && Date.parse(entry.expiresAt) <= this.now().getTime()) {
        this.state.providerCache.delete(key);
        return ok(undefined);
      }
      return ok(cloneOptional(entry));
    },
    save: async (entry: ProviderCacheRecord) => {
      const saved = clone(entry);
      this.state.providerCache.set(cacheId(saved.providerId, saved.requestFingerprint), saved);
      return ok(clone(saved));
    }
  };
  readonly settings = {
    get: async (key: string) => ok(cloneOptional(this.state.settings.get(key))),
    set: async (record: SettingRecord) => {
      this.state.settings.set(record.key, clone(record));
      return ok(clone(record));
    }
  };
  constructor(options: StorageOptions = {}) {
    super(options);
  }
  async cleanup(now = this.now()): Promise<StorageResult<StorageCleanupResult>> {
    let importPreviews = 0,
      providerCache = 0;
    for (const [id, item] of this.state.importPreviews)
      if (Date.parse(item.expiresAt) <= now.getTime()) {
        this.state.importPreviews.delete(id);
        importPreviews += 1;
      }
    for (const [id, item] of this.state.providerCache)
      if (Date.parse(item.expiresAt) <= now.getTime()) {
        this.state.providerCache.delete(id);
        providerCache += 1;
      }
    return ok({ importPreviews, providerCache, snapshots: this.trim(this.state) });
  }
  close(): void {
    this.state = empty();
  }
  async clearWorkspace(id: string): Promise<StorageResult<void>> {
    const transaction = copy(this.state);
    transaction.workspaces.delete(id);
    for (const [snapshotId, snapshot] of transaction.snapshots)
      if (snapshot.workspaceId === id) transaction.snapshots.delete(snapshotId);
    if (transaction.settings.get("recentWorkspaceId")?.value === id)
      transaction.settings.delete("recentWorkspaceId");
    this.state = transaction;
    return ok(undefined);
  }
  private async commitImport(
    decision: ImportCommitDecision
  ): Promise<StorageResult<WorkspaceRecord>> {
    try {
      const tx = copy(this.state);
      const preview = tx.importPreviews.get(decision.previewId);
      if (
        preview === undefined ||
        preview.normalizedCandidate === undefined ||
        (preview.status !== "conformant" && preview.status !== "recovered")
      )
        return err("invalid-preview", "workspace.commitImport", "Preview cannot be committed.");
      const recent = tx.settings.get("recentWorkspaceId");
      const workspaceId =
        decision.workspaceId ??
        (typeof recent?.value === "string" ? recent.value : `workspace:${preview.id}`);
      const existing = tx.workspaces.get(workspaceId);
      this.fail("before-snapshot");
      if (existing !== undefined) {
        const snapshot = this.createImportSnapshot(existing);
        tx.snapshots.set(snapshot.id, snapshot);
      }
      this.fail("after-snapshot");
      const saved = this.createWorkspace(workspaceId, preview.normalizedCandidate, existing);
      tx.workspaces.set(workspaceId, clone(saved));
      this.fail("after-workspace");
      tx.importPreviews.set(preview.id, { ...clone(preview), status: "committed" });
      this.fail("after-preview");
      tx.settings.set("recentWorkspaceId", {
        key: "recentWorkspaceId",
        value: workspaceId,
        updatedAt: this.now().toISOString()
      });
      this.fail("after-settings");
      this.fail("before-retention");
      this.trim(tx);
      this.state = tx;
      return ok(clone(saved));
    } catch (error) {
      const failure = asStorageError("workspace.commitImport", error);
      return err(failure.kind, failure.operation, failure.message);
    }
  }
  private trim(state: MemoryState): number {
    let deleted = 0;
    for (const workspaceId of new Set(
      [...state.snapshots.values()].map((snapshot) => snapshot.workspaceId)
    )) {
      const snapshots = [...state.snapshots.values()]
        .filter((snapshot) => snapshot.workspaceId === workspaceId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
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
}
