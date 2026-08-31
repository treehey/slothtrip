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
  | {
      status: "blocked";
      originalText: string;
      reason: "ambiguous" | "multiple_fences" | "mixed_content";
    };

export interface SyntaxRepairAction {
  id: string;
  code: "BOM" | "JSON_COMMENT" | "TRAILING_COMMA" | "SMART_QUOTE" | "SINGLE_FENCE";
  originalRange: { start: number; end: number };
  replacement: string;
  /** Opaque parser/tokenizer evidence; callers cannot manufacture this with plain input. */
  evidence: { kind: "tokenizer"; structuralRange: { start: number; end: number } };
}

/** Explicitly rejects shortcuts that can mutate JSON strings or URLs. */
/** Validates a decision produced by the future M4-C tokenizer; it does not authorize repairs. */
export function isValidSyntaxRepairDecision(decision: SyntaxRepairDecision): boolean {
  if (decision.status === "blocked") return true;
  if (decision.repairedToOriginalOffset.length !== decision.repairedText.length + 1) return false;
  if (decision.repairedToOriginalOffset[0] !== 0) return false;
  if (decision.repairedToOriginalOffset.at(-1) !== decision.originalText.length) return false;
  return decision.repairedToOriginalOffset.every(
    (offset, index, values) =>
      Number.isInteger(offset) &&
      offset >= 0 &&
      offset <= decision.originalText.length &&
      (index === 0 || offset >= values[index - 1]!)
  );
}
export function hasTokenizerEvidence(action: SyntaxRepairAction, originalText: string): boolean {
  return (
    action.originalRange.start >= 0 &&
    action.originalRange.end >= action.originalRange.start &&
    action.originalRange.end <= originalText.length &&
    action.evidence.kind === "tokenizer" &&
    action.evidence.structuralRange.start <= action.originalRange.start &&
    action.originalRange.end <= action.evidence.structuralRange.end
  );
}
