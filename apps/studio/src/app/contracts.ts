import type {
  EditableItemField,
  RoadUpdate,
  ExpenseChanges,
  TripIssue,
  WorkspaceHistory
} from "@slothtrip/core";
import type { ImportPreview, ImportRequest } from "@slothtrip/importer";
import type { TripReview } from "./tripReply.js";
import type { Booking, Geo, Money, Source, TimeSpec } from "@slothtrip/schema";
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
  reviewed?: boolean;
  acceptedRepairIds: string[];
  confirmedIssueIds: string[];
}
export interface StudioState {
  session: {
    phase: "booting" | "landing" | "ready" | "demo" | "degraded" | "failed";
    messageKey?: string;
  };
  workspace: { record?: WorkspaceRecord };
  selection: SelectionState;
  import: {
    phase: "idle" | "reading" | "preview" | "committing" | "failed";
    preview?: ImportPreview & { review?: TripReview };
  };
  history: WorkspaceHistory;
  persistence: { status: AutosaveStatus; snapshots: SnapshotRecord[] };
  export: {
    phase: "idle" | "exporting" | "ready" | "failed";
    lastJson?: string;
    issues?: TripIssue[];
  };
}

export type StudioIntent =
  | { type: "apply-road-legs"; dayId: string; legs: RoadUpdate[] }
  | { type: "open-example" }
  | { type: "append-day" }
  | { type: "cancel-import" }
  | { type: "flush" }
  | { type: "confirm-place-match"; placeId: string; geo?: Geo }
  | { type: "copy-guidebook"; material: string; preferences: string; inChat?: boolean }
  | { type: "copy-trip-reply"; content: string }
  | {
      type: "add-place";
      name: string;
      notes?: string;
      geo?: Geo;
      target?: { dayId: string; index: number };
    }
  | {
      type: "update-item-field";
      itemId: string;
      field: EditableItemField;
      editId?: string;
      value: string | undefined;
    }
  | {
      type: "copy-official-prompt";
      phase: "discuss" | "generate" | "repair";
      language: "zh-CN" | "en";
    }
  | { type: "import-content"; source: StructuredInputSource; tripReply?: boolean }
  | { type: "confirm-import"; decision: ImportConfirmation }
  | { type: "select-day"; dayId: string }
  | { type: "select-item"; itemId?: string }
  | { type: "set-mode"; mode: SelectionState["mode"] }
  | { type: "update-item-time"; itemId: string; value: TimeSpec }
  | { type: "update-item-booking"; itemId: string; value?: Booking }
  | { type: "reorder-item"; itemId: string; targetIndex: number }
  | { type: "move-item"; itemId: string; targetDayId: string; targetIndex: number }
  | {
      type: "schedule-candidate";
      candidateId: string;
      targetDayId: string;
      targetIndex: number;
      replaceItemId?: string;
    }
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

/** The single interface between views and local workspace orchestration. */
export interface StudioRuntime {
  start(): Promise<StudioOutcome>;
  dispatch(intent: StudioIntent): Promise<StudioOutcome>;
  getState(): Readonly<StudioState>;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}
