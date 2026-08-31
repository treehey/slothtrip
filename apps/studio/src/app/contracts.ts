import type { ExpenseChanges } from "@slothtrip/core";
import type { Booking, Money, Source, TimeSpec } from "@slothtrip/schema";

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

export type StudioIntent =
  | { type: "open-example" }
  | { type: "import-content"; source: { fileName: string; bytes: Uint8Array; mediaType?: string } }
  | { type: "confirm-import"; previewId: string; acceptedRepairIds: string[]; confirmedIssueIds: string[] }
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
  getState(): Readonly<{ selection: SelectionState }>;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}
