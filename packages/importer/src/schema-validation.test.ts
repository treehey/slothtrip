import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { validateSchema } from "./schema-validation.js";

describe("Schema validation stage", () => {
  it("validates the 1.0.0 shape before migration", () => {
    const legacy: unknown = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "packages/test-fixtures/fixtures/migrations/minimal-1.0.0.json"),
        "utf8"
      )
    );

    expect(validateSchema(legacy, "1.0.0")).toMatchObject({ valid: true, issues: [] });
  });

  it("rejects 1.1-only fields against the real 1.0.0 contract", () => {
    const legacy = JSON.parse(
      readFileSync(
        resolve(process.cwd(), "packages/test-fixtures/fixtures/migrations/minimal-1.0.0.json"),
        "utf8"
      )
    ) as Record<string, unknown>;
    const places = legacy["places"] as Array<{ geo?: Record<string, unknown> }>;
    places[0]!.geo = { ...(places[0]!.geo ?? {}), crs: "WGS84" };

    const result = validateSchema(legacy, "1.0.0");

    expect(result.valid).toBe(false);
    expect(result.issues).toContainEqual(
      expect.objectContaining({
        code: "SCHEMA_ADDITIONALPROPERTIES",
        documentPath: "/places/0/geo"
      })
    );
  });

  it("maps errors to stable message keys and JSON Pointer paths", () => {
    const invalid = {
      schema_version: "1.1.0",
      trip: {
        id: "trip_schema_stage",
        title: 42,
        start_date: "2026-08-15",
        end_date: "2026-08-15",
        default_currency: "CNY"
      },
      places: [],
      days: []
    };
    const first = validateSchema(invalid);
    const second = validateSchema(invalid);
    const issue = first.issues.find((entry) => entry.documentPath === "/trip/title");

    expect(issue).toMatchObject({ code: "SCHEMA_TYPE", messageKey: "import.schema.type" });
    expect(issue?.fingerprint).toBe(
      second.issues.find((entry) => entry.documentPath === "/trip/title")?.fingerprint
    );
  });
});
