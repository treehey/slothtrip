import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { TRIPSPEC_SCHEMA_VERSION } from "./constants.js";
import type { JsonObject, JsonValue } from "./dto.js";
import { migrateV1_0_to_1_1 } from "./migration.js";
import {
  isTripSpecStableId,
  TRIPSPEC_CANDIDATE_TYPES,
  TRIPSPEC_GEO_CRS_VALUES,
  TRIPSPEC_GEO_SOURCE_VALUES,
  TRIPSPEC_ITEM_TYPES,
  TRIPSPEC_TRANSPORT_MODES
} from "./runtime.js";
import { createTripSpecValidator, isTripSpecDateTime, isTripSpecGeo } from "./validator.js";
import {
  isTripSpecBooking,
  isTripSpecMoney,
  isTripSpecSource,
  isTripSpecTimeSpec
} from "./runtime.js";

const root = process.cwd();
const validator = createTripSpecValidator();

describe("TripSpec Schema 1.1.0", () => {
  it("accepts the official Qingyuan example", () => {
    expect(validator(readJson("examples/qingyuan-3d2n.v1.1.0.sample.json"))).toBe(true);
  });

  it("accepts the minimum 1.1.0 fixture", () => {
    expect(validator(readJson("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json"))).toBe(
      true
    );
  });

  it("rejects a document without the required trip", () => {
    expect(validator(readJson("packages/test-fixtures/fixtures/fatal/missing-trip.json"))).toBe(
      false
    );
  });

  it("rejects an unsupported Schema version fixture", () => {
    expect(
      validator(readJson("packages/test-fixtures/fixtures/fatal/unsupported-version.json"))
    ).toBe(false);
  });

  it("rejects an unsupported coordinate reference system", () => {
    const document = readJson("examples/qingyuan-3d2n.v1.1.0.sample.json");
    const firstPlace = objectArray(asObject(document)["places"])[0];
    const geo = firstPlace === undefined ? undefined : asObject(firstPlace["geo"]);
    if (geo === undefined) {
      throw new Error("The official example must include a geocoded place.");
    }
    geo["crs"] = "NOT_A_CRS";

    expect(validator(document)).toBe(false);
  });

  it("rejects an end_day_offset outside the contract", () => {
    const document = readJson("examples/qingyuan-3d2n.v1.1.0.sample.json");
    const firstDay = objectArray(asObject(document)["days"])[0];
    const items = firstDay === undefined ? [] : objectArray(firstDay["items"]);
    const rangeItem = items.find((item) => {
      const time = asObject(item["time"]);
      return time?.["precision"] === "range";
    });
    const time = rangeItem === undefined ? undefined : asObject(rangeItem["time"]);
    if (time === undefined) {
      throw new Error("The official example must include a ranged item.");
    }
    time["end_day_offset"] = 8;

    expect(validator(document)).toBe(false);
  });

  it("allows and preserves namespace extensions", () => {
    const document = readJson("packages/test-fixtures/fixtures/round-trip/extensions.json");
    const before = JSON.stringify(document);

    expect(validator(document)).toBe(true);
    expect(JSON.stringify(document)).toBe(before);
  });

  it("exports runtime values and guards from the authoritative Schema", () => {
    expect(TRIPSPEC_TRANSPORT_MODES).toEqual(tripSpecEnum("transport", "mode"));
    expect(TRIPSPEC_GEO_CRS_VALUES).toEqual(tripSpecEnum("geo", "crs"));
    expect(TRIPSPEC_GEO_SOURCE_VALUES).toEqual(tripSpecEnum("geo", "source"));
    expect(TRIPSPEC_ITEM_TYPES).toEqual(tripSpecEnum("item", "type"));
    expect(TRIPSPEC_CANDIDATE_TYPES).toEqual(tripSpecEnum("candidate", "type"));
    expect(isTripSpecStableId("item_valid:1")).toBe(true);
    expect(isTripSpecStableId("?")).toBe(false);
  });

  it("uses the same date-time semantics for field guards and document validation", () => {
    expect(isTripSpecDateTime("2026-08-03T12:00:00Z")).toBe(true);
    expect(isTripSpecDateTime("2026-08-03t12:00:00z")).toBe(true);
    expect(isTripSpecDateTime("2026-08-03 12:00:00Z")).toBe(true);
    expect(isTripSpecDateTime("2026-02-30T00:00:00Z")).toBe(false);
    expect(isTripSpecDateTime("bad")).toBe(false);
  });

  it("validates complete Geo runtime shapes with the authoritative subschema", () => {
    expect(isTripSpecGeo({ latitude: 23, longitude: 113, crs: "WGS84" })).toBe(true);
    expect(isTripSpecGeo(null)).toBe(false);
    expect(isTripSpecGeo({ latitude: 23, longitude: 113, extra: true })).toBe(false);
  });

  it("uses root-schema references for M4 edit guards", () => {
    expect(isTripSpecTimeSpec({ precision: "exact", start: "09:00" })).toBe(true);
    expect(isTripSpecTimeSpec({ precision: "exact", start: "9:00" })).toBe(false);
    expect(isTripSpecMoney({ amount: 1, currency: "CNY" })).toBe(true);
    expect(isTripSpecMoney({ amount: -1, currency: "CNY" })).toBe(false);
    expect(isTripSpecBooking({ url: "https://book.example/test" })).toBe(true);
    expect(isTripSpecBooking({ url: "not a url" })).toBe(false);
    expect(isTripSpecSource({ id: "source_1", platform: "website", url: "https://example.test" })).toBe(
      true
    );
    expect(isTripSpecSource({ id: "source_1", platform: "website", url: "not a url" })).toBe(
      false
    );
  });

  it("migrates a 1.0.0 fixture without inventing candidate links", () => {
    const result = migrateV1_0_to_1_1(
      readJson("packages/test-fixtures/fixtures/migrations/minimal-1.0.0.json")
    );

    expect(result.document["schema_version"]).toBe(TRIPSPEC_SCHEMA_VERSION);
    expect(result.document["candidate_items"]).toEqual([
      expect.objectContaining({ state: "available" })
    ]);
    const migratedPlace = objectArray(result.document["places"])[0];
    const migratedGeo = migratedPlace === undefined ? undefined : asObject(migratedPlace["geo"]);
    expect(migratedGeo).toMatchObject({ crs: "UNKNOWN", locked: false, source: "unknown" });
    expect(validator(result.document)).toBe(true);
  });
});

function tripSpecEnum(definition: string, property: string): string[] {
  const schema = readJson("schema/tripspec.schema.v1.1.0.json");
  const definitions = asObject(schema["$defs"]);
  const target = definitions === undefined ? undefined : asObject(definitions[definition]);
  const properties = target === undefined ? undefined : asObject(target["properties"]);
  const field = properties === undefined ? undefined : asObject(properties[property]);
  const values = field?.["enum"];
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === "string")
    : [];
}

function readJson(relativePath: string): JsonObject {
  const value: unknown = JSON.parse(readFileSync(resolve(root, relativePath), "utf8"));
  return asObject(value);
}

function asObject(value: JsonValue | unknown): JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected a JSON object.");
  }
  return value as JsonObject;
}

function objectArray(value: JsonValue | undefined): JsonObject[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is JsonObject => {
    return typeof entry === "object" && entry !== null && !Array.isArray(entry);
  });
}
