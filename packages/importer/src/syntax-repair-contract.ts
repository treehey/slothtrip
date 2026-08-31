/** M4-C repairers must use token-aware parsing and return one of these explicit outcomes. */
export type SyntaxRepairDecision =
  | {
      status: "repaired";
      originalText: string;
      repairedText: string;
      repairs: readonly SyntaxRepairAction[];
      /** Maps every displayed repaired offset back to the original input offset. */
      repairedToOriginalOffset: readonly number[];
    }
  | { status: "blocked"; originalText: string; reason: "ambiguous" | "multiple_fences" | "mixed_content" };

export interface SyntaxRepairAction {
  code: "BOM" | "JSON_COMMENT" | "TRAILING_COMMA" | "SMART_QUOTE" | "SINGLE_FENCE";
  originalRange: { start: number; end: number };
  replacement: string;
  /** Quote repair is allowed only after a token parser proves structural context. */
  structuralContext?: "json-delimiter";
}

/** Explicitly rejects shortcuts that can mutate JSON strings or URLs. */
export function canApplySyntaxRepair(action: SyntaxRepairAction, originalText: string): boolean {
  return (
    action.originalRange.start >= 0 &&
    action.originalRange.end >= action.originalRange.start &&
    action.originalRange.end <= originalText.length &&
    (action.code !== "SMART_QUOTE" || action.structuralContext === "json-delimiter")
  );
}
