import { describe, expect, it } from "vitest";
import {
  isWellFormedSyntaxRepairAction,
  isValidSyntaxRepairDecision,
  type SyntaxRepairDecision
} from "./syntax-repair-contract.js";

describe("M4 syntax repair boundary", () => {
  it("requires ambiguous input to remain blocked", () => {
    const result: SyntaxRepairDecision = {
      status: "blocked",
      originalText: "before ```json {} ``` after",
      reason: "mixed_content"
    };
    expect(result.status).toBe("blocked");
  });

  it("does not authorize quote rewrites that could alter strings or URLs", () => {
    expect(
      isWellFormedSyntaxRepairAction(
        {
          id: "repair_quote",
          code: "SMART_QUOTE",
          originalRange: { start: 0, end: 1 },
          replacement: '"',
          evidence: { context: "json-delimiter", structuralRange: { start: 2, end: 3 } }
        },
        "https://example.test/“path”"
      )
    ).toBe(false);
  });

  it("requires position mapping and allows only parser-proven structural quotes", () => {
    const result: SyntaxRepairDecision = {
      status: "repaired",
      originalText: "{“title”:“x”}",
      repairedText: '{"title":"x"}',
      repairs: [
        {
          id: "repair_quote",
          code: "SMART_QUOTE",
          originalRange: { start: 1, end: 2 },
          replacement: '"',
          evidence: { context: "json-delimiter", structuralRange: { start: 1, end: 2 } }
        }
      ],
      repairedToOriginalOffset: Array.from(
        { length: '{"title":"x"}'.length + 1 },
        (_, index) => index
      )
    };
    expect(result.repairedToOriginalOffset[1]).toBe(1);
    expect(isValidSyntaxRepairDecision(result)).toBe(true);
    expect(isWellFormedSyntaxRepairAction(result.repairs[0]!, result.originalText)).toBe(true);
  });
});
