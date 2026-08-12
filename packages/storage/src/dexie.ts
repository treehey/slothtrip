import Dexie, { type EntityTable } from "dexie";
import {
  BaseStorage,
  asStorageError,
  cacheId,
  clone,
  cloneOptional,
  compareSnapshotsNewestFirst,
  compareSnapshotsForRetention,
  normalizeTimestampFields,
  normalizeTimestampFieldsInPlace,
  ok,
  sanitizeStoredImportPreview,
  StorageException,
  validateImportCommitDecision,
  validateImportPreviewSaveInput
} from "./base.js";
import {
  MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES,
  STORAGE_SCHEMA_VERSION,
  type ImportCommitDecision,
  type ImportPreviewSaveInput,
  type ProviderCacheRecord,
  type SettingRecord,
  type SnapshotRecord,
  type StorageCleanupResult,
  type StorageOperation,
  type StorageOptions,
  type StorageResult,
  type StoredImportPreview,
  type WorkspaceRecord
} from "./types.js";

interface Tables {
  workspaces: EntityTable<WorkspaceRecord, "id">;
  snapshots: EntityTable<SnapshotRecord, "id">;
  importPreviews: EntityTable<StoredImportPreview, "id">;
  providerCache: EntityTable<ProviderCacheRecord, "id">;
  settings: EntityTable<SettingRecord, "key">;
}

/** Retains the newest cache entry; equal timestamps resolve by lexicographically greatest id. */
function deduplicateProviderCache(entries: ProviderCacheRecord[]): ProviderCacheRecord[] {
  const winners = new Map<string, ProviderCacheRecord>();
  for (const entry of entries) {
    const identity = cacheId(entry.providerId, entry.requestFingerprint);
    const current = winners.get(identity);
    if (
      current === undefined ||
      entry.createdAt > current.createdAt ||
      (entry.createdAt === current.createdAt && entry.id > current.id)
    )
      winners.set(identity, entry);
  }
  return [...winners.values()];
}

function waitForInjected(injected: void | Promise<void>): Promise<void> | undefined {
  return injected === undefined ? undefined : Dexie.waitFor(injected);
}

class SlothTripDexie extends Dexie implements Tables {
  workspaces!: EntityTable<WorkspaceRecord, "id">;
  snapshots!: EntityTable<SnapshotRecord, "id">;
  importPreviews!: EntityTable<StoredImportPreview, "id">;
  providerCache!: EntityTable<ProviderCacheRecord, "id">;
  settings!: EntityTable<SettingRecord, "key">;
  constructor(name: string) {
    super(name);
    const stores = {
      workspaces: "id, documentId, updatedAt",
      snapshots: "id, workspaceId, createdAt",
      importPreviews: "id, status, expiresAt",
      providerCache: "id, [providerId+requestFingerprint], expiresAt",
      settings: "key, updatedAt"
    };
    const storesWithUniqueProviderCache = {
      ...stores,
      providerCache: "id, &[providerId+requestFingerprint], expiresAt"
    };
    this.version(1).stores(stores);
    this.version(2)
      .stores(stores)
      .upgrade((tx) =>
        tx
          .table("workspaces")
          .toCollection()
          .modify((record: Partial<WorkspaceRecord>) => {
            record.ignoredIssueFingerprints ??= [];
          })
      );
    this.version(3)
      .stores(stores)
      .upgrade(async (tx) => {
        await tx
          .table("workspaces")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["updatedAt"])
          );
        await tx
          .table("snapshots")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["createdAt"])
          );
        await tx
          .table("importPreviews")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["createdAt", "expiresAt"])
          );
        await tx
          .table("providerCache")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["createdAt", "expiresAt"])
          );
        await tx
          .table("settings")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["updatedAt"])
          );
      });
    this.version(4)
      .stores(stores)
      .upgrade(async (tx) => {
        await tx
          .table("workspaces")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["updatedAt"])
          );
        await tx
          .table("snapshots")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["createdAt"])
          );
        await tx
          .table("importPreviews")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["createdAt", "expiresAt"])
          );
        await tx
          .table("providerCache")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["createdAt", "expiresAt"])
          );
        await tx
          .table("settings")
          .toCollection()
          .modify((record: Record<string, unknown>) =>
            normalizeTimestampFieldsInPlace(record, ["updatedAt"])
          );
      });
    this.version(5)
      .stores(stores)
      .upgrade(async (tx) => {
        const entries = (await tx.table("providerCache").toArray()) as ProviderCacheRecord[];
        const winnerIds = new Set(deduplicateProviderCache(entries).map((entry) => entry.id));
        await Promise.all(
          entries
            .filter((entry) => !winnerIds.has(entry.id))
            .map((entry) => tx.table("providerCache").delete(entry.id))
        );
      });
    this.version(STORAGE_SCHEMA_VERSION).stores(storesWithUniqueProviderCache);
  }
}

export class DexieStorage extends BaseStorage {
  readonly database: SlothTripDexie;
  readonly workspaces = {
    get: async (id: string) =>
      this.result("workspace.get", async () => {
        await this.failOperation("workspace.get");
        return cloneOptional(await this.database.workspaces.get(id));
      }),
    save: async (record: WorkspaceRecord) =>
      this.result("workspace.save", async () => {
        await this.failOperation("workspace.save");
        const saved = normalizeTimestampFields(record, ["updatedAt"]);
        await this.database.workspaces.put(saved);
        return clone(saved);
      }),
    remove: async (id: string) => this.clearWorkspace(id),
    getMostRecent: async () =>
      this.result("workspace.get", async () => {
        await this.failOperation("workspace.get");
        return this.database.transaction(
          "r",
          this.database.settings,
          this.database.workspaces,
          async () => {
            const recent = await this.database.settings.get("recentWorkspaceId");
            const afterRecentSettingRead = waitForInjected(this.fail("after-recent-setting-read"));
            if (afterRecentSettingRead !== undefined) await afterRecentSettingRead;
            return recent === undefined || typeof recent.value !== "string"
              ? undefined
              : cloneOptional(await this.database.workspaces.get(recent.value));
          }
        );
      }),
    commitImport: async (decision: ImportCommitDecision) => this.commitImport(decision)
  };
  readonly snapshots = {
    create: async (snapshot: SnapshotRecord) =>
      this.result("snapshot.create", async () => {
        await this.failOperation("snapshot.create");
        const saved = normalizeTimestampFields(snapshot, ["createdAt"]);
        await this.database.transaction("rw", this.database.snapshots, async () => {
          await this.database.snapshots.put(saved);
          const beforeCreateRetention = waitForInjected(this.fail("before-create-retention"));
          if (beforeCreateRetention !== undefined) await beforeCreateRetention;
          await this.trimSnapshots(this.database);
        });
        return clone(saved);
      }),
    list: async (workspaceId: string) =>
      this.result("snapshot.list", async () => {
        await this.failOperation("snapshot.list");
        const snapshots = await this.database.snapshots
          .where("workspaceId")
          .equals(workspaceId)
          .sortBy("createdAt");
        return clone(snapshots.sort(compareSnapshotsNewestFirst));
      }),
    restore: async (snapshotId: string) =>
      this.result("snapshot.restore", async () => {
        await this.failOperation("snapshot.restore");
        let restored: WorkspaceRecord | undefined;
        await this.database.transaction(
          "rw",
          this.database.workspaces,
          this.database.snapshots,
          async () => {
            const snapshot = await this.database.snapshots.get(snapshotId);
            if (snapshot === undefined)
              throw new StorageException(
                "not-found",
                "snapshot.restore",
                "Snapshot was not found."
              );
            const afterRestoreTarget = waitForInjected(this.fail("after-restore-target"));
            if (afterRestoreTarget !== undefined) await afterRestoreTarget;
            const current = await this.database.workspaces.get(snapshot.workspaceId);
            if (current !== undefined)
              await this.database.snapshots.put(this.createSnapshot(current, "before_restore"));
            restored = this.createWorkspace(snapshot.workspaceId, snapshot.domain, current);
            await this.database.workspaces.put(restored);
            const beforeRestoreRetention = waitForInjected(this.fail("before-restore-retention"));
            if (beforeRestoreRetention !== undefined) await beforeRestoreRetention;
            await this.trimSnapshots(this.database);
          }
        );
        return clone(restored!);
      })
  };
  readonly importPreviews = {
    get: async (id: string) =>
      this.result("preview.get", async () => {
        await this.failOperation("preview.get");
        return cloneOptional(await this.database.importPreviews.get(id));
      }),
    save: async (preview: ImportPreviewSaveInput) =>
      this.result("preview.save", async () => {
        await this.failOperation("preview.save");
        validateImportPreviewSaveInput(preview);
        const saved = normalizeTimestampFields(
          sanitizeStoredImportPreview(preview, MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES),
          ["createdAt", "expiresAt"]
        );
        await this.database.transaction("rw", this.database.importPreviews, async () => {
          const existing = await this.database.importPreviews.get(saved.id);
          if (existing?.status === "committed")
            throw new StorageException(
              "operation",
              "preview.save",
              "Committed previews are terminal and cannot be overwritten."
            );
          await this.database.importPreviews.put(saved);
        });
        return clone(saved);
      })
  };
  readonly providerCache = {
    get: async (providerId: string, requestFingerprint: string) =>
      this.result("providerCache", async () => {
        await this.failOperation("providerCache");
        return this.database.transaction("rw", this.database.providerCache, async () => {
          const entry = await this.database.providerCache
            .where("[providerId+requestFingerprint]")
            .equals([providerId, requestFingerprint])
            .first();
          const afterProviderCacheRead = waitForInjected(this.fail("after-provider-cache-read"));
          if (afterProviderCacheRead !== undefined) await afterProviderCacheRead;
          if (entry !== undefined && Date.parse(entry.expiresAt) <= this.now().getTime()) {
            await this.database.providerCache.delete(entry.id);
            return undefined;
          }
          return cloneOptional(entry);
        });
      }),
    save: async (entry: ProviderCacheRecord) =>
      this.result("providerCache", async () => {
        await this.failOperation("providerCache");
        const saved = normalizeTimestampFields(entry, ["createdAt", "expiresAt"]);
        await this.database.transaction("rw", this.database.providerCache, async () => {
          const existing = await this.database.providerCache
            .where("[providerId+requestFingerprint]")
            .equals([saved.providerId, saved.requestFingerprint])
            .toArray();
          const afterProviderCacheLookup = waitForInjected(
            this.fail("after-provider-cache-lookup")
          );
          if (afterProviderCacheLookup !== undefined) await afterProviderCacheLookup;
          await Promise.all(
            existing
              .filter((item) => item.id !== saved.id)
              .map((item) => this.database.providerCache.delete(item.id))
          );
          await this.database.providerCache.put(saved);
        });
        return clone(saved);
      })
  };
  readonly settings = {
    get: async (key: string) =>
      this.result("settings", async () => {
        await this.failOperation("settings");
        return cloneOptional(await this.database.settings.get(key));
      }),
    set: async (record: SettingRecord) =>
      this.result("settings", async () => {
        await this.failOperation("settings");
        const saved = normalizeTimestampFields(record, ["updatedAt"]);
        await this.database.settings.put(saved);
        return clone(saved);
      })
  };
  constructor(options: StorageOptions = {}) {
    super(options);
    this.database = new SlothTripDexie(options.databaseName ?? "slothtrip");
  }
  async open(): Promise<StorageResult<void>> {
    return this.result("open", async () => void (await this.database.open()));
  }
  /** @internal Exports all repository state for the warm runtime fallback shadow. */
  async exportForFailover(): Promise<
    StorageResult<{
      workspaces: WorkspaceRecord[];
      snapshots: SnapshotRecord[];
      importPreviews: StoredImportPreview[];
      providerCache: ProviderCacheRecord[];
      settings: SettingRecord[];
    }>
  > {
    return this.result("open", async () => {
      this.failFailoverSnapshot();
      await this.observeFailoverSnapshot();
      return this.database.transaction(
        "r",
        [
          this.database.workspaces,
          this.database.snapshots,
          this.database.importPreviews,
          this.database.providerCache,
          this.database.settings
        ],
        async () => ({
          workspaces: clone(await this.database.workspaces.toArray()),
          snapshots: clone(await this.database.snapshots.toArray()),
          importPreviews: clone(await this.database.importPreviews.toArray()),
          providerCache: clone(await this.database.providerCache.toArray()),
          settings: clone(await this.database.settings.toArray())
        })
      );
    });
  }
  async cleanup(now = this.now()): Promise<StorageResult<StorageCleanupResult>> {
    return this.result("cleanup", async () => {
      await this.failOperation("cleanup");
      const nowIso = now.toISOString();
      const [importPreviews, providerCache] = await Promise.all([
        this.database.importPreviews.where("expiresAt").belowOrEqual(nowIso).delete(),
        this.database.providerCache.where("expiresAt").belowOrEqual(nowIso).delete()
      ]);
      return { importPreviews, providerCache, snapshots: await this.trimSnapshots(this.database) };
    });
  }
  close(): void {
    this.database.close();
  }
  async clearWorkspace(id: string): Promise<StorageResult<void>> {
    return this.result("workspace.remove", async () => {
      await this.failOperation("workspace.remove");
      await this.database.transaction(
        "rw",
        this.database.workspaces,
        this.database.snapshots,
        this.database.settings,
        async () => {
          await this.database.workspaces.delete(id);
          await this.database.snapshots.where("workspaceId").equals(id).delete();
          const recent = await this.database.settings.get("recentWorkspaceId");
          if (recent?.value === id) await this.database.settings.delete("recentWorkspaceId");
        }
      );
    });
  }
  private async commitImport(
    decision: ImportCommitDecision
  ): Promise<StorageResult<WorkspaceRecord>> {
    return this.result("workspace.commitImport", async () => {
      await this.failOperation("workspace.commitImport");
      let committed: WorkspaceRecord | undefined;
      await this.database.transaction(
        "rw",
        this.database.workspaces,
        this.database.snapshots,
        this.database.importPreviews,
        this.database.settings,
        async () => {
          const preview = await this.database.importPreviews.get(decision.previewId);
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
          const recent = await this.database.settings.get("recentWorkspaceId");
          const workspaceId =
            decision.workspaceId ??
            (typeof recent?.value === "string" ? recent.value : `workspace:${preview.id}`);
          const existing = await this.database.workspaces.get(workspaceId);
          const beforeSnapshot = waitForInjected(this.fail("before-snapshot"));
          if (beforeSnapshot !== undefined) await beforeSnapshot;
          if (existing !== undefined)
            await this.database.snapshots.put(this.createImportSnapshot(existing));
          const afterSnapshot = waitForInjected(this.fail("after-snapshot"));
          if (afterSnapshot !== undefined) await afterSnapshot;
          committed = this.createWorkspace(workspaceId, preview.normalizedCandidate, existing);
          await this.database.workspaces.put(committed);
          const afterWorkspace = waitForInjected(this.fail("after-workspace"));
          if (afterWorkspace !== undefined) await afterWorkspace;
          await this.database.importPreviews.put({ ...preview, status: "committed" });
          const afterPreview = waitForInjected(this.fail("after-preview"));
          if (afterPreview !== undefined) await afterPreview;
          await this.database.settings.put({
            key: "recentWorkspaceId",
            value: workspaceId,
            updatedAt: this.now().toISOString()
          });
          const afterSettings = waitForInjected(this.fail("after-settings"));
          if (afterSettings !== undefined) await afterSettings;
          const beforeRetention = waitForInjected(this.fail("before-retention"));
          if (beforeRetention !== undefined) await beforeRetention;
          await this.trimSnapshots(this.database);
        }
      );
      return clone(committed!);
    });
  }
  private async trimSnapshots(tables: Tables): Promise<number> {
    let deleted = 0;
    for (const workspaceId of await tables.snapshots.orderBy("workspaceId").uniqueKeys()) {
      const snapshots = await tables.snapshots
        .where("workspaceId")
        .equals(workspaceId as string)
        .sortBy("createdAt");
      snapshots.sort(compareSnapshotsForRetention);
      const excess = Math.max(0, snapshots.length - this.snapshotRetention);
      await Promise.all(
        snapshots.slice(0, excess).map(async (snapshot) => {
          await tables.snapshots.delete(snapshot.id);
          deleted += 1;
        })
      );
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
