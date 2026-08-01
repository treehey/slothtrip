import { describe, expect, it } from "vitest";
import { migrateAndNormalize } from "./normalize.js";

describe("normalization stage", () => {
  it("creates a new document and records optional-array defaults", () => {
    const input = {
      schema_version: "1.1.0",
      trip: {
        id: "trip_normalize",
        title: "Normalize",
        start_date: "2026-08-15",
        end_date: "2026-08-15",
        default_currency: "CNY"
      },
      places: [],
      days: [{ id: "day_normalize", date: "2026-08-15", items: [] }]
    };

    const result = migrateAndNormalize(input, "1.1.0");

    expect(result.document).not.toBe(input);
    expect(input).not.toHaveProperty("candidate_items");
    expect(result.document).toMatchObject({
      travelers: [],
      candidate_items: [],
      alternative_groups: [],
      trip_expenses: []
    });
    expect(result.repairs.filter((repair) => repair.code === "DEFAULT_EMPTY_ARRAY")).toHaveLength(
      4
    );
  });
});
