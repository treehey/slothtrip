import type { ExpenseChanges, WorkspaceHistory } from "@slothtrip/core";
import type { ImportPreview, ImportRequest } from "@slothtrip/importer";
import type { Booking, Money, Source, TimeSpec } from "@slothtrip/schema";
import type { AutosaveStatus, SnapshotRecord, WorkspaceRecord } from "@slothtrip/storage";

/** Shared Map/Plan UI state; it never owns a second Workspace representation. */
export interface SelectionState {
  currentDayId?: string;
  selectedItemId?: string;
  mode: "plan" | "map";
  inspector: "item" | "issues" | "import" | "export" | null;
}

export const initialSelectionState: SelectionState = {
  mode: "plan",
  inspector: null
};

export type StructuredInputSource =
  | { kind: "file"; request: ImportRequest }
  | { kind: "paste"; text: string; fileName: "pasted-trip.json" | "pasted-trip.yaml" };
export interface ImportConfirmation {
  previewId: string;
  acceptedRepairIds: string[];
  confirmedIssueIds: string[];
}
export interface StudioState {
  session: { phase: "booting" | "landing" | "ready" | "degraded" | "failed"; messageKey?: string };
  workspace: { record?: WorkspaceRecord };
  selection: SelectionState;
  import: {
    phase: "idle" | "reading" | "preview" | "committing" | "failed";
    preview?: ImportPreview;
  };
  history: WorkspaceHistory;
  persistence: { status: AutosaveStatus; snapshots: SnapshotRecord[] };
  export: { phase: "idle" | "exporting" | "ready" | "failed"; lastJson?: string };
}

export type StudioIntent =
  | { type: "open-example" }
  | {
      type: "copy-official-prompt";
      phase: "discuss" | "generate" | "repair";
      language: "zh-CN" | "en";
    }
  | { type: "import-content"; source: StructuredInputSource }
  | { type: "confirm-import"; decision: ImportConfirmation }
  | { type: "select-day"; dayId: string }
  | { type: "select-item"; itemId?: string }
  | { type: "set-mode"; mode: SelectionState["mode"] }
  | { type: "update-item-time"; itemId: string; value: TimeSpec }
  | { type: "update-item-booking"; itemId: string; value?: Booking }
  | { type: "reorder-item"; itemId: string; targetIndex: number }
  | { type: "move-item"; itemId: string; targetDayId: string; targetIndex: number }
  | { type: "schedule-candidate"; candidateId: string; targetDayId: string; targetIndex: number }
  | { type: "return-item-to-candidates"; itemId: string }
  | { type: "update-expense"; expenseId: string; changes: ExpenseChanges }
  | { type: "update-item-sources"; itemId: string; value: Source[] }
  | { type: "update-trip-budget-target"; value?: Money }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "restore-snapshot"; snapshotId: string }
  | { type: "export-json" };

export type StudioOutcome =
  | { status: "accepted"; affectedEntityIds?: string[] }
  | { status: "rejected"; code: string; messageKey: string }
  | { status: "unavailable"; code: string; messageKey: string };

/** M4-A freezes the view seam; orchestration is deliberately deferred to M4-B. */
export interface StudioRuntime {
  start(): Promise<StudioOutcome>;
  dispatch(intent: StudioIntent): Promise<StudioOutcome>;
  getState(): Readonly<StudioState>;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}
