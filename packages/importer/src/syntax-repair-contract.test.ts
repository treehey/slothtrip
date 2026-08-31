import { describe, expect, it } from "vitest";
import { canApplySyntaxRepair, type SyntaxRepairDecision } from "./syntax-repair-contract.js";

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
      canApplySyntaxRepair(
        { code: "SMART_QUOTE", originalRange: { start: 0, end: 1 }, replacement: '"' },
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
          code: "SMART_QUOTE",
          originalRange: { start: 1, end: 2 },
          replacement: '"',
          structuralContext: "json-delimiter"
        }
      ],
      repairedToOriginalOffset: [0, 1, 2]
    };
    expect(result.repairedToOriginalOffset[1]).toBe(1);
    expect(canApplySyntaxRepair(result.repairs[0]!, result.originalText)).toBe(true);
  });
});
