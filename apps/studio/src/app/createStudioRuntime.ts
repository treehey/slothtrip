import { configureStore, createAction } from "@reduxjs/toolkit";
import { createWorkspaceHistory } from "@slothtrip/core";
import { guidebookPrompt, planningPrompt } from "@slothtrip/prompts";
import { runStructuredImport, IMPORT_LIMITS, type ImportRequest } from "@slothtrip/importer";
import {
  AutosaveController,
  AutosaveLifecycleAdapter,
  createStorage,
  DEFAULT_IMPORT_PREVIEW_TTL_MS,
  type StorageBackend,
  type StorageFactoryOptions,
  type WorkspaceRecord
} from "@slothtrip/storage";
import example from "../../../../examples/qingyuan-3d2n.v1.1.0.sample.json";
import {
  initialSelectionState,
  type StudioRuntime,
  type StudioIntent,
  type StudioOutcome,
  type StudioState
} from "./contracts.js";
import { edit } from "./edit.js";
import { demoTrip } from "./demo.js";
import { cityDemo, type DemoCity } from "./cityDemo.js";
import { browserDownload, prepareDownload, type Download } from "./download.js";
import { reviewReply, tripPacket } from "./tripReply.js";

export interface RuntimeOptions {
  demo?: boolean;
  demoCity?: DemoCity;
  overview?: boolean;
  storage?: StorageFactoryOptions;
  download?: Download;
  delayMs?: number;
  copy?: (text: string) => Promise<void>;
}
const accepted: StudioOutcome = { status: "accepted" };
const rejected = (code: string): StudioOutcome => ({
  status: "rejected",
  code,
  messageKey: "studio." + code
});
const initial: StudioState = {
  session: { phase: "booting" },
  workspace: {},
  history: createWorkspaceHistory(),
  selection: initialSelectionState,
  persistence: { status: "idle", snapshots: [] },
  import: { phase: "idle" },
  export: { phase: "idle" }
};
const change = createAction<Partial<StudioState>>("studio/change");

export function createStudioRuntime(options: RuntimeOptions = {}): StudioRuntime {
  const store = configureStore({
    reducer: (state: StudioState = initial, action) =>
      change.match(action) ? { ...state, ...action.payload } : state,
    devTools: false
  });
  const state = store.getState;
  let backend: StorageBackend;
  let autosave: AutosaveController;
  let lifecycle: AutosaveLifecycleAdapter | undefined;
  let disposed = false;
  let starting: Promise<StudioOutcome> | undefined;
  let busy = false;
  const patch = (changes: Partial<StudioState>) => {
    if (disposed) return;
    if (backend?.kind === "memory" && changes.session?.phase !== "failed") {
      changes.session = { phase: options.demo ? "demo" : "degraded" };
      const persistence = changes.persistence ?? state().persistence;
      if (persistence.status === "saved")
        changes.persistence = { ...persistence, status: "unsaved" };
    }
    store.dispatch(change(changes));
  };

  async function activate(record?: WorkspaceRecord) {
    const snapshots = record ? await backend.repositories.snapshots.list(record.id) : undefined;
    patch({
      session: { phase: record ? "ready" : "landing" },
      workspace: { record },
      selection: { ...initialSelectionState, currentDayId: record?.domain.dayOrder[0] },
      history: createWorkspaceHistory(),
      import: { phase: "idle" },
      export: { phase: "idle" },
      persistence: {
        status: record ? "saved" : "idle",
        snapshots: snapshots?.ok ? snapshots.value : []
      }
    });
    return accepted;
  }
  async function bootstrap() {
    try {
      // An interactive demo must never open the personal database, even briefly.
      backend = await createStorage(options.demo ? { forceMemory: true } : options.storage);
      if (disposed) {
        backend.repositories.close();
        return rejected("closed");
      }
      autosave = new AutosaveController({
        getWorkspace: () => state().workspace.record,
        repository: backend.repositories.workspaces,
        delayMs: options.delayMs,
        durability: () => (backend.kind === "dexie" ? "durable" : "memory"),
        onStatus: (status) => patch({ persistence: { ...state().persistence, status } })
      });
      if (typeof window !== "undefined") {
        lifecycle = new AutosaveLifecycleAdapter(autosave, window, document);
        lifecycle.start();
      }
      // Run M3 expiry once per session instead of retaining abandoned previews forever.
      await backend.repositories.cleanup();
      if (disposed) return rejected("closed");
      if (options.demo) {
        const result = await preview({
          fileName: "route-demo.json",
          bytes: new TextEncoder().encode(
            JSON.stringify(options.demoCity ? cityDemo(options.demoCity) : demoTrip)
          )
        });
        const p = state().import.preview;
        if (
          result.status === "accepted" &&
          p &&
          p.status !== "blocked" &&
          !p.repairs.length &&
          !p.summary.errorCount
        ) {
          const opened = await execute({
            type: "confirm-import",
            decision: {
              previewId: p.id,
              acceptedRepairIds: [],
              confirmedIssueIds: p.issues.filter((i) => i.status === "open").map((i) => i.id)
            }
          });
          if (opened.status === "accepted") {
            if (options.overview) patch({ selection: { ...state().selection, mode: "map" } });
            return opened;
          }
        }
        patch({ session: { phase: "failed" } });
        return rejected("demo");
      }
      let recent = await backend.repositories.workspaces.getMostRecent();
      if (!recent.ok && backend.kind === "memory")
        recent = await backend.repositories.workspaces.getMostRecent();
      if (recent.ok) return await activate(recent.value);
    } catch {
      // Keep an unreadable draft isolated. Opening an example must never overwrite it.
    }
    patch({ session: { phase: "failed" } });
    return rejected("startup");
  }
  async function preview(request: ImportRequest, tripReply = false) {
    patch({ import: { phase: "reading" } });
    const result = await runStructuredImport(request);
    if (disposed) return rejected("closed");
    const { source, status, repairs, issues } = result;
    const domain = state().workspace.record?.domain;
    if (tripReply && !domain) {
      patch({ import: { phase: "failed" } });
      return rejected("missing");
    }
    // A downloaded reply may come back through the file picker after a refresh.
    const tagged =
      domain &&
      Object.keys(result.normalizedCandidate?.rootExtensions ?? {}).some(
        (key) => /^slothtrip\.base_*$/u.test(key) && !Object.hasOwn(domain.rootExtensions, key)
      );
    const reply =
      (tripReply || tagged) && domain && result.normalizedCandidate && status !== "blocked"
        ? reviewReply(domain, result.normalizedCandidate)
        : undefined;
    const normalizedCandidate = reply?.candidate ?? result.normalizedCandidate;
    // M1 fingerprints content. Two open tabs must not share mutable confirmation decisions.
    const id = "preview_" + crypto.randomUUID();
    const stored = await backend.repositories.importPreviews.save({
      id,
      source,
      status,
      normalizedCandidate,
      repairs,
      issues,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + DEFAULT_IMPORT_PREVIEW_TTL_MS).toISOString(),
      originalText:
        request.bytes.length > IMPORT_LIMITS.fileBytes
          ? undefined
          : new TextDecoder("utf-8", { ignoreBOM: true }).decode(request.bytes)
    });
    if (!stored.ok) {
      patch({ import: { phase: "failed" } });
      return rejected("preview");
    }
    patch({
      import: {
        phase: "preview",
        preview: { ...result, id, normalizedCandidate, review: reply?.review }
      }
    });
    return accepted;
  }
  async function execute(intent: StudioIntent): Promise<StudioOutcome> {
    const current = state();
    const record = current.workspace.record;
    const selection = current.selection;
    switch (intent.type) {
      case "copy-trip-reply":
      case "copy-guidebook":
      case "copy-official-prompt": {
        const content =
          intent.type === "copy-trip-reply"
            ? intent.content
            : intent.type === "copy-guidebook"
              ? guidebookPrompt(intent.material, intent.preferences, intent.inChat)
              : intent.phase === "repair"
                ? current.import.preview?.repairPrompt?.content
                : planningPrompt(intent.phase, intent.language).content;
        if (!content) return rejected("prompt");
        try {
          await (options.copy ?? ((text) => navigator.clipboard.writeText(text)))(content);
          return accepted;
        } catch {
          return rejected("clipboard");
        }
      }
      case "flush":
        return (await autosave.flush()).ok ? accepted : rejected("save");
      case "open-example":
        return preview({
          fileName: "qingyuan.json",
          bytes: new TextEncoder().encode(JSON.stringify(example))
        });
      case "import-content":
        return preview(
          intent.source.kind === "file"
            ? intent.source.request
            : {
                fileName: intent.source.fileName,
                bytes: new TextEncoder().encode(intent.source.text)
              },
          intent.tripReply
        );
      case "cancel-import":
        patch({ import: { phase: "idle" } });
        return accepted;
      case "confirm-import": {
        const input = current.import.preview;
        if (
          input?.review &&
          (!record ||
            input.review.block ||
            input.review.base !== tripPacket(record.domain)?.base ||
            (input.review.changes.some((c) => c.risk) && !intent.decision.reviewed))
        )
          return rejected("review");
        if (
          !input ||
          input.status === "blocked" ||
          input.id !== intent.decision.previewId ||
          input.issues.some((i) => i.severity === "fatal")
        )
          return rejected("blocked");
        patch({ import: { phase: "committing", preview: input } });
        const flushed = await autosave.flush();
        if (flushed.ok && !disposed) {
          const committed = await backend.repositories.workspaces.commitImport({
            ...intent.decision,
            workspaceId: record?.id
          });
          if (committed.ok) return activate(committed.value);
        }
        patch({ import: current.import });
        return rejected("commit");
      }
      case "restore-snapshot": {
        if (!current.persistence.snapshots.some((s) => s.id === intent.snapshotId))
          return rejected("snapshot");
        if (!(await autosave.flush()).ok || disposed) return rejected("save");
        const result = await backend.repositories.snapshots.restore(intent.snapshotId);
        if (!result.ok) return rejected("snapshot");
        // A snapshot stores domain data without the dirty flag. Restoring is a new edit.
        const restored = { ...result.value, dirty: true };
        await activate(restored);
        patch({ persistence: { ...state().persistence, status: "unsaved" } });
        autosave.schedule();
        await autosave.flush();
        return accepted;
      }
    }
    if (!record) return rejected("missing");
    const domain = record.domain;
    switch (intent.type) {
      case "export-json": {
        patch({ export: { phase: "exporting" } });
        const result = prepareDownload(record);
        if (result.status !== "exportable" || !result.document || !result.json) {
          patch({ export: { phase: "failed", issues: result.issues } });
          return rejected("invalid");
        }
        try {
          await (options.download ?? browserDownload)(
            "SlothTrip-" + domain.trip.start_date + "-r" + (result.revision ?? 1) + ".json",
            result.json
          );
        } catch {
          patch({ export: { phase: "failed" } });
          return rejected("download");
        }
        if (disposed) return rejected("closed");
        const meta = {
          ...domain.meta,
          revision: result.revision,
          updatedAt: result.document.updated_at
        };
        patch({
          workspace: {
            record: {
              ...record,
              domain: { ...domain, meta },
              dirty: false,
              baseRevision: result.revision ?? record.baseRevision,
              updatedAt: new Date().toISOString()
            }
          },
          persistence: { ...state().persistence, status: "unsaved" },
          export: { phase: "ready", lastJson: result.json, issues: result.issues }
        });
        autosave.schedule();
        await autosave.flush();
        return accepted;
      }
      case "select-day":
        if (!domain.dayOrder.includes(intent.dayId)) return rejected("day");
        patch({
          selection: {
            ...selection,
            currentDayId: intent.dayId,
            selectedItemId: undefined,
            inspector: null
          }
        });
        return accepted;
      case "select-item": {
        const item = intent.itemId ? domain.itemsById[intent.itemId] : undefined;
        if (intent.itemId && !item) return rejected("item");
        patch({
          selection: {
            ...selection,
            currentDayId: item?.dayId ?? selection.currentDayId,
            selectedItemId: item?.id,
            inspector: item ? "item" : null
          }
        });
        return accepted;
      }
      case "set-mode":
        patch({ selection: { ...selection, mode: intent.mode } });
        return accepted;
    }
    const result = edit(domain, current.history, intent);
    if (!result) return rejected("edit");
    const item =
      intent.type === "append-day"
        ? undefined
        : result.workspace.itemsById[result.selectedItemId ?? selection.selectedItemId ?? ""];
    const currentDayId =
      intent.type === "append-day"
        ? result.workspace.dayOrder.at(-1)
        : (item?.dayId ??
          (selection.currentDayId && result.workspace.daysById[selection.currentDayId]
            ? selection.currentDayId
            : result.workspace.dayOrder.at(-1)));
    patch({
      workspace: {
        record: {
          ...record,
          dirty: true,
          domain: result.workspace,
          updatedAt: new Date().toISOString()
        }
      },
      selection: {
        ...selection,
        currentDayId,
        selectedItemId: item?.id,
        inspector: item ? "item" : null
      },
      history: result.history,
      persistence: { ...current.persistence, status: "unsaved" },
      export: { phase: "idle" }
    });
    autosave.schedule();
    return { status: "accepted", affectedEntityIds: result.affectedEntityIds };
  }
  async function dispatch(intent: StudioIntent): Promise<StudioOutcome> {
    if (disposed || !backend || busy || ["booting", "failed"].includes(state().session.phase))
      return rejected("unavailable");
    const exclusive = [
      "open-example",
      "import-content",
      "confirm-import",
      "restore-snapshot",
      "export-json"
    ].includes(intent.type);
    if (exclusive) busy = true;
    try {
      return await execute(intent);
    } catch {
      if (state().import.phase === "reading" || state().import.phase === "committing")
        patch({ import: { phase: "failed" } });
      return rejected("unexpected");
    } finally {
      if (exclusive) busy = false;
    }
  }
  return {
    start: () => (disposed ? Promise.resolve(rejected("closed")) : (starting ??= bootstrap())),
    dispatch,
    getState: state,
    subscribe: store.subscribe,
    dispose() {
      if (disposed) return;
      disposed = true;
      lifecycle?.dispose();
      autosave?.dispose();
      backend?.repositories.close();
    }
  };
}
