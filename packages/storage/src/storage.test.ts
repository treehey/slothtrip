import "fake-indexeddb/auto";
import Dexie from "dexie";
import { createTripIssue, exportTripSpec, type WorkspaceDocument } from "@slothtrip/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AutosaveController,
  AutosaveLifecycleAdapter,
  DexieStorage,
  type ImportCommitDecision,
  type ImportPreviewSaveInput,
  MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES,
  MemoryStorage,
  createStorage,
  storageErrorToIssue,
  type WorkspaceRecord
} from "./index.js";

let sequence = 0;
const dbNames: string[] = [];

afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(dbNames.splice(0).map((name) => Dexie.delete(name)));
});

function databaseName(): string {
  const name = `slothtrip-storage-test-${sequence++}`;
  dbNames.push(name);
  return name;
}

function workspace(title = "Original trip"): WorkspaceDocument {
  return {
    meta: { schemaVersion: "1.1.0", documentId: "document-1", revision: 4 },
    trip: {
      id: "trip-1",
      title,
      start_date: "2026-08-01",
      end_date: "2026-08-01",
      default_currency: "CNY"
    },
    travelersById: {},
    placesById: {},
    daysById: { "day-1": { id: "day-1", date: "2026-08-01" } },
    dayOrder: ["day-1"],
    itemsById: {},
    itemOrderByDayId: { "day-1": [] },
    transportSegmentsById: {},
    candidatesById: {},
    alternativeGroupsById: {},
    expensesById: {},
    tripExpenseIds: [],
    rootExtensions: {}
  };
}

function record(id = "workspace-1", title = "Original trip"): WorkspaceRecord {
  return {
    id,
    documentId: "document-1",
    schemaVersion: "1.1.0",
    baseRevision: 4,
    dirty: true,
    updatedAt: "2026-08-01T00:00:00.000Z",
    domain: workspace(title),
    ignoredIssueFingerprints: ["ignore-1"]
  };
}

function preview(id = "preview-1", title = "Imported trip"): ImportPreviewSaveInput {
  return {
    id,
    source: { fileName: "trip.json", byteLength: 10 },
    status: "conformant",
    createdAt: "2026-08-01T00:00:00.000Z",
    expiresAt: "2026-08-02T00:00:00.000Z",
    normalizedCandidate: workspace(title),
    issues: [],
    repairs: []
  };
}

describe("DexieStorage", () => {
  it("migrates v1 workspaces and clones records at repository boundaries", async () => {
    const name = databaseName();
    const v1 = new Dexie(name);
    v1.version(1).stores({
      workspaces: "id, documentId, updatedAt",
      snapshots: "id, workspaceId, createdAt",
      importPreviews: "id, status, expiresAt",
      providerCache: "id, [providerId+requestFingerprint], expiresAt",
      settings: "key, updatedAt"
    });
    await v1.open();
    const legacy = record();
    delete (legacy as Partial<WorkspaceRecord>).ignoredIssueFingerprints;
    await v1.table("workspaces").put(legacy);
    v1.close();

    const storage = new DexieStorage({ databaseName: name });
    expect((await storage.open()).ok).toBe(true);
    const loaded = await storage.workspaces.get("workspace-1");
    expect(loaded).toMatchObject({ ok: true, value: { ignoredIssueFingerprints: [] } });
    if (loaded.ok && loaded.value !== undefined) {
      loaded.value.domain.trip.title = "changed outside storage";
    }
    const reloaded = await storage.workspaces.get("workspace-1");
    expect(reloaded).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Original trip" } } }
    });
    storage.close();
  });

  it("migrates v2 indexed timestamps to UTC before TTL queries", async () => {
    const name = databaseName();
    const v2 = new Dexie(name);
    v2.version(2).stores({
      workspaces: "id, documentId, updatedAt",
      snapshots: "id, workspaceId, createdAt",
      importPreviews: "id, status, expiresAt",
      providerCache: "id, [providerId+requestFingerprint], expiresAt",
      settings: "key, updatedAt"
    });
    await v2.open();
    await v2.table("importPreviews").put({
      ...preview("v2-offset"),
      expiresAt: "2026-08-01T08:00:00+08:00"
    });
    v2.close();

    const storage = new DexieStorage({ databaseName: name });
    await storage.open();
    expect(await storage.importPreviews.get("v2-offset")).toMatchObject({
      ok: true,
      value: { expiresAt: "2026-08-01T00:00:00.000Z" }
    });
    storage.close();
  });

  it("fails opening a v3 database containing an invalid indexed timestamp without mutating it", async () => {
    const name = databaseName();
    const v3 = new Dexie(name);
    v3.version(3).stores({
      workspaces: "id, documentId, updatedAt",
      snapshots: "id, workspaceId, createdAt",
      importPreviews: "id, status, expiresAt",
      providerCache: "id, [providerId+requestFingerprint], expiresAt",
      settings: "key, updatedAt"
    });
    await v3.open();
    await v3.table("importPreviews").put({ ...preview("legacy-invalid"), expiresAt: "never" });
    v3.close();

    const storage = new DexieStorage({ databaseName: name });
    expect(await storage.open()).toMatchObject({ ok: false, error: { operation: "open" } });
    storage.close();

    const unchanged = new Dexie(name);
    unchanged.version(3).stores({
      workspaces: "id, documentId, updatedAt",
      snapshots: "id, workspaceId, createdAt",
      importPreviews: "id, status, expiresAt",
      providerCache: "id, [providerId+requestFingerprint], expiresAt",
      settings: "key, updatedAt"
    });
    await unchanged.open();
    expect(await unchanged.table("importPreviews").get("legacy-invalid")).toMatchObject({
      expiresAt: "never"
    });
    unchanged.close();
  });

  it("deduplicates v4 provider cache identities before adding the unique compound index", async () => {
    const name = databaseName();
    const v4 = new Dexie(name);
    v4.version(4).stores({
      workspaces: "id, documentId, updatedAt",
      snapshots: "id, workspaceId, createdAt",
      importPreviews: "id, status, expiresAt",
      providerCache: "id, [providerId+requestFingerprint], expiresAt",
      settings: "key, updatedAt"
    });
    await v4.open();
    await v4.table("providerCache").bulkPut([
      {
        id: "cache-old",
        providerId: "fake",
        requestFingerprint: "same-request",
        value: { route: "old" },
        createdAt: "2026-08-01T00:00:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      },
      {
        id: "cache-tie-a",
        providerId: "fake",
        requestFingerprint: "same-request",
        value: { route: "tie-a" },
        createdAt: "2026-08-01T00:01:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      },
      {
        id: "cache-tie-z",
        providerId: "fake",
        requestFingerprint: "same-request",
        value: { route: "winner" },
        createdAt: "2026-08-01T00:01:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      }
    ]);
    v4.close();

    const storage = new DexieStorage({ databaseName: name });
    expect(await storage.open()).toMatchObject({ ok: true });
    expect(
      await storage.database.providerCache
        .where("[providerId+requestFingerprint]")
        .equals(["fake", "same-request"])
        .toArray()
    ).toEqual([expect.objectContaining({ id: "cache-tie-z", value: { route: "winner" } })]);
    expect(await storage.providerCache.get("fake", "same-request")).toMatchObject({
      ok: true,
      value: { id: "cache-tie-z", value: { route: "winner" } }
    });
    storage.close();
  });

  it("persists all repositories and cleans expired previews/cache while retaining only recent snapshots", async () => {
    let tick = 0;
    const storage = new DexieStorage({
      databaseName: databaseName(),
      snapshotRetention: 1,
      now: () => new Date(`2026-08-01T00:00:0${tick++}.000Z`)
    });
    await storage.open();
    expect((await storage.workspaces.save(record())).ok).toBe(true);
    expect((await storage.importPreviews.save(preview("expired"))).ok).toBe(true);
    expect(
      (
        await storage.importPreviews.save({
          ...preview("fresh"),
          expiresAt: "2026-08-03T00:00:00.000Z"
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await storage.providerCache.save({
          id: "cache-old",
          providerId: "fake",
          requestFingerprint: "old",
          value: { route: [1] },
          createdAt: "2026-08-01T00:00:00.000Z",
          expiresAt: "2026-08-01T00:00:00.000Z"
        })
      ).ok
    ).toBe(true);
    expect(
      (
        await storage.providerCache.save({
          id: "cache-new",
          providerId: "fake",
          requestFingerprint: "new",
          value: { route: [2] },
          createdAt: "2026-08-01T00:00:00.000Z",
          expiresAt: "2026-08-03T00:00:00.000Z"
        })
      ).ok
    ).toBe(true);
    await storage.snapshots.create({
      id: "old",
      workspaceId: "workspace-1",
      kind: "manual",
      createdAt: "2026-08-01T00:00:00.000Z",
      domain: workspace()
    });
    await storage.snapshots.create({
      id: "new",
      workspaceId: "workspace-1",
      kind: "manual",
      createdAt: "2026-08-01T00:01:00.000Z",
      domain: workspace("New")
    });

    const cleaned = await storage.cleanup(new Date("2026-08-02T00:00:00.000Z"));
    expect(cleaned).toMatchObject({
      ok: true,
      value: { importPreviews: 1, providerCache: 1, snapshots: 0 }
    });
    expect(await storage.importPreviews.get("expired")).toMatchObject({
      ok: true,
      value: undefined
    });
    expect(await storage.providerCache.get("fake", "old")).toMatchObject({
      ok: true,
      value: undefined
    });
    expect(await storage.providerCache.get("fake", "new")).toMatchObject({
      ok: true,
      value: { value: { route: [2] } }
    });
    expect(await storage.snapshots.list("workspace-1")).toMatchObject({
      ok: true,
      value: [{ id: "new" }]
    });
    storage.close();
  });

  it("commits snapshot, workspace, preview, and recency atomically", async () => {
    const storage = new DexieStorage({
      databaseName: databaseName(),
      now: () => new Date("2026-08-01T00:00:00.000Z")
    });
    await storage.open();
    await storage.workspaces.save(record());
    await storage.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await storage.importPreviews.save(preview());

    const committed = await storage.workspaces.commitImport({
      previewId: "preview-1",
      acceptedRepairIds: [],
      confirmedIssueIds: []
    });
    expect(committed).toMatchObject({
      ok: true,
      value: { id: "workspace-1", domain: { trip: { title: "Imported trip" } }, dirty: false }
    });
    expect(await storage.snapshots.list("workspace-1")).toMatchObject({
      ok: true,
      value: [{ kind: "before_import", domain: { trip: { title: "Original trip" } } }]
    });
    expect(await storage.importPreviews.get("preview-1")).toMatchObject({
      ok: true,
      value: { status: "committed" }
    });
    expect(await storage.workspaces.getMostRecent()).toMatchObject({
      ok: true,
      value: { id: "workspace-1" }
    });
    storage.close();
  });

  it("reads a transactionally consistent recent workspace while another connection commits a new pair", async () => {
    let releaseRecentRead: (() => void) | undefined;
    const recentReadBlocked = new Promise<void>((resolve) => {
      releaseRecentRead = resolve;
    });
    let signalRecentRead: (() => void) | undefined;
    const recentRead = new Promise<void>((resolve) => {
      signalRecentRead = resolve;
    });
    let blockRecentRead = false;
    const name = databaseName();
    const reader = new DexieStorage({
      databaseName: name,
      failureInjector: (stage) => {
        if (blockRecentRead && stage === "after-recent-setting-read") {
          blockRecentRead = false;
          signalRecentRead?.();
          return recentReadBlocked;
        }
      }
    });
    const writer = new DexieStorage({ databaseName: name });
    await reader.open();
    await writer.open();
    await reader.workspaces.save(record("workspace-old", "Old recent"));
    await reader.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-old",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await writer.importPreviews.save(preview("new-recent-preview", "New recent"));
    blockRecentRead = true;

    const firstRead = reader.workspaces.getMostRecent();
    await recentRead;
    const committed = Dexie.ignoreTransaction(() =>
      writer.workspaces.commitImport({
        previewId: "new-recent-preview",
        workspaceId: "workspace-new",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    );
    releaseRecentRead?.();

    expect(await firstRead).toMatchObject({
      ok: true,
      value: { id: "workspace-old", domain: { trip: { title: "Old recent" } } }
    });
    expect(await committed).toMatchObject({
      ok: true,
      value: { id: "workspace-new", domain: { trip: { title: "New recent" } } }
    });
    expect(await Dexie.ignoreTransaction(() => reader.workspaces.getMostRecent())).toMatchObject({
      ok: true,
      value: { id: "workspace-new", domain: { trip: { title: "New recent" } } }
    });
    reader.close();
    writer.close();
  });

  it("restores a snapshot after preserving the current workspace, and clears owned snapshots", async () => {
    const storage = new DexieStorage({ databaseName: databaseName(), snapshotRetention: 3 });
    await storage.open();
    await storage.workspaces.save(record("workspace-1", "Current"));
    await storage.snapshots.create({
      id: "restore-target",
      workspaceId: "workspace-1",
      kind: "manual",
      createdAt: "2026-08-01T00:00:00.000Z",
      domain: workspace("Restored")
    });
    expect(await storage.snapshots.restore("restore-target")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Restored" } } }
    });
    expect(await storage.snapshots.list("workspace-1")).toMatchObject({
      ok: true,
      value: expect.arrayContaining([
        expect.objectContaining({
          kind: "before_restore",
          domain: expect.objectContaining({
            trip: expect.objectContaining({ title: "Current" })
          })
        })
      ])
    });
    await storage.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    expect(await storage.clearWorkspace("workspace-1")).toMatchObject({ ok: true });
    expect(await storage.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: undefined
    });
    expect(await storage.snapshots.list("workspace-1")).toMatchObject({ ok: true, value: [] });
    expect(await storage.settings.get("recentWorkspaceId")).toMatchObject({
      ok: true,
      value: undefined
    });
    storage.close();
  });

  it("serializes restore and clearWorkspace so a cleared snapshot cannot revive its workspace", async () => {
    let releaseRestore: (() => void) | undefined;
    const restoreBlocked = new Promise<void>((resolve) => {
      releaseRestore = resolve;
    });
    let signalRestoreTarget: (() => void) | undefined;
    const restoreTargetRead = new Promise<void>((resolve) => {
      signalRestoreTarget = resolve;
    });
    let signalClearStarted: (() => void) | undefined;
    const clearStarted = new Promise<void>((resolve) => {
      signalClearStarted = resolve;
    });
    let blockRestore = false;
    const name = databaseName();
    const restorer = new DexieStorage({
      databaseName: name,
      failureInjector: (stage) => {
        if (blockRestore && stage === "after-restore-target") {
          blockRestore = false;
          signalRestoreTarget?.();
          return restoreBlocked;
        }
      }
    });
    const clearer = new DexieStorage({
      databaseName: name,
      operationFailureInjector: (operation) => {
        if (operation === "workspace.remove") signalClearStarted?.();
      }
    });
    await restorer.open();
    await clearer.open();
    await restorer.workspaces.save(record("workspace-1", "Current"));
    await restorer.snapshots.create({
      id: "restore-target",
      workspaceId: "workspace-1",
      kind: "manual",
      createdAt: "2026-08-01T00:00:00.000Z",
      domain: workspace("Restored")
    });
    blockRestore = true;

    const restore = restorer.snapshots.restore("restore-target");
    await restoreTargetRead;
    const clear = Dexie.ignoreTransaction(() => clearer.clearWorkspace("workspace-1"));
    await clearStarted;
    releaseRestore?.();

    expect(await restore).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Restored" } } }
    });
    expect(await clear).toEqual({ ok: true, value: undefined });
    expect(await Dexie.ignoreTransaction(() => clearer.workspaces.get("workspace-1"))).toEqual({
      ok: true,
      value: undefined
    });
    expect(await Dexie.ignoreTransaction(() => clearer.snapshots.list("workspace-1"))).toEqual({
      ok: true,
      value: []
    });
    restorer.close();
    clearer.close();
  });

  it("keeps cross-instance generated snapshots distinct when clocks are identical", async () => {
    const name = databaseName();
    const first = new DexieStorage({
      databaseName: name,
      now: () => new Date("2026-08-01T00:00:00.000Z"),
      snapshotIdFactory: () => "first-instance-uuid"
    });
    const second = new DexieStorage({
      databaseName: name,
      now: () => new Date("2026-08-01T00:00:00.000Z"),
      snapshotIdFactory: () => "second-instance-uuid"
    });
    await first.open();
    await second.open();
    await first.workspaces.save(record("workspace-1", "Initial"));
    await first.importPreviews.save(preview("first-import", "After first import"));
    await first.workspaces.commitImport({
      previewId: "first-import",
      workspaceId: "workspace-1",
      acceptedRepairIds: [],
      confirmedIssueIds: []
    });
    await second.importPreviews.save(preview("second-import", "After second import"));
    await second.workspaces.commitImport({
      previewId: "second-import",
      workspaceId: "workspace-1",
      acceptedRepairIds: [],
      confirmedIssueIds: []
    });

    const snapshots = await first.snapshots.list("workspace-1");
    expect(snapshots).toMatchObject({ ok: true });
    if (!snapshots.ok) throw new Error("Expected generated snapshots to be available.");
    expect(snapshots.value).toHaveLength(2);
    expect(new Set(snapshots.value.map((snapshot) => snapshot.id)).size).toBe(2);
    expect(
      snapshots.value.find((snapshot) => snapshot.id === "snapshot:workspace-1:first-instance-uuid")
    ).toMatchObject({ domain: { trip: { title: "Initial" } } });
    expect(
      snapshots.value.find(
        (snapshot) => snapshot.id === "snapshot:workspace-1:second-instance-uuid"
      )
    ).toMatchObject({ domain: { trip: { title: "After first import" } } });
    first.close();
    second.close();
  });

  it("rolls snapshot restoration back when its retention pass fails", async () => {
    const storage = new DexieStorage({
      databaseName: databaseName(),
      snapshotRetention: 1,
      failureInjector: (stage) => {
        if (stage === "before-restore-retention") throw new Error("injected restore retention");
      }
    });
    await storage.open();
    await storage.workspaces.save(record("workspace-1", "Current"));
    await storage.snapshots.create({
      id: "restore-target",
      workspaceId: "workspace-1",
      kind: "manual",
      createdAt: "2026-08-01T00:00:00.000Z",
      domain: workspace("Restored")
    });

    expect(await storage.snapshots.restore("restore-target")).toMatchObject({
      ok: false,
      error: { operation: "snapshot.restore" }
    });
    expect(await storage.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Current" } } }
    });
    expect(await storage.snapshots.list("workspace-1")).toMatchObject({
      ok: true,
      value: [expect.objectContaining({ id: "restore-target", kind: "manual" })]
    });
    storage.close();
  });

  it("labels missing snapshot restoration with the restore operation", async () => {
    const storage = new DexieStorage({ databaseName: databaseName() });
    await storage.open();
    expect(await storage.snapshots.restore("missing")).toMatchObject({
      ok: false,
      error: { kind: "not-found", operation: "snapshot.restore" }
    });
    storage.close();
  });

  it("keeps concurrent memory clone-and-swap mutations when no async injector is configured", async () => {
    const storage = new MemoryStorage();
    await Promise.all([
      storage.snapshots.create({
        id: "snapshot-a",
        workspaceId: "workspace-a",
        kind: "manual",
        createdAt: "2026-08-01T00:00:00.000Z",
        domain: workspace("Snapshot A")
      }),
      storage.snapshots.create({
        id: "snapshot-b",
        workspaceId: "workspace-b",
        kind: "manual",
        createdAt: "2026-08-01T00:00:01.000Z",
        domain: workspace("Snapshot B")
      })
    ]);
    expect(await storage.snapshots.list("workspace-a")).toMatchObject({
      ok: true,
      value: [expect.objectContaining({ id: "snapshot-a" })]
    });
    expect(await storage.snapshots.list("workspace-b")).toMatchObject({
      ok: true,
      value: [expect.objectContaining({ id: "snapshot-b" })]
    });

    await storage.importPreviews.save(preview("import-a", "Imported A"));
    await storage.importPreviews.save(preview("import-b", "Imported B"));
    await Promise.all([
      storage.workspaces.commitImport({
        previewId: "import-a",
        workspaceId: "workspace-a",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      }),
      storage.workspaces.commitImport({
        previewId: "import-b",
        workspaceId: "workspace-b",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    ]);
    expect(await storage.workspaces.get("workspace-a")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Imported A" } } }
    });
    expect(await storage.workspaces.get("workspace-b")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Imported B" } } }
    });
    storage.close();
  });

  it.each([
    [
      "dexie",
      async (failureInjector: (stage: string) => void) => {
        const storage = new DexieStorage({
          databaseName: databaseName(),
          snapshotRetention: 1,
          failureInjector: failureInjector as never
        });
        await storage.open();
        return storage;
      }
    ],
    [
      "memory",
      async (failureInjector: (stage: string) => void) =>
        new MemoryStorage({ snapshotRetention: 1, failureInjector: failureInjector as never })
    ]
  ] as const)("rolls snapshot creation and retention back in %s", async (_kind, create) => {
    let failRetention = false;
    const storage = await create((stage) => {
      if (failRetention && stage === "before-create-retention")
        throw new Error("injected create retention");
    });
    await storage.snapshots.create({
      id: "old-snapshot",
      workspaceId: "workspace-1",
      kind: "manual",
      createdAt: "2026-08-01T00:00:00.000Z",
      domain: workspace("Old")
    });
    failRetention = true;
    expect(
      await storage.snapshots.create({
        id: "new-snapshot",
        workspaceId: "workspace-1",
        kind: "manual",
        createdAt: "2026-08-01T00:01:00.000Z",
        domain: workspace("New")
      })
    ).toMatchObject({ ok: false, error: { operation: "snapshot.create" } });
    expect(await storage.snapshots.list("workspace-1")).toMatchObject({
      ok: true,
      value: [{ id: "old-snapshot" }]
    });
    storage.close();
  });

  it.each([
    "before-snapshot",
    "after-snapshot",
    "after-workspace",
    "after-preview",
    "after-settings",
    "before-retention"
  ] as const)("rolls every import write back when %s fails", async (stage) => {
    const storage = new DexieStorage({
      databaseName: databaseName(),
      failureInjector: (current) => {
        if (current === stage) throw new Error(`injected ${stage}`);
      }
    });
    await storage.open();
    await storage.workspaces.save(record());
    await storage.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await storage.importPreviews.save(preview());

    expect(
      await storage.workspaces.commitImport({
        previewId: "preview-1",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    ).toMatchObject({
      ok: false,
      error: { operation: "workspace.commitImport" }
    });
    expect(await storage.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Original trip" } } }
    });
    expect(await storage.snapshots.list("workspace-1")).toMatchObject({ ok: true, value: [] });
    expect(await storage.importPreviews.get("preview-1")).toMatchObject({
      ok: true,
      value: { status: "conformant" }
    });
    expect(await storage.workspaces.getMostRecent()).toMatchObject({
      ok: true,
      value: { id: "workspace-1" }
    });
    storage.close();
  });
});

describe("memory fallback", () => {
  it("keeps a workspace editable and exportable without claiming persistence", async () => {
    const fallback = await createStorage({ forceMemory: true });
    expect(fallback.kind).toBe("memory");
    expect(fallback.unavailableReason?.kind).toBe("unavailable");
    const memory = fallback.repositories as MemoryStorage;
    const saved = await memory.workspaces.save(record());
    expect(saved.ok).toBe(true);
    const loaded = await memory.workspaces.get("workspace-1");
    expect(loaded).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Original trip" } } }
    });
    if (loaded.ok && loaded.value !== undefined) loaded.value.domain.trip.title = "Still editable";
    const exported = exportTripSpec({
      workspace: loaded.ok && loaded.value !== undefined ? loaded.value.domain : workspace(),
      baseDocument: {
        schema_version: "1.1.0",
        document_id: "document-1",
        revision: 4,
        trip: workspace().trip,
        places: [],
        days: [{ id: "day-1", date: "2026-08-01", items: [] }]
      },
      changed: true,
      now: () => "2026-08-01T00:00:00.000Z"
    });
    expect(exported.status).toBe("exportable");
    expect(exported.json).toContain("Still editable");
  });

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)("uses the provider/request compound cache identity in %s", async (_kind, create) => {
    const storage = await create();
    await storage.providerCache.save({
      id: "opaque-primary-key",
      providerId: "fake",
      requestFingerprint: "same-request",
      value: { route: "cached" },
      createdAt: "2026-08-01T00:00:00.000Z",
      expiresAt: "2027-08-02T00:00:00.000Z"
    });
    expect(await storage.providerCache.get("fake", "same-request")).toMatchObject({
      ok: true,
      value: { id: "opaque-primary-key", value: { route: "cached" } }
    });
    await storage.providerCache.save({
      id: "replacement-primary-key",
      providerId: "fake",
      requestFingerprint: "same-request",
      value: { route: "replacement" },
      createdAt: "2026-08-01T00:01:00.000Z",
      expiresAt: "2027-08-02T00:00:00.000Z"
    });
    expect(await storage.providerCache.get("fake", "same-request")).toMatchObject({
      ok: true,
      value: { id: "replacement-primary-key", value: { route: "replacement" } }
    });
    storage.close();
  });

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)(
    "keeps colon-containing provider cache identities distinct in %s",
    async (_kind, create) => {
      const storage = await create();
      await storage.providerCache.save({
        id: "first-cache",
        providerId: "a:b",
        requestFingerprint: "c",
        value: { route: "first" },
        createdAt: "2026-08-01T00:00:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      });
      await storage.providerCache.save({
        id: "second-cache",
        providerId: "a",
        requestFingerprint: "b:c",
        value: { route: "second" },
        createdAt: "2026-08-01T00:00:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      });
      expect(await storage.providerCache.get("a:b", "c")).toMatchObject({
        ok: true,
        value: { id: "first-cache", value: { route: "first" } }
      });
      expect(await storage.providerCache.get("a", "b:c")).toMatchObject({
        ok: true,
        value: { id: "second-cache", value: { route: "second" } }
      });
      storage.close();
    }
  );

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)(
    "moves a provider cache primary id between identities in %s",
    async (_kind, create) => {
      const storage = await create();
      await storage.providerCache.save({
        id: "moved-cache",
        providerId: "provider-a",
        requestFingerprint: "request-a",
        value: { route: "old identity" },
        createdAt: "2026-08-01T00:00:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      });
      await storage.providerCache.save({
        id: "moved-cache",
        providerId: "provider-b",
        requestFingerprint: "request-b",
        value: { route: "new identity" },
        createdAt: "2026-08-01T00:01:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      });
      expect(await storage.providerCache.get("provider-a", "request-a")).toEqual({
        ok: true,
        value: undefined
      });
      expect(await storage.providerCache.get("provider-b", "request-b")).toMatchObject({
        ok: true,
        value: { id: "moved-cache", value: { route: "new identity" } }
      });
      storage.close();
    }
  );

  it("hydrates duplicate provider cache input with the same last-save rules", async () => {
    const storage = new MemoryStorage();
    expect(
      storage.hydrateForFailover({
        workspaces: [],
        snapshots: [],
        importPreviews: [],
        settings: [],
        providerCache: [
          {
            id: "shared-cache",
            providerId: "provider-a",
            requestFingerprint: "request-a",
            value: { route: "old identity" },
            createdAt: "2026-08-01T00:00:00.000Z",
            expiresAt: "2027-08-01T00:00:00.000Z"
          },
          {
            id: "shared-cache",
            providerId: "provider-b",
            requestFingerprint: "request-b",
            value: { route: "new identity" },
            createdAt: "2026-08-01T00:01:00.000Z",
            expiresAt: "2027-08-01T00:00:00.000Z"
          }
        ]
      })
    ).toEqual({ ok: true, value: undefined });
    expect(await storage.providerCache.get("provider-a", "request-a")).toEqual({
      ok: true,
      value: undefined
    });
    expect(await storage.providerCache.get("provider-b", "request-b")).toMatchObject({
      ok: true,
      value: { id: "shared-cache", value: { route: "new identity" } }
    });
    storage.close();
  });

  it("serializes concurrent Dexie provider cache saves around the unique compound identity", async () => {
    let releaseFirst: (() => void) | undefined;
    const firstLookupBlocked = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let signalFirstLookup: (() => void) | undefined;
    const firstLookup = new Promise<void>((resolve) => {
      signalFirstLookup = resolve;
    });
    let signalSecondStarted: (() => void) | undefined;
    const secondStarted = new Promise<void>((resolve) => {
      signalSecondStarted = resolve;
    });
    let blockFirst = true;
    const name = databaseName();
    const first = new DexieStorage({
      databaseName: name,
      failureInjector: (stage) => {
        if (blockFirst && stage === "after-provider-cache-lookup") {
          blockFirst = false;
          signalFirstLookup?.();
          return firstLookupBlocked;
        }
      }
    });
    const second = new DexieStorage({
      databaseName: name,
      operationFailureInjector: (operation) => {
        if (operation === "providerCache") signalSecondStarted?.();
      }
    });
    await first.open();
    await second.open();

    const firstSave = first.providerCache.save({
      id: "cache-first",
      providerId: "fake",
      requestFingerprint: "same-request",
      value: { route: "first" },
      createdAt: "2026-08-01T00:00:00.000Z",
      expiresAt: "2027-08-01T00:00:00.000Z"
    });
    await firstLookup;
    const secondSave = Dexie.ignoreTransaction(() =>
      second.providerCache.save({
        id: "cache-second",
        providerId: "fake",
        requestFingerprint: "same-request",
        value: { route: "second" },
        createdAt: "2026-08-01T00:01:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      })
    );
    await secondStarted;
    releaseFirst?.();

    expect(await firstSave).toMatchObject({ ok: true });
    expect(await secondSave).toMatchObject({ ok: true });
    expect(
      await Dexie.ignoreTransaction(() =>
        first.database.providerCache
          .where("[providerId+requestFingerprint]")
          .equals(["fake", "same-request"])
          .toArray()
      )
    ).toEqual([expect.objectContaining({ id: "cache-second", value: { route: "second" } })]);
    expect(
      await Dexie.ignoreTransaction(() => second.providerCache.get("fake", "same-request"))
    ).toMatchObject({
      ok: true,
      value: { id: "cache-second", value: { route: "second" } }
    });
    first.close();
    second.close();
  });

  it("does not let an expired provider cache read delete a concurrent fresh replacement", async () => {
    let releaseExpiredRead: (() => void) | undefined;
    const expiredReadBlocked = new Promise<void>((resolve) => {
      releaseExpiredRead = resolve;
    });
    let signalExpiredRead: (() => void) | undefined;
    const expiredRead = new Promise<void>((resolve) => {
      signalExpiredRead = resolve;
    });
    let signalReplacementStarted: (() => void) | undefined;
    const replacementStarted = new Promise<void>((resolve) => {
      signalReplacementStarted = resolve;
    });
    let blockExpiredRead = false;
    const name = databaseName();
    const reader = new DexieStorage({
      databaseName: name,
      now: () => new Date("2026-08-02T00:00:00.000Z"),
      failureInjector: (stage) => {
        if (blockExpiredRead && stage === "after-provider-cache-read") {
          blockExpiredRead = false;
          signalExpiredRead?.();
          return expiredReadBlocked;
        }
      }
    });
    const replacement = new DexieStorage({
      databaseName: name,
      operationFailureInjector: (operation) => {
        if (operation === "providerCache") signalReplacementStarted?.();
      }
    });
    await reader.open();
    await replacement.open();
    await reader.providerCache.save({
      id: "shared-cache-id",
      providerId: "fake",
      requestFingerprint: "same-request",
      value: { route: "expired" },
      createdAt: "2026-08-01T00:00:00.000Z",
      expiresAt: "2026-08-01T12:00:00.000Z"
    });
    blockExpiredRead = true;

    const staleRead = reader.providerCache.get("fake", "same-request");
    await expiredRead;
    const replacementSave = Dexie.ignoreTransaction(() =>
      replacement.providerCache.save({
        id: "shared-cache-id",
        providerId: "fake",
        requestFingerprint: "same-request",
        value: { route: "fresh" },
        createdAt: "2026-08-02T00:00:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      })
    );
    await replacementStarted;
    releaseExpiredRead?.();

    expect(await staleRead).toEqual({ ok: true, value: undefined });
    expect(await replacementSave).toMatchObject({ ok: true });
    expect(
      await Dexie.ignoreTransaction(() => replacement.providerCache.get("fake", "same-request"))
    ).toMatchObject({
      ok: true,
      value: { id: "shared-cache-id", value: { route: "fresh" } }
    });
    reader.close();
    replacement.close();
  });

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName(), snapshotRetention: 1 });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage({ snapshotRetention: 1 })]
  ] as const)("retains snapshots independently per workspace in %s", async (_kind, create) => {
    const storage = await create();
    for (const snapshot of [
      { id: "one-old", workspaceId: "one", createdAt: "2026-08-01T00:00:00.000Z" },
      { id: "one-new", workspaceId: "one", createdAt: "2026-08-01T00:01:00.000Z" },
      { id: "two-only", workspaceId: "two", createdAt: "2026-08-01T00:02:00.000Z" }
    ])
      await storage.snapshots.create({
        ...snapshot,
        kind: "manual",
        domain: workspace(snapshot.id)
      });
    expect(await storage.snapshots.list("one")).toMatchObject({
      ok: true,
      value: [{ id: "one-new" }]
    });
    expect(await storage.snapshots.list("two")).toMatchObject({
      ok: true,
      value: [{ id: "two-only" }]
    });
    storage.close();
  });

  it.each([
    [
      "dexie with zero retention",
      0,
      async (snapshotRetention: number) => {
        const storage = new DexieStorage({ databaseName: databaseName(), snapshotRetention });
        await storage.open();
        return storage;
      }
    ],
    [
      "memory with zero retention",
      0,
      async (snapshotRetention: number) => new MemoryStorage({ snapshotRetention })
    ],
    [
      "dexie with negative retention",
      -2,
      async (snapshotRetention: number) => {
        const storage = new DexieStorage({ databaseName: databaseName(), snapshotRetention });
        await storage.open();
        return storage;
      }
    ],
    [
      "memory with negative retention",
      -2,
      async (snapshotRetention: number) => new MemoryStorage({ snapshotRetention })
    ]
  ] as const)("clamps %s and preserves an import snapshot", async (_kind, retention, create) => {
    const storage = await create(retention);
    expect(await storage.workspaces.save(record())).toMatchObject({ ok: true });
    expect(await storage.importPreviews.save(preview("retention-preview"))).toMatchObject({
      ok: true
    });
    expect(
      await storage.workspaces.commitImport({
        previewId: "retention-preview",
        workspaceId: "workspace-1",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    ).toMatchObject({ ok: true });
    const snapshots = await storage.snapshots.list("workspace-1");
    expect(snapshots).toMatchObject({
      ok: true,
      value: [expect.objectContaining({ kind: "before_import" })]
    });
    if (snapshots.ok) expect(snapshots.value).toHaveLength(1);
    storage.close();
  });

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName(), snapshotRetention: 1 });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage({ snapshotRetention: 1 })]
  ] as const)(
    "retains the highest id when snapshot timestamps tie in %s",
    async (_kind, create) => {
      const storage = await create();
      for (const id of ["snapshot-z-created-first", "snapshot-a-created-second"])
        expect(
          await storage.snapshots.create({
            id,
            workspaceId: "workspace-1",
            kind: "manual",
            createdAt: "2026-08-01T00:00:00.000Z",
            domain: workspace(id)
          })
        ).toMatchObject({ ok: true });
      expect(await storage.snapshots.list("workspace-1")).toMatchObject({
        ok: true,
        value: [{ id: "snapshot-z-created-first" }]
      });
      storage.close();
    }
  );

  it("uses code-unit snapshot ordering across Dexie and Memory despite reverse Unicode insertion", async () => {
    const composed = "snapshot-\u00e9";
    const decomposed = "snapshot-e\u0301";
    const dexie = new DexieStorage({ databaseName: databaseName(), snapshotRetention: 1 });
    await dexie.open();
    const memory = new MemoryStorage({ snapshotRetention: 1 });
    const save = async (storage: DexieStorage | MemoryStorage, id: string) =>
      storage.snapshots.create({
        id,
        workspaceId: "workspace-1",
        kind: "manual",
        createdAt: "2026-08-01T00:00:00.000Z",
        domain: workspace(id)
      });

    // These are visually similar but unequal strings; use inverse insertion orders on purpose.
    await save(dexie, composed);
    await save(dexie, decomposed);
    await save(memory, decomposed);
    await save(memory, composed);

    const expected = { ok: true, value: [{ id: composed }] };
    expect(await dexie.snapshots.list("workspace-1")).toMatchObject(expected);
    expect(await memory.snapshots.list("workspace-1")).toMatchObject(expected);
    dexie.close();
    memory.close();
  });

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)("keeps committed previews terminal in %s", async (_kind, create) => {
    const storage = await create();
    const stalePreview = preview("terminal-preview", "Committed candidate");
    expect(await storage.workspaces.save(record())).toMatchObject({ ok: true });
    expect(await storage.importPreviews.save(stalePreview)).toMatchObject({ ok: true });
    expect(
      await storage.workspaces.commitImport({
        previewId: "terminal-preview",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    ).toMatchObject({ ok: true });

    expect(await storage.importPreviews.save(stalePreview)).toMatchObject({
      ok: false,
      error: { kind: "operation", operation: "preview.save" }
    });
    expect(await storage.importPreviews.get("terminal-preview")).toMatchObject({
      ok: true,
      value: { status: "committed" }
    });
    expect(
      await storage.workspaces.commitImport({
        previewId: "terminal-preview",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    ).toMatchObject({ ok: false });
    storage.close();
  });

  it("preserves tied snapshot list order through Dexie-to-Memory failover", async () => {
    let failList = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      operationFailureInjector: (operation) => {
        if (failList && operation === "snapshot.list")
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    for (const id of ["snapshot-z-created-first", "snapshot-a-created-second"])
      expect(
        await backend.repositories.snapshots.create({
          id,
          workspaceId: "workspace-1",
          kind: "manual",
          createdAt: "2026-08-01T00:00:00.000Z",
          domain: workspace(id)
        })
      ).toMatchObject({ ok: true });
    const durableList = await backend.repositories.snapshots.list("workspace-1");
    expect(durableList).toMatchObject({
      ok: true,
      value: [{ id: "snapshot-z-created-first" }, { id: "snapshot-a-created-second" }]
    });

    failList = true;
    expect(await backend.repositories.snapshots.list("workspace-1")).toMatchObject({
      ok: false,
      error: { kind: "unavailable", operation: "snapshot.list" }
    });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.snapshots.list("workspace-1")).toEqual(durableList);
    backend.repositories.close();
  });

  it("keeps code-unit Unicode snapshot list order through journal failover", async () => {
    const composed = "snapshot-\u00e9";
    const decomposed = "snapshot-e\u0301";
    let failExport = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      snapshotRetention: 2,
      failoverSnapshotFailureInjector: () => {
        if (failExport)
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    const save = (id: string) =>
      backend.repositories.snapshots.create({
        id,
        workspaceId: "workspace-1",
        kind: "manual",
        createdAt: "2026-08-01T00:00:00.000Z",
        domain: workspace(id)
      });
    // The second write forces failover; journal replay must not fall back to insertion order.
    expect(await save(composed)).toMatchObject({ ok: true });
    failExport = true;
    expect(await save(decomposed)).toMatchObject({ ok: true });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.snapshots.list("workspace-1")).toMatchObject({
      ok: true,
      value: [{ id: composed }, { id: decomposed }]
    });
    backend.repositories.close();
  });

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)("bounds persisted original import text in %s", async (_kind, create) => {
    const storage = await create();
    const saved = await storage.importPreviews.save({
      ...preview("large-preview"),
      originalText: "旅".repeat(MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES)
    });
    expect(saved).toMatchObject({ ok: true, value: { originalTextTruncated: true } });
    if (saved.ok) {
      expect(
        new TextEncoder().encode(saved.value.originalText ?? "").byteLength
      ).toBeLessThanOrEqual(MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES);
    }
    storage.close();
  });

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)("normalizes offset timestamps before TTL cleanup in %s", async (_kind, create) => {
    const storage = await create();
    await storage.importPreviews.save({
      ...preview("offset-expiry"),
      expiresAt: "2026-08-01T08:00:00+08:00"
    });
    expect(await storage.importPreviews.get("offset-expiry")).toMatchObject({
      ok: true,
      value: { expiresAt: "2026-08-01T00:00:00.000Z" }
    });
    expect(await storage.cleanup(new Date("2026-08-01T00:00:00.001Z"))).toMatchObject({
      ok: true,
      value: { importPreviews: 1 }
    });
    storage.close();
  });

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)(
    "rejects invalid indexed timestamps at every public write boundary in %s",
    async (_kind, create) => {
      const storage = await create();
      const invalid = "not-a-timestamp";
      expect(await storage.workspaces.save({ ...record(), updatedAt: invalid })).toMatchObject({
        ok: false,
        error: { operation: "workspace.save" }
      });
      expect(
        await storage.snapshots.create({
          id: "invalid-snapshot",
          workspaceId: "workspace-1",
          kind: "manual",
          createdAt: invalid,
          domain: workspace()
        })
      ).toMatchObject({ ok: false, error: { operation: "snapshot.create" } });
      expect(
        await storage.importPreviews.save({ ...preview("invalid-preview"), expiresAt: invalid })
      ).toMatchObject({
        ok: false,
        error: { operation: "preview.save" }
      });
      expect(
        await storage.providerCache.save({
          id: "invalid-cache",
          providerId: "fake",
          requestFingerprint: "invalid",
          value: {},
          createdAt: invalid,
          expiresAt: invalid
        })
      ).toMatchObject({ ok: false, error: { operation: "providerCache" } });
      expect(
        await storage.settings.set({ key: "invalid-setting", value: {}, updatedAt: invalid })
      ).toMatchObject({ ok: false, error: { operation: "settings" } });
      storage.close();
    }
  );

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)(
    "returns structured clone failures rather than rejecting in %s",
    async (_kind, create) => {
      const storage = await create();
      await expect(
        storage.settings.set({
          key: "unsafe",
          value: { callback: () => undefined },
          updatedAt: "2026-08-01T00:00:00.000Z"
        })
      ).resolves.toMatchObject({ ok: false, error: { operation: "settings" } });
      await expect(
        storage.providerCache.save({
          id: "unsafe-cache",
          providerId: "fake",
          requestFingerprint: "unsafe",
          value: { callback: () => undefined },
          createdAt: "2026-08-01T00:00:00.000Z",
          expiresAt: "2026-08-02T00:00:00.000Z"
        })
      ).resolves.toMatchObject({ ok: false, error: { operation: "providerCache" } });
      storage.close();
    }
  );

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)(
    "only commits recovered previews after exact confirmation in %s",
    async (_kind, create) => {
      const storage = await create();
      const confirmation = createTripIssue({
        code: "CONFIRM",
        severity: "error",
        stage: "semantic",
        messageKey: "test.confirm"
      });
      await storage.importPreviews.save({
        ...preview("recovered"),
        status: "recovered",
        repairs: [
          {
            id: "repair-1",
            code: "TEST_REPAIR",
            descriptionKey: "test.repair",
            requiresConfirmation: true
          }
        ],
        issues: [confirmation]
      });
      for (const decision of [
        { acceptedRepairIds: [], confirmedIssueIds: [confirmation.id] },
        { acceptedRepairIds: ["repair-1", "repair-1"], confirmedIssueIds: [confirmation.id] },
        { acceptedRepairIds: ["repair-1"], confirmedIssueIds: ["unknown"] }
      ])
        expect(
          await storage.workspaces.commitImport({ previewId: "recovered", ...decision })
        ).toMatchObject({ ok: false, error: { kind: "invalid-preview" } });
      expect(
        await storage.workspaces.commitImport({
          previewId: "recovered",
          acceptedRepairIds: ["repair-1"],
          confirmedIssueIds: [confirmation.id]
        })
      ).toMatchObject({ ok: true, value: { domain: { trip: { title: "Imported trip" } } } });
      storage.close();
    }
  );

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)(
    "requires empty confirmation collections for conformant previews in %s",
    async (_kind, create) => {
      const storage = await create();
      await storage.importPreviews.save(preview("conformant"));
      expect(
        await storage.workspaces.commitImport({
          previewId: "conformant",
          acceptedRepairIds: ["unexpected"],
          confirmedIssueIds: []
        })
      ).toMatchObject({ ok: false, error: { kind: "invalid-preview" } });
      storage.close();
    }
  );

  it.each([
    [
      "dexie",
      async () => {
        const storage = new DexieStorage({ databaseName: databaseName() });
        await storage.open();
        return storage;
      }
    ],
    ["memory", async () => new MemoryStorage()]
  ] as const)("rejects direct committed preview writes in %s", async (_kind, create) => {
    const storage = await create();
    const forged = { ...preview("forged"), status: "committed" } as unknown as Parameters<
      typeof storage.importPreviews.save
    >[0];
    expect(await storage.importPreviews.save(forged)).toMatchObject({
      ok: false,
      error: { operation: "preview.save" }
    });
    expect(await storage.importPreviews.get("forged")).toMatchObject({
      ok: true,
      value: undefined
    });
    storage.close();
  });

  it.each([
    "before-snapshot",
    "after-snapshot",
    "after-workspace",
    "after-preview",
    "after-settings",
    "before-retention"
  ] as const)("rolls every import write back in memory when %s fails", async (stage) => {
    const storage = new MemoryStorage({
      failureInjector: (current) => {
        if (current === stage) throw new Error(`injected ${stage}`);
      }
    });
    await storage.workspaces.save(record());
    await storage.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await storage.importPreviews.save(preview());
    expect(
      await storage.workspaces.commitImport({
        previewId: "preview-1",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    ).toMatchObject({
      ok: false,
      error: { operation: "workspace.commitImport" }
    });
    expect(await storage.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Original trip" } } }
    });
    expect(await storage.snapshots.list("workspace-1")).toMatchObject({ ok: true, value: [] });
    expect(await storage.importPreviews.get("preview-1")).toMatchObject({
      ok: true,
      value: { status: "conformant" }
    });
    expect(await storage.workspaces.getMostRecent()).toMatchObject({
      ok: true,
      value: { id: "workspace-1" }
    });
  });
});

describe("AutosaveController and lifecycle adapter", () => {
  it("debounces saves for 750ms without changing the workspace revision", async () => {
    vi.useFakeTimers();
    const current = record();
    const save = vi.fn(async (saved: WorkspaceRecord) => ({ ok: true as const, value: saved }));
    const controller = new AutosaveController({
      repository: { save },
      getWorkspace: () => current,
      durability: "durable"
    });
    controller.schedule();
    controller.schedule();
    await vi.advanceTimersByTimeAsync(749);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]?.[0].domain.meta.revision).toBe(4);
    controller.dispose();
  });

  it("flushes on pagehide and hidden visibility, and reports failure rather than saved", async () => {
    const listeners = new Map<string, EventListener>();
    const target = {
      addEventListener: (type: string, listener: EventListener) => listeners.set(type, listener),
      removeEventListener: (type: string) => listeners.delete(type)
    };
    const document = { ...target, visibilityState: "visible" };
    const statuses: string[] = [];
    const controller = new AutosaveController({
      repository: {
        save: async () => ({
          ok: false as const,
          error: { kind: "quota", operation: "workspace.save", message: "full" }
        })
      },
      getWorkspace: () => record(),
      onStatus: (status) => statuses.push(status)
    });
    const lifecycle = new AutosaveLifecycleAdapter(controller, target, document);
    lifecycle.start();
    controller.schedule();
    listeners.get("pagehide")?.(new Event("pagehide"));
    await Promise.resolve();
    document.visibilityState = "hidden";
    controller.schedule();
    listeners.get("visibilitychange")?.(new Event("visibilitychange"));
    await vi.waitFor(() => expect(statuses).toEqual(["saving", "failed", "saving", "failed"]));
    lifecycle.dispose();
    expect(listeners.size).toBe(0);
  });

  it("runs a newer explicit flush requested while a failed drain is still settling", async () => {
    const statuses: string[] = [];
    const failure = {
      kind: "quota" as const,
      operation: "workspace.save" as const,
      message: "full"
    };
    let calls = 0;
    const controllerRef: { current?: AutosaveController } = {};
    const controller = new AutosaveController({
      repository: {
        save: async (saved) => {
          calls += 1;
          return calls === 1
            ? { ok: false as const, error: failure }
            : { ok: true as const, value: saved };
        }
      },
      getWorkspace: () => record(),
      durability: "durable",
      onStatus: (status) => {
        statuses.push(status);
        if (status === "failed") {
          controllerRef.current?.schedule();
          void controllerRef.current?.flush();
        }
      }
    });
    controllerRef.current = controller;
    controller.schedule();

    expect(await controller.flush()).toMatchObject({ ok: false, error: failure });
    await vi.waitFor(() => expect(statuses).toEqual(["saving", "failed", "saving", "saved"]));
    expect(calls).toBe(2);
    controller.dispose();
  });

  it("never labels a memory fallback write as durable saved", async () => {
    const statuses: string[] = [];
    const memory = new MemoryStorage();
    const controller = new AutosaveController({
      repository: memory.workspaces,
      getWorkspace: () => record(),
      onStatus: (status) => statuses.push(status)
    });
    controller.schedule();
    await controller.flush();
    expect(statuses).toEqual(["saving", "unsaved"]);
    expect(await memory.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { id: "workspace-1" }
    });
  });

  it("maps a failed save to a stable issue while the in-memory workspace remains editable and exportable", async () => {
    const current = record("workspace-1", "Before failure");
    const failure = {
      kind: "quota" as const,
      operation: "workspace.save" as const,
      message: "full"
    };
    const controller = new AutosaveController({
      repository: { save: async () => ({ ok: false as const, error: failure }) },
      getWorkspace: () => current
    });
    controller.schedule();
    expect(await controller.flush()).toMatchObject({ ok: false, error: failure });
    expect(storageErrorToIssue(failure)).toMatchObject({
      code: "STORAGE_WORKSPACE_SAVE_QUOTA",
      severity: "error",
      stage: "semantic",
      messageKey: "storage.persistence.failed"
    });
    current.domain.trip.title = "Still editable after failure";
    const exported = exportTripSpec({
      workspace: current.domain,
      baseDocument: {
        schema_version: "1.1.0",
        document_id: "document-1",
        revision: 4,
        trip: workspace().trip,
        places: [],
        days: [{ id: "day-1", date: "2026-08-01", items: [] }]
      },
      changed: true
    });
    expect(exported).toMatchObject({ status: "exportable" });
    expect(exported.json).toContain("Still editable after failure");
  });

  it("fails over a quota-blocked autosave to memory without hiding the durable failure", async () => {
    const quota = Object.assign(new Error("quota"), { name: "QuotaExceededError" });
    const backend = await createStorage({
      databaseName: databaseName(),
      operationFailureInjector: (operation) => {
        if (operation === "workspace.save") throw quota;
      }
    });
    let current = record("workspace-1", "Before quota");
    const statuses: string[] = [];
    const controller = new AutosaveController({
      repository: backend.repositories.workspaces,
      getWorkspace: () => current,
      durability: () => (backend.kind === "dexie" ? "durable" : "memory"),
      onStatus: (status) => statuses.push(status)
    });
    controller.schedule();
    expect(await controller.flush()).toMatchObject({
      ok: false,
      error: { kind: "quota", operation: "workspace.save" }
    });
    expect(backend.kind).toBe("memory");
    expect(backend.runtimeFailure).toMatchObject({ kind: "quota", operation: "workspace.save" });
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Before quota" } } }
    });
    current = record("workspace-1", "Editable after quota");
    controller.schedule();
    expect(await controller.flush()).toMatchObject({ ok: true });
    expect(statuses).toEqual(["saving", "failed", "saving", "unsaved"]);
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Editable after quota" } } }
    });
    backend.repositories.close();
  });

  it("preserves a warm recent workspace when a later workspace save exhausts quota", async () => {
    let injectQuota = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      operationFailureInjector: (operation) => {
        if (injectQuota && operation === "workspace.save")
          throw Object.assign(new Error("quota"), { name: "QuotaExceededError" });
      }
    });
    await backend.repositories.workspaces.save(record("workspace-1", "Existing recent"));
    await backend.repositories.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });

    injectQuota = true;
    expect(
      await backend.repositories.workspaces.save(record("workspace-1", "Edited after quota"))
    ).toMatchObject({ ok: false, error: { kind: "quota", operation: "workspace.save" } });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.workspaces.getMostRecent()).toMatchObject({
      ok: true,
      value: { id: "workspace-1", domain: { trip: { title: "Edited after quota" } } }
    });
    backend.repositories.close();
  });

  it("switches to the warm shadow for non-workspace persistent writes too", async () => {
    let injectQuota = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      operationFailureInjector: (operation) => {
        if (injectQuota && operation === "settings")
          throw Object.assign(new Error("quota"), { name: "QuotaExceededError" });
      }
    });
    await backend.repositories.settings.set({
      key: "theme",
      value: "light",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });

    injectQuota = true;
    expect(
      await backend.repositories.settings.set({
        key: "theme",
        value: "dark",
        updatedAt: "2026-08-01T00:01:00.000Z"
      })
    ).toMatchObject({ ok: false, error: { kind: "quota", operation: "settings" } });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.settings.get("theme")).toMatchObject({
      ok: true,
      value: { value: "dark" }
    });
    backend.repositories.close();
  });

  it("uses the warm shadow to retain recent workspace and preview when import commit loses IndexedDB", async () => {
    let injectQuota = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      operationFailureInjector: (operation) => {
        if (injectQuota && operation === "workspace.commitImport")
          throw Object.assign(new Error("quota"), { name: "QuotaExceededError" });
      }
    });
    await backend.repositories.workspaces.save(record("workspace-1", "Current"));
    await backend.repositories.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await backend.repositories.importPreviews.save(
      preview("warm-preview", "Imported after failure")
    );

    injectQuota = true;
    expect(
      await backend.repositories.workspaces.commitImport({
        previewId: "warm-preview",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    ).toMatchObject({
      ok: false,
      error: { kind: "quota", operation: "workspace.commitImport" }
    });
    expect(backend.kind).toBe("memory");
    expect(backend.runtimeFailure).toMatchObject({
      kind: "quota",
      operation: "workspace.commitImport"
    });
    expect(await backend.repositories.workspaces.getMostRecent()).toMatchObject({
      ok: true,
      value: { id: "workspace-1", domain: { trip: { title: "Imported after failure" } } }
    });
    expect(await backend.repositories.importPreviews.get("warm-preview")).toMatchObject({
      ok: true,
      value: { status: "committed" }
    });
    expect(await backend.repositories.snapshots.list("workspace-1")).toMatchObject({
      ok: true,
      value: [expect.objectContaining({ kind: "before_import" })]
    });
    backend.repositories.close();
  });

  it("resynchronizes generated import and restore state before an unavailable read switches backends", async () => {
    let tick = 0;
    let failRead = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      now: () => new Date(`2026-08-01T00:00:${String(tick++).padStart(2, "0")}.000Z`),
      operationFailureInjector: (operation) => {
        if (failRead && operation === "workspace.get")
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    await backend.repositories.workspaces.save(record("workspace-1", "Before import"));
    await backend.repositories.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await backend.repositories.importPreviews.save(preview("sync-preview", "After import"));
    expect(
      await backend.repositories.workspaces.commitImport({
        previewId: "sync-preview",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    ).toMatchObject({ ok: true });

    const beforeRestore = await backend.repositories.snapshots.list("workspace-1");
    const restoreTarget = beforeRestore.ok ? beforeRestore.value[0]?.id : undefined;
    expect(restoreTarget).toBeDefined();
    expect(await backend.repositories.snapshots.restore(restoreTarget!)).toMatchObject({
      ok: true
    });

    const durableWorkspace = await backend.repositories.workspaces.get("workspace-1");
    const durableRecent = await backend.repositories.settings.get("recentWorkspaceId");
    const durablePreview = await backend.repositories.importPreviews.get("sync-preview");
    const durableSnapshots = await backend.repositories.snapshots.list("workspace-1");
    expect(durableSnapshots).toMatchObject({
      ok: true,
      value: expect.arrayContaining([expect.objectContaining({ kind: "before_restore" })])
    });

    failRead = true;
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: false,
      error: { kind: "unavailable", operation: "workspace.get" }
    });
    expect(backend.kind).toBe("memory");
    expect(backend.fallbackReady).toBe(true);
    expect(await backend.repositories.workspaces.get("workspace-1")).toEqual(durableWorkspace);
    expect(await backend.repositories.settings.get("recentWorkspaceId")).toEqual(durableRecent);
    expect(await backend.repositories.importPreviews.get("sync-preview")).toEqual(durablePreview);
    expect(await backend.repositories.snapshots.list("workspace-1")).toEqual(durableSnapshots);
    backend.repositories.close();
  });

  it("keeps post-import snapshot retention identical when journal failover follows an unavailable export", async () => {
    let failExport = false;
    const name = databaseName();
    const backend = await createStorage({
      databaseName: name,
      snapshotRetention: 1,
      now: () => new Date("2026-08-01T00:00:00.000Z"),
      snapshotIdFactory: () => "import",
      failoverSnapshotFailureInjector: () => {
        if (failExport)
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    expect(await backend.repositories.workspaces.save(record())).toMatchObject({ ok: true });
    expect(
      await backend.repositories.snapshots.create({
        id: "snapshot:workspace-1:0-manual",
        workspaceId: "workspace-1",
        kind: "manual",
        createdAt: "2026-08-01T00:00:00.000Z",
        domain: workspace("Manual snapshot")
      })
    ).toMatchObject({ ok: true });
    expect(
      await backend.repositories.importPreviews.save(preview("journal-retention"))
    ).toMatchObject({
      ok: true
    });

    failExport = true;
    expect(
      await backend.repositories.workspaces.commitImport({
        previewId: "journal-retention",
        workspaceId: "workspace-1",
        acceptedRepairIds: [],
        confirmedIssueIds: []
      })
    ).toMatchObject({ ok: true });
    expect(backend.kind).toBe("memory");

    const durable = new DexieStorage({ databaseName: name, snapshotRetention: 1 });
    await durable.open();
    const durableSnapshots = await durable.snapshots.list("workspace-1");
    expect(durableSnapshots).toMatchObject({
      ok: true,
      value: [{ id: "snapshot:workspace-1:import", kind: "before_import" }]
    });
    expect(await backend.repositories.snapshots.list("workspace-1")).toEqual(durableSnapshots);
    durable.close();
    backend.repositories.close();
  });

  it("replays a durable workspace save onto the warm shadow when its post-commit export is unavailable", async () => {
    let failExport = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      failoverSnapshotFailureInjector: () => {
        if (failExport)
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    failExport = true;

    const saved = await backend.repositories.workspaces.save(record("workspace-1", "Saved once"));

    expect(saved).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Saved once" } } }
    });
    expect(backend.kind).toBe("memory");
    expect(backend.runtimeFailure).toMatchObject({ kind: "unavailable", operation: "open" });
    expect(backend.fallbackReady).toBe(true);
    expect(backend.fallbackError).toBeUndefined();
    expect(await backend.repositories.workspaces.get("workspace-1")).toEqual(saved);
    expect(
      await backend.repositories.workspaces.save(record("workspace-1", "Edited in memory"))
    ).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Edited in memory" } } }
    });
    backend.repositories.close();
  });

  it("replays every durable success since the last exact shadow sync before failover", async () => {
    let exportCount = 0;
    const backend = await createStorage({
      databaseName: databaseName(),
      failoverSnapshotFailureInjector: () => {
        exportCount += 1;
        if (exportCount === 2) throw new Error("temporary snapshot export failure");
        if (exportCount === 3)
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    const firstInput = record("workspace-a", "A");
    const first = await backend.repositories.workspaces.save(firstInput);
    expect(first).toMatchObject({ ok: true });
    expect(backend.kind).toBe("dexie");
    expect(backend.fallbackReady).toBe(false);
    expect(backend.fallbackError).toMatchObject({ kind: "operation", operation: "open" });
    firstInput.domain.trip.title = "Mutated after durable save";

    const second = await backend.repositories.workspaces.save(record("workspace-b", "B"));

    expect(second).toMatchObject({ ok: true });
    expect(backend.kind).toBe("memory");
    expect(backend.runtimeFailure).toMatchObject({ kind: "unavailable", operation: "open" });
    expect(backend.fallbackReady).toBe(true);
    expect(backend.fallbackError).toBeUndefined();
    expect(await backend.repositories.workspaces.get("workspace-a")).toEqual(first);
    expect(await backend.repositories.workspaces.get("workspace-b")).toEqual(second);
    backend.repositories.close();
  });

  it("preserves provider cache primary-id moves through journal failover", async () => {
    let failExport = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      failoverSnapshotFailureInjector: () => {
        if (failExport)
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    await backend.repositories.providerCache.save({
      id: "moved-cache",
      providerId: "provider-a",
      requestFingerprint: "request-a",
      value: { route: "old identity" },
      createdAt: "2026-08-01T00:00:00.000Z",
      expiresAt: "2027-08-01T00:00:00.000Z"
    });
    failExport = true;
    expect(
      await backend.repositories.providerCache.save({
        id: "moved-cache",
        providerId: "provider-b",
        requestFingerprint: "request-b",
        value: { route: "new identity" },
        createdAt: "2026-08-01T00:01:00.000Z",
        expiresAt: "2027-08-01T00:00:00.000Z"
      })
    ).toMatchObject({ ok: true });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.providerCache.get("provider-a", "request-a")).toEqual({
      ok: true,
      value: undefined
    });
    expect(await backend.repositories.providerCache.get("provider-b", "request-b")).toMatchObject({
      ok: true,
      value: { id: "moved-cache", value: { route: "new identity" } }
    });
    backend.repositories.close();
  });

  it("replays frozen import decisions rather than caller mutations after an export error", async () => {
    let exportCount = 0;
    const backend = await createStorage({
      databaseName: databaseName(),
      failoverSnapshotFailureInjector: () => {
        exportCount += 1;
        if (exportCount === 5) throw new Error("temporary snapshot export failure");
        if (exportCount === 6)
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    await backend.repositories.workspaces.save(record("workspace-1", "Before import"));
    await backend.repositories.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await backend.repositories.importPreviews.save(preview("journal-preview", "Imported"));
    const decision: ImportCommitDecision = {
      previewId: "journal-preview",
      acceptedRepairIds: [],
      confirmedIssueIds: []
    };
    const committed = await backend.repositories.workspaces.commitImport(decision);
    expect(committed).toMatchObject({ ok: true });
    decision.acceptedRepairIds.push("mutated-repair-id");
    decision.confirmedIssueIds.push("mutated-issue-id");

    const trigger = await backend.repositories.workspaces.save(record("workspace-2", "Trigger"));
    expect(trigger).toMatchObject({ ok: true });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.importPreviews.get("journal-preview")).toMatchObject({
      ok: true,
      value: { status: "committed" }
    });
    expect(await backend.repositories.workspaces.get("workspace-1")).toEqual(committed);
    backend.repositories.close();
  });

  it("rolls the warm shadow back when the second journal replay fails", async () => {
    let exportMode: "ok" | "operation" | "unavailable" = "ok";
    let replayFailuresEnabled = false;
    let replayAfterSettings = 0;
    let failRead = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      failoverSnapshotFailureInjector: () => {
        if (exportMode === "operation") throw new Error("temporary snapshot export failure");
        if (exportMode === "unavailable") {
          replayFailuresEnabled = true;
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
        }
      },
      failureInjector: (stage) => {
        if (replayFailuresEnabled && stage === "after-settings") {
          replayAfterSettings += 1;
          if (replayAfterSettings === 2) throw new Error("second replay fails");
        }
      },
      operationFailureInjector: (operation) => {
        if (failRead && operation === "workspace.get")
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    await backend.repositories.workspaces.save(record("workspace-1", "Before imports"));
    await backend.repositories.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await backend.repositories.importPreviews.save(preview("journal-a", "Import A"));
    await backend.repositories.importPreviews.save(preview("journal-b", "Import B"));
    exportMode = "operation";
    const first = await backend.repositories.workspaces.commitImport({
      previewId: "journal-a",
      acceptedRepairIds: [],
      confirmedIssueIds: []
    });
    expect(first).toMatchObject({ ok: true });
    exportMode = "unavailable";
    const second = await backend.repositories.workspaces.commitImport({
      previewId: "journal-b",
      acceptedRepairIds: [],
      confirmedIssueIds: []
    });
    expect(second).toMatchObject({ ok: true });
    expect(backend.kind).toBe("dexie");
    expect(backend.fallbackReady).toBe(false);
    const shadow = (backend as unknown as { memory: MemoryStorage }).memory;
    expect(await shadow.snapshots.list("workspace-1")).toEqual({ ok: true, value: [] });

    replayFailuresEnabled = false;
    failRead = true;
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: false,
      error: { kind: "unavailable", operation: "workspace.get" }
    });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.snapshots.list("workspace-1")).toMatchObject({
      ok: true,
      value: [
        expect.objectContaining({ kind: "before_import" }),
        expect.objectContaining({ kind: "before_import" })
      ]
    });
    backend.repositories.close();
  });

  it("rolls generated snapshots back when the second journal replay fails", async () => {
    let exportMode: "ok" | "operation" | "unavailable" = "ok";
    let replayFailuresEnabled = false;
    let createReplays = 0;
    let failRead = false;
    const backend = await createStorage({
      databaseName: databaseName(),
      failureInjector: (stage) => {
        if (replayFailuresEnabled && stage === "before-create-retention") {
          createReplays += 1;
          if (createReplays === 2) throw new Error("second replay fails");
        }
      },
      failoverSnapshotFailureInjector: () => {
        if (exportMode === "operation") throw new Error("temporary snapshot export failure");
        if (exportMode === "unavailable") {
          replayFailuresEnabled = true;
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
        }
      },
      operationFailureInjector: (operation) => {
        if (failRead && operation === "workspace.get")
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    exportMode = "operation";
    await backend.repositories.snapshots.create({
      id: "journal-snapshot-a",
      workspaceId: "workspace-1",
      kind: "manual",
      createdAt: "2026-08-01T00:00:00.000Z",
      domain: workspace("A")
    });
    exportMode = "unavailable";
    await backend.repositories.snapshots.create({
      id: "journal-snapshot-b",
      workspaceId: "workspace-1",
      kind: "manual",
      createdAt: "2026-08-01T00:00:01.000Z",
      domain: workspace("B")
    });
    expect(backend.kind).toBe("dexie");
    const shadow = (backend as unknown as { memory: MemoryStorage }).memory;
    expect(await shadow.snapshots.list("workspace-1")).toEqual({ ok: true, value: [] });

    replayFailuresEnabled = false;
    failRead = true;
    await backend.repositories.workspaces.get("workspace-1");
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.snapshots.list("workspace-1")).toMatchObject({
      ok: true,
      value: [
        expect.objectContaining({ id: "journal-snapshot-b" }),
        expect.objectContaining({ id: "journal-snapshot-a" })
      ]
    });
    backend.repositories.close();
  });

  it("keeps ambiguous-looking cache identities through warm-shadow hydration and failover", async () => {
    const name = databaseName();
    const durable = new DexieStorage({ databaseName: name });
    await durable.open();
    await durable.providerCache.save({
      id: "first-cache",
      providerId: "a:b",
      requestFingerprint: "c",
      value: { route: "first" },
      createdAt: "2026-08-01T00:00:00.000Z",
      expiresAt: "2027-08-01T00:00:00.000Z"
    });
    await durable.providerCache.save({
      id: "second-cache",
      providerId: "a",
      requestFingerprint: "b:c",
      value: { route: "second" },
      createdAt: "2026-08-01T00:00:00.000Z",
      expiresAt: "2027-08-01T00:00:00.000Z"
    });
    durable.close();
    let failRead = false;
    const backend = await createStorage({
      databaseName: name,
      operationFailureInjector: (operation) => {
        if (failRead && operation === "workspace.get")
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    failRead = true;
    expect(await backend.repositories.workspaces.get("trigger-failover")).toMatchObject({
      ok: false,
      error: { kind: "unavailable", operation: "workspace.get" }
    });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.providerCache.get("a:b", "c")).toMatchObject({
      ok: true,
      value: { id: "first-cache", value: { route: "first" } }
    });
    expect(await backend.repositories.providerCache.get("a", "b:c")).toMatchObject({
      ok: true,
      value: { id: "second-cache", value: { route: "second" } }
    });
    backend.repositories.close();
  });

  it("replays a durable import transaction exactly when its post-commit export is unavailable", async () => {
    let failExport = false;
    const name = databaseName();
    const backend = await createStorage({
      databaseName: name,
      now: (() => {
        let tick = 0;
        return () => new Date(`2026-08-01T00:00:${String(tick++).padStart(2, "0")}.000Z`);
      })(),
      failoverSnapshotFailureInjector: () => {
        if (failExport)
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    await backend.repositories.workspaces.save(record("workspace-1", "Before import"));
    await backend.repositories.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await backend.repositories.importPreviews.save(
      preview("export-failure-preview", "After import")
    );
    failExport = true;

    const committed = await backend.repositories.workspaces.commitImport({
      previewId: "export-failure-preview",
      acceptedRepairIds: [],
      confirmedIssueIds: []
    });

    expect(committed).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "After import" } } }
    });
    expect(backend.kind).toBe("memory");
    expect(backend.runtimeFailure).toMatchObject({ kind: "unavailable", operation: "open" });
    expect(backend.fallbackReady).toBe(true);
    expect(backend.fallbackError).toBeUndefined();
    const durable = new DexieStorage({ databaseName: name });
    await durable.open();
    const durableWorkspace = await durable.workspaces.get("workspace-1");
    const durableRecent = await durable.settings.get("recentWorkspaceId");
    const durablePreview = await durable.importPreviews.get("export-failure-preview");
    const durableSnapshots = await durable.snapshots.list("workspace-1");
    expect(durableSnapshots).toMatchObject({
      ok: true,
      value: [expect.objectContaining({ kind: "before_import" })]
    });
    expect(await backend.repositories.workspaces.get("workspace-1")).toEqual(durableWorkspace);
    expect(await backend.repositories.settings.get("recentWorkspaceId")).toEqual(durableRecent);
    expect(await backend.repositories.importPreviews.get("export-failure-preview")).toEqual(
      durablePreview
    );
    expect(await backend.repositories.snapshots.list("workspace-1")).toEqual(durableSnapshots);
    expect(
      await backend.repositories.workspaces.save(record("workspace-1", "Edited in memory"))
    ).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Edited in memory" } } }
    });
    durable.close();
    backend.repositories.close();
  });

  it("keeps readable Dexie data when initial shadow snapshot export fails and recovers fallback safety later", async () => {
    let failSnapshot = true;
    let failRead = false;
    const name = databaseName();
    const durable = new DexieStorage({ databaseName: name });
    await durable.open();
    await durable.workspaces.save(record("workspace-1", "Persisted before factory"));
    durable.close();

    const backend = await createStorage({
      databaseName: name,
      failoverSnapshotFailureInjector: () => {
        if (failSnapshot) throw new Error("injected initial shadow export failure");
      },
      operationFailureInjector: (operation) => {
        if (failRead && operation === "workspace.get")
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    expect(backend.kind).toBe("dexie");
    expect(backend.fallbackReady).toBe(false);
    expect(backend.fallbackError).toMatchObject({ operation: "open" });
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Persisted before factory" } } }
    });

    failRead = true;
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: false,
      error: { kind: "unavailable", operation: "workspace.get" }
    });
    expect(backend.kind).toBe("dexie");
    expect(backend.fallbackReady).toBe(false);

    failRead = false;
    failSnapshot = false;
    expect(
      await backend.repositories.workspaces.save(record("workspace-1", "Resynchronized"))
    ).toMatchObject({ ok: true });
    expect(backend.fallbackReady).toBe(true);
    expect(backend.fallbackError).toBeUndefined();

    failRead = true;
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: false,
      error: { kind: "unavailable", operation: "workspace.get" }
    });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Resynchronized" } } }
    });
    backend.repositories.close();
  });

  it("retries a transient initial unavailable shadow export before retaining durable state", async () => {
    let exportAttempts = 0;
    const name = databaseName();
    const durable = new DexieStorage({ databaseName: name });
    await durable.open();
    await durable.workspaces.save(record("workspace-1", "Persisted before retry"));
    durable.close();

    const backend = await createStorage({
      databaseName: name,
      failoverSnapshotFailureInjector: () => {
        exportAttempts += 1;
        if (exportAttempts === 1)
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    expect(exportAttempts).toBe(2);
    expect(backend.kind).toBe("dexie");
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Persisted before retry" } } }
    });
    backend.repositories.close();
  });

  it("keeps Dexie readable after consecutive initial unavailable shadow exports and recovers safety", async () => {
    let exportAttempts = 0;
    let failSnapshot = true;
    const name = databaseName();
    const durable = new DexieStorage({ databaseName: name });
    await durable.open();
    await durable.workspaces.save(record("workspace-1", "Persisted through export failures"));
    durable.close();

    const backend = await createStorage({
      databaseName: name,
      failoverSnapshotFailureInjector: () => {
        exportAttempts += 1;
        if (failSnapshot)
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    expect(exportAttempts).toBe(2);
    expect(backend.kind).toBe("dexie");
    expect(backend.fallbackReady).toBe(false);
    expect(backend.fallbackError).toMatchObject({ kind: "unavailable", operation: "open" });
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Persisted through export failures" } } }
    });

    failSnapshot = false;
    expect(
      await backend.repositories.workspaces.save(
        record("workspace-1", "Resynchronized after retry")
      )
    ).toMatchObject({ ok: true });
    expect(backend.fallbackReady).toBe(true);
    expect(backend.fallbackError).toBeUndefined();
    backend.repositories.close();
  });

  it("serializes durable mutations and their shadow exports before reads can fail over", async () => {
    let exportCount = 0;
    let releaseExport: (() => void) | undefined;
    const blockedExport = new Promise<void>((resolve) => {
      releaseExport = resolve;
    });
    let exportBlocked: (() => void) | undefined;
    const exportStarted = new Promise<void>((resolve) => {
      exportBlocked = resolve;
    });
    let failRead = false;
    const durableOperations: string[] = [];
    const backend = await createStorage({
      databaseName: databaseName(),
      failoverSnapshotObserver: async () => {
        exportCount += 1;
        if (exportCount === 3) {
          exportBlocked?.();
          await blockedExport;
        }
      },
      operationFailureInjector: (operation) => {
        durableOperations.push(operation);
        if (failRead && operation === "workspace.get")
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
      }
    });
    await backend.repositories.workspaces.save(record("workspace-1", "Initial"));

    const settingWrite = backend.repositories.settings.set({
      key: "recentWorkspaceId",
      value: "workspace-1",
      updatedAt: "2026-08-01T00:00:00.000Z"
    });
    await exportStarted;
    const workspaceWrite = backend.repositories.workspaces.save(record("workspace-1", "Latest"));
    const readDuringQueue = backend.repositories.workspaces.get("workspace-1");
    await Promise.resolve();
    expect(durableOperations.filter((operation) => operation === "workspace.save")).toHaveLength(1);

    releaseExport?.();
    await Promise.all([settingWrite, workspaceWrite]);
    expect(await readDuringQueue).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Latest" } } }
    });
    const durableWorkspace = await backend.repositories.workspaces.get("workspace-1");
    const durableRecent = await backend.repositories.settings.get("recentWorkspaceId");

    failRead = true;
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: false,
      error: { kind: "unavailable", operation: "workspace.get" }
    });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.workspaces.get("workspace-1")).toEqual(durableWorkspace);
    expect(await backend.repositories.settings.get("recentWorkspaceId")).toEqual(durableRecent);
    backend.repositories.close();
  });

  it("serializes a blocked unavailable read before a queued mutation so failover cannot discard it", async () => {
    let releaseRead: (() => void) | undefined;
    const blockedRead = new Promise<void>((resolve) => {
      releaseRead = resolve;
    });
    let signalReadStarted: (() => void) | undefined;
    const readStarted = new Promise<void>((resolve) => {
      signalReadStarted = resolve;
    });
    let blockNextRead = false;
    const durableOperations: string[] = [];
    const backend = await createStorage({
      databaseName: databaseName(),
      operationFailureInjector: async (operation) => {
        if (operation === "workspace.get" && blockNextRead) {
          durableOperations.push(operation);
          signalReadStarted?.();
          await blockedRead;
          throw Object.assign(new Error("database closed"), { name: "DatabaseClosedError" });
        }
        durableOperations.push(operation);
      }
    });
    await backend.repositories.workspaces.save(record("workspace-1", "Initial"));
    durableOperations.length = 0;
    blockNextRead = true;

    const unavailableRead = backend.repositories.workspaces.get("workspace-1");
    await readStarted;
    const queuedWrite = backend.repositories.workspaces.save(record("workspace-1", "Latest"));
    await Promise.resolve();

    // The queued write must not reach durable storage while the prior read can still fail over.
    expect(durableOperations).toEqual(["workspace.get"]);
    releaseRead?.();

    expect(await unavailableRead).toMatchObject({
      ok: false,
      error: { kind: "unavailable", operation: "workspace.get" }
    });
    expect(await queuedWrite).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Latest" } } }
    });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { domain: { trip: { title: "Latest" } } }
    });
    expect(durableOperations).toEqual(["workspace.get"]);
    backend.repositories.close();
  });

  it("fails over when IndexedDB becomes unavailable during a workspace save", async () => {
    const unavailable = Object.assign(new Error("database closed"), {
      name: "DatabaseClosedError"
    });
    const backend = await createStorage({
      databaseName: databaseName(),
      operationFailureInjector: (operation) => {
        if (operation === "workspace.save") throw unavailable;
      }
    });

    expect(await backend.repositories.workspaces.save(record())).toMatchObject({
      ok: false,
      error: { kind: "unavailable", operation: "workspace.save" }
    });
    expect(backend.kind).toBe("memory");
    expect(await backend.repositories.workspaces.get("workspace-1")).toMatchObject({
      ok: true,
      value: { id: "workspace-1" }
    });
    backend.repositories.close();
  });

  it("serializes reverse-completing saves so the newest scheduled workspace is durable", async () => {
    let current = record("workspace-1", "First");
    const pending: Array<(value: { ok: true; value: WorkspaceRecord }) => void> = [];
    const persistedTitles: string[] = [];
    const statuses: string[] = [];
    const controller = new AutosaveController({
      repository: {
        save: (workspace) =>
          new Promise((resolve) => {
            persistedTitles.push(workspace.domain.trip.title);
            pending.push(resolve);
          })
      },
      getWorkspace: () => current,
      durability: "durable",
      onStatus: (status) => statuses.push(status)
    });
    controller.schedule();
    const flush = controller.flush();
    current = record("workspace-1", "Second");
    controller.schedule();
    expect(persistedTitles).toEqual(["First"]);
    pending.shift()?.({ ok: true, value: record("workspace-1", "First") });
    await vi.waitFor(() => expect(persistedTitles).toEqual(["First", "Second"]));
    pending.shift()?.({ ok: true, value: record("workspace-1", "Second") });
    await flush;
    expect(persistedTitles).toEqual(["First", "Second"]);
    expect(statuses).toEqual(["saving", "saving", "saved"]);
    controller.dispose();
  });

  it("ignores an in-flight save after disposal without scheduling another save or status", async () => {
    const statuses: string[] = [];
    const pending: Array<(value: { ok: true; value: WorkspaceRecord }) => void> = [];
    const save = vi.fn(
      () => new Promise<{ ok: true; value: WorkspaceRecord }>((resolve) => pending.push(resolve))
    );
    const controller = new AutosaveController({
      repository: { save },
      getWorkspace: () => record(),
      durability: "durable",
      onStatus: (status) => statuses.push(status)
    });
    controller.schedule();
    const flushing = controller.flush();
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    controller.schedule();
    controller.dispose();
    pending.shift()?.({ ok: true, value: record() });
    expect(await flushing).toMatchObject({ ok: true, value: undefined });
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(["saving"]);
  });
});
