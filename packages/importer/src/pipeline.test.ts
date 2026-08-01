import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FIXTURE_PATHS } from "@slothtrip/test-fixtures";
import { runImport } from "./pipeline.js";
import type { ImportRequest, ImportStatus } from "./types.js";

const FIXTURE_ROOT = resolve(process.cwd(), "packages/test-fixtures/fixtures");

const EXPECTED_STATUS: Record<(typeof FIXTURE_PATHS)[number], ImportStatus> = {
  "valid/minimal-1.1.0.json": "recovered",
  "valid/qingyuan-3d2n-1.1.0.json": "recovered",
  "migrations/minimal-1.0.0.json": "recovered",
  "recoverable/missing-coordinate.json": "recovered",
  "recoverable/missing-budget.yaml": "recovered",
  "recoverable/unknown-crs.json": "recovered",
  "recoverable/incomplete-transport.json": "recovered",
  "confirm-required/duplicate-id.json": "blocked",
  "confirm-required/invalid-reference.json": "recovered",
  "confirm-required/candidate-link-mismatch.json": "recovered",
  "confirm-required/overnight-ambiguous.json": "recovered",
  "fatal/invalid-json.json": "blocked",
  "fatal/invalid-yaml.yaml": "blocked",
  "fatal/unsupported-version.json": "blocked",
  "fatal/missing-trip.json": "blocked",
  "round-trip/extensions.json": "recovered",
  "round-trip/booking-protection.json": "recovered"
};

describe("M1 fixture contract", () => {
  it.each(FIXTURE_PATHS)("classifies %s", async (fixturePath) => {
    const preview = await runImport(readFixture(fixturePath));
    expect(preview.status).toBe(EXPECTED_STATUS[fixturePath]);
    if (preview.status === "blocked") {
      expect(preview.normalizedCandidate).toBeUndefined();
    } else {
      expect(preview.normalizedCandidate).toBeDefined();
    }
  });

  it("covers every fixture with an explicit expected status", () => {
    expect(Object.keys(EXPECTED_STATUS).sort()).toEqual([...FIXTURE_PATHS].sort());
  });
});

describe("migration and normalization", () => {
  it("migrates 1.0.0 audibly without mutating the original document", async () => {
    const preview = await runImport(readFixture("migrations/minimal-1.0.0.json"));
    const original = asRecord(preview.originalDocument);
    const candidate = preview.normalizedCandidate;

    expect(original["schema_version"]).toBe("1.0.0");
    expect(candidate?.meta.schemaVersion).toBe("1.1.0");
    expect(preview.repairs.length).toBeGreaterThan(0);
    expect(preview.issues).toContainEqual(
      expect.objectContaining({ code: "SCHEMA_VERSION_MIGRATED", stage: "normalize" })
    );
    expect(JSON.stringify(original)).not.toContain('"crs":"UNKNOWN"');
    expect(candidate?.placesById["place_start"]?.geo).toMatchObject({
      crs: "UNKNOWN",
      source: "unknown",
      locked: false
    });
  });

  it("repairs only explicit safe compatibility cases and keeps the original untouched", async () => {
    const preview = await runImport(readFixture("recoverable/incomplete-transport.json"));
    const original = asRecord(preview.originalDocument);
    const originalDay = asRecord(asArray(original["days"])[0]);
    const originalItem = asRecord(asArray(originalDay["items"])[0]);
    const candidateItem = preview.normalizedCandidate?.itemsById["item_1"];

    expect(originalItem["time"]).toBeUndefined();
    expect(asRecord(originalItem["transport_from_previous"])["mode"]).toBe("other");
    expect(candidateItem?.time).toEqual({ precision: "unscheduled" });
    expect(preview.normalizedCandidate?.transportSegmentsById["segment_before:item_1"]?.mode).toBe(
      "custom"
    );
    expect(preview.repairs.map((repair) => repair.code)).toEqual(
      expect.arrayContaining(["DEFAULT_UNSCHEDULED_TIME", "MAP_TRANSPORT_OTHER_TO_CUSTOM"])
    );
  });

  it("preserves unknown extensions and protected booking data", async () => {
    const extensions = await runImport(readFixture("round-trip/extensions.json"));
    const booking = await runImport(readFixture("round-trip/booking-protection.json"));

    expect(extensions.normalizedCandidate?.rootExtensions).toEqual(
      asRecord(extensions.originalDocument)["extensions"]
    );
    expect(booking.normalizedCandidate?.itemsById["item_booked"]).toMatchObject({
      booking: { required: true, status: "booked", reference_code: "FIXTURE-BOOKING" },
      protection: "booked"
    });
  });
});

describe("Schema mapping, semantics, and summaries", () => {
  it("maps Ajv failures to stable localized issues", async () => {
    const request = jsonRequest("schema-error.json", {
      schema_version: "1.1.0",
      trip: {
        id: "trip_schema_error",
        title: 42,
        start_date: "2026-08-15",
        end_date: "2026-08-15",
        default_currency: "CNY"
      },
      places: [],
      days: []
    });
    const first = await runImport(request);
    const second = await runImport(request);
    const issue = first.issues.find((entry) => entry.code === "SCHEMA_TYPE");

    expect(first.status).toBe("blocked");
    expect(issue).toMatchObject({
      documentPath: "/trip/title",
      messageKey: "import.schema.type"
    });
    expect(issue?.fingerprint).toBe(
      second.issues.find((entry) => entry.code === "SCHEMA_TYPE")?.fingerprint
    );
    expect(JSON.stringify(issue)).not.toContain("must be");
  });

  it("does not rename duplicate IDs, disconnect invalid references, or guess overnight offsets", async () => {
    const duplicate = await runImport(readFixture("confirm-required/duplicate-id.json"));
    const invalidReference = await runImport(
      readFixture("confirm-required/invalid-reference.json")
    );
    const overnight = await runImport(readFixture("confirm-required/overnight-ambiguous.json"));

    expect(duplicate.status).toBe("blocked");
    expect(duplicate.normalizedCandidate).toBeUndefined();
    expect(asArray(asRecord(duplicate.originalDocument)["places"])).toHaveLength(2);
    expect(duplicate.issues.some((issue) => issue.code === "DUPLICATE_STABLE_ID")).toBe(true);
    expect(invalidReference.normalizedCandidate?.itemsById["item_1"]?.place_id).toBe(
      "place_not_found"
    );
    expect(invalidReference.issues.some((issue) => issue.code === "INVALID_REFERENCE")).toBe(true);
    const time = overnight.normalizedCandidate?.itemsById["item_night"]?.time;
    expect(time?.precision === "range" ? time.end_day_offset : undefined).toBe(0);
    expect(overnight.issues.some((issue) => issue.code === "OVERNIGHT_REQUIRES_CONFIRMATION")).toBe(
      true
    );
  });

  it("checks candidate links in both directions", async () => {
    const preview = await runImport(
      jsonRequest("reverse-candidate-link.json", {
        schema_version: "1.1.0",
        trip: {
          id: "trip_reverse_link",
          title: "Reverse link",
          start_date: "2026-08-15",
          end_date: "2026-08-15",
          default_currency: "CNY"
        },
        places: [],
        days: [
          {
            id: "day_reverse_link",
            date: "2026-08-15",
            items: [
              {
                id: "item_reverse_link",
                type: "other",
                title: "Linked item",
                time: { precision: "unscheduled" },
                origin_candidate_id: "candidate_reverse_link"
              }
            ]
          }
        ],
        candidate_items: [
          {
            id: "candidate_reverse_link",
            title: "Candidate",
            priority: "want",
            state: "available"
          }
        ]
      })
    );

    expect(preview.status).toBe("recovered");
    expect(preview.issues.some((issue) => issue.code === "CANDIDATE_LINK_MISMATCH")).toBe(true);
    expect(preview.normalizedCandidate?.candidatesById["candidate_reverse_link"]?.state).toBe(
      "available"
    );
  });

  it("derives the summary from the candidate, issues, and repairs", async () => {
    const preview = await runImport(readFixture("recoverable/missing-coordinate.json"));
    expect(preview.summary).toMatchObject({
      dayCount: 1,
      placeCount: 1,
      itemCount: 0,
      candidateCount: 0,
      pendingPlaceConfirmationCount: 1,
      repairCount: preview.repairs.length
    });
    expect(preview.summary.warningCount).toBe(
      preview.issues.filter((issue) => issue.status === "open" && issue.severity === "warning")
        .length
    );
  });
});

describe("isolation and repair prompt safety", () => {
  it("does not mutate input bytes or any current Workspace stand-in", async () => {
    const request = readFixture("recoverable/incomplete-transport.json");
    const bytesBefore = request.bytes.slice();
    const currentWorkspace = Object.freeze({ id: "workspace_current", revision: 7 });

    await runImport(request);

    expect(request.bytes).toEqual(bytesBefore);
    expect(currentWorkspace).toEqual({ id: "workspace_current", revision: 7 });
  });

  it("never puts the local source path into the repair prompt", async () => {
    const request = readFixture("confirm-required/invalid-reference.json");
    request.fileName = "C:\\Users\\private\\secret-trip.json";
    const preview = await runImport(request);

    expect(preview.repairPrompt?.content).not.toContain(request.fileName);
    expect(preview.repairPrompt?.content).toContain('"code": "INVALID_REFERENCE"');
    expect(preview.repairPrompt?.content).toContain("完整 JSON");
    expect(preview.repairPrompt?.content).not.toContain("```");
  });

  it("accepts bounded YAML aliases as data and preserves their values", async () => {
    const yaml = `schema_version: 1.1.0
trip:
  id: trip_yaml_alias
  title: YAML alias
  start_date: 2026-08-15
  end_date: 2026-08-15
  default_currency: CNY
  budget_target:
    amount: 0
    currency: CNY
places: []
days:
  - id: day_yaml_alias
    date: 2026-08-15
    items: []
travelers: []
candidate_items: []
alternative_groups: []
trip_expenses: []
extensions:
  customBase: &base
    preserved: true
  customCopy: *base
`;
    const preview = await runImport({
      fileName: "bounded-alias.yaml",
      bytes: new TextEncoder().encode(yaml)
    });

    expect(preview.status).toBe("conformant");
    expect(preview.normalizedCandidate?.rootExtensions).toMatchObject({
      customBase: { preserved: true },
      customCopy: { preserved: true }
    });
  });
});

function readFixture(fixturePath: (typeof FIXTURE_PATHS)[number]): ImportRequest {
  const absolutePath = resolve(FIXTURE_ROOT, fixturePath);
  return {
    fileName: fixturePath,
    bytes: new Uint8Array(readFileSync(absolutePath))
  };
}

function jsonRequest(fileName: string, value: unknown): ImportRequest {
  return { fileName, bytes: new TextEncoder().encode(JSON.stringify(value)) };
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected an object.");
  }
  return value as Record<string, unknown>;
}

function asArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error("Expected an array.");
  }
  return value;
}
