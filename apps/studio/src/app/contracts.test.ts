import { describe, expect, it } from "vitest";
import { initialSelectionState, type StudioIntent, type StudioOutcome } from "./contracts.js";

describe("M4 Studio contracts", () => {
  it("keeps Map/Plan selection as UI state without a workspace copy", () => {
    expect(initialSelectionState).toEqual({ mode: "plan", inspector: null });
    expect("workspace" in initialSelectionState).toBe(false);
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
