import type { WorkspaceDocument } from "@slothtrip/core";
import type { ImportSummary, RepairAction, TripIssue } from "./types.js";

export function createImportSummary(
  candidate: WorkspaceDocument | undefined,
  issues: readonly TripIssue[],
  repairs: readonly RepairAction[]
): ImportSummary {
  const openIssues = issues.filter((issue) => issue.status === "open");
  const items = Object.values(candidate?.itemsById ?? {});

  return {
    dayCount: candidate?.dayOrder.length ?? 0,
    placeCount: Object.keys(candidate?.placesById ?? {}).length,
    itemCount: items.length,
    candidateCount: Object.keys(candidate?.candidatesById ?? {}).length,
    fatalCount: countSeverity(openIssues, "fatal"),
    errorCount: countSeverity(openIssues, "error"),
    warningCount: countSeverity(openIssues, "warning"),
    pendingPlaceConfirmationCount: openIssues.filter(
      (issue) => issue.code === "PLACE_CONFIRMATION_REQUIRED"
    ).length,
    missingTimeCount: items.filter((item) => item.time?.precision === "unscheduled").length,
    missingBudgetCount: openIssues.filter((issue) => issue.code === "BUDGET_MISSING").length,
    pendingRouteValidationCount: new Set(
      openIssues
        .filter((issue) => issue.stage === "route")
        .map((issue) => issue.itemId ?? issue.fingerprint)
    ).size,
    repairCount: repairs.length
  };
}

function countSeverity(issues: readonly TripIssue[], severity: TripIssue["severity"]): number {
  return issues.filter((issue) => issue.severity === severity).length;
}
