import { describe, expect, it } from "vitest";
import { createTripIssue, prepareWorkspaceCandidate } from "@slothtrip/core";
import type { TripSpecDocument } from "@slothtrip/schema";
import { createImportSummary } from "./summary.js";

describe("import summary stage", () => {
  it("derives counts from the workspace candidate, Issue list, and repairs", () => {
    const prepared = prepareWorkspaceCandidate(document());
    const issues = [
      createTripIssue({
        code: "ROUTE_VALIDATION_REQUIRED",
        severity: "warning",
        stage: "route",
        messageKey: "import.route.validationRequired",
        itemId: "item_summary"
      }),
      createTripIssue({
        code: "BUDGET_MISSING",
        severity: "warning",
        stage: "budget",
        messageKey: "import.budget.missing"
      })
    ];
    const candidate = prepared.candidate;
    if (candidate === undefined) {
      throw new Error("Expected a safe workspace candidate.");
    }

    expect(
      createImportSummary(candidate, issues, [
        {
          id: "repair_summary",
          code: "DEFAULT_EMPTY_ARRAY",
          descriptionKey: "import.repair.default_empty_array",
          requiresConfirmation: false
        }
      ])
    ).toMatchObject({
      dayCount: 1,
      placeCount: 0,
      itemCount: 1,
      candidateCount: 0,
      warningCount: 2,
      missingTimeCount: 1,
      missingBudgetCount: 1,
      pendingRouteValidationCount: 1,
      repairCount: 1
    });
  });
});

function document(): TripSpecDocument {
  return {
    schema_version: "1.1.0",
    trip: {
      id: "trip_summary",
      title: "Summary",
      start_date: "2026-08-15",
      end_date: "2026-08-15",
      default_currency: "CNY",
      budget_target: { amount: 1, currency: "CNY" }
    },
    places: [],
    days: [
      {
        id: "day_summary",
        date: "2026-08-15",
        items: [
          {
            id: "item_summary",
            type: "other",
            title: "Summary item",
            time: { precision: "unscheduled" }
          }
        ]
      }
    ],
    travelers: [],
    candidate_items: [],
    alternative_groups: [],
    trip_expenses: []
  };
}
