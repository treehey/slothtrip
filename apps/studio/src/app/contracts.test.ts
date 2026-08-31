import { describe, expect, it } from "vitest";
import {
  initialSelectionState,
  type StudioIntent,
  type StudioOutcome,
  type StudioState
} from "./contracts.js";

describe("M4 Studio contracts", () => {
  it("keeps Map/Plan selection as UI state without a workspace copy", () => {
    expect(initialSelectionState).toEqual({ mode: "plan", inspector: null });
    expect("workspace" in initialSelectionState).toBe(false);
  });

  it("freezes prompts, both structured inputs, import decisions, and all state domains", () => {
    const prompt: StudioIntent = {
      type: "copy-official-prompt",
      phase: "discuss",
      language: "zh-CN"
    };
    const file: StudioIntent = {
      type: "import-content",
      source: {
        kind: "file",
        request: { fileName: "trip.json", bytes: new Uint8Array(), mediaType: "application/json" }
      }
    };
    const paste: StudioIntent = {
      type: "import-content",
      source: { kind: "paste", text: "{}", fileName: "pasted-trip.json" }
    };
    const confirm: StudioIntent = {
      type: "confirm-import",
      decision: {
        previewId: "preview_1",
        acceptedRepairIds: ["repair_1"],
        confirmedIssueIds: ["issue_1"]
      }
    };
    const state: StudioState = {
      session: { phase: "landing" },
      workspace: {},
      selection: initialSelectionState,
      import: { phase: "idle" },
      history: { undo: [], redo: [], limit: 100 },
      persistence: { status: "idle", snapshots: [] },
      export: { phase: "idle" }
    };
    expect([prompt, file, paste, confirm].map((intent) => intent.type)).toEqual([
      "copy-official-prompt",
      "import-content",
      "import-content",
      "confirm-import"
    ]);
    expect(Object.keys(state)).toEqual([
      "session",
      "workspace",
      "selection",
      "import",
      "history",
      "persistence",
      "export"
    ]);
  });

  it("expresses edits as intents and expected errors as structured outcomes", () => {
    const intent: StudioIntent = { type: "update-trip-budget-target", value: undefined };
    const outcome: StudioOutcome = {
      status: "rejected",
      code: "BUDGET_PRECONDITION_FAILED",
      messageKey: "workspace.command.budgetPrecondition"
    };
    expect(intent.type).toBe("update-trip-budget-target");
    expect(outcome.status).toBe("rejected");
  });
});
