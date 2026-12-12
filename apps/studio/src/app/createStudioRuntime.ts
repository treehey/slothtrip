import { configureStore, createAction } from "@reduxjs/toolkit";
import { createWorkspaceHistory } from "@slothtrip/core";
import { planningPrompt } from "@slothtrip/prompts";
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

export interface RuntimeOptions {
  storage?: StorageFactoryOptions;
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
    if (backend?.kind === "memory") {
      changes.session = { phase: "degraded" };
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
      backend = await createStorage(options.storage);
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
  async function preview(request: ImportRequest) {
    patch({ import: { phase: "reading" } });
    const result = await runStructuredImport(request);
    if (disposed) return rejected("closed");
    const { source, status, normalizedCandidate, repairs, issues } = result;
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
    patch({ import: { phase: "preview", preview: { ...result, id } } });
    return accepted;
  }
  async function execute(intent: StudioIntent): Promise<StudioOutcome> {
    const current = state();
    const record = current.workspace.record;
    const selection = current.selection;
    switch (intent.type) {
      case "copy-official-prompt": {
        const content =
          intent.phase === "repair"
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
              }
        );
      case "cancel-import":
        patch({ import: { phase: "idle" } });
        return accepted;
      case "confirm-import": {
        const input = current.import.preview;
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
        return result.ok ? activate(result.value) : rejected("snapshot");
      }
    }
    if (!record) return rejected("missing");
    const domain = record.domain;
    switch (intent.type) {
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
      result.workspace.itemsById[result.selectedItemId ?? selection.selectedItemId ?? ""];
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
        currentDayId: item?.dayId ?? selection.currentDayId,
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
