import type { JsonObject, JsonValue } from "./dto.js";
import { TRIPSPEC_SCHEMA_VERSION } from "./constants.js";

export interface MigrationWarning {
  code: string;
  path: string;
  message: string;
}

export interface MigrationResult {
  document: JsonObject;
  fromVersion: "1.0.0";
  toVersion: typeof TRIPSPEC_SCHEMA_VERSION;
  warnings: MigrationWarning[];
}

export function migrateV1_0_to_1_1(input: unknown): MigrationResult {
  const document = cloneJsonObject(input);

  if (document["schema_version"] !== "1.0.0") {
    throw new Error("Expected a TripSpec 1.0.0 document.");
  }

  const warnings: MigrationWarning[] = [];
  document["schema_version"] = TRIPSPEC_SCHEMA_VERSION;

  for (const place of objectArray(document["places"])) {
    migratePlace(place, warnings);
  }

  for (const day of objectArray(document["days"])) {
    for (const item of objectArray(day["items"])) {
      migrateTime(item["time"]);
      migrateTransport(item["transport_from_previous"]);
    }
  }

  for (const candidate of objectArray(document["candidate_items"])) {
    if (candidate["state"] === undefined) {
      candidate["state"] = "available";
    }
  }

  return {
    document,
    fromVersion: "1.0.0",
    toVersion: TRIPSPEC_SCHEMA_VERSION,
    warnings
  };
}

function migratePlace(place: JsonObject, warnings: MigrationWarning[]): void {
  const geo = asObject(place["geo"]);
  if (geo !== undefined) {
    if (geo["crs"] === undefined) {
      geo["crs"] = "UNKNOWN";
      warnings.push({
        code: "MIGRATED_UNKNOWN_CRS",
        path: "places[].geo.crs",
        message: "The original coordinate reference system is unknown."
      });
    }
    if (geo["source"] === undefined) {
      geo["source"] = "unknown";
    }
    if (geo["locked"] === undefined) {
      geo["locked"] = false;
    }
  }

  if (place["match_source"] === undefined) {
    place["match_source"] = matchSourceFor(place["match_status"]);
  }
}

function migrateTime(value: JsonValue | undefined): void {
  const time = asObject(value);
  if (time !== undefined && time["end_day_offset"] === undefined) {
    time["end_day_offset"] = 0;
  }
}

function migrateTransport(value: JsonValue | undefined): void {
  const transport = asObject(value);
  if (transport !== undefined && transport["locked"] === undefined) {
    transport["locked"] = false;
  }
}

function matchSourceFor(status: JsonValue | undefined): string {
  if (status === "confirmed") {
    return "manual";
  }
  if (status === "auto_matched") {
    return "provider";
  }
  if (status === "needs_confirmation" || status === "unmatched") {
    return "ai";
  }
  return "unknown";
}

function cloneJsonObject(input: unknown): JsonObject {
  if (!isJsonObject(input)) {
    throw new Error("A TripSpec document must be a JSON object.");
  }
  const serialized = JSON.stringify(input);
  const parsed: unknown = JSON.parse(serialized);
  if (!isJsonObject(parsed)) {
    throw new Error("Unable to clone the TripSpec document.");
  }
  return parsed;
}

function objectArray(value: JsonValue | undefined): JsonObject[] {
  return Array.isArray(value) ? value.filter(isJsonObject) : [];
}

function asObject(value: JsonValue | undefined): JsonObject | undefined {
  return isJsonObject(value) ? value : undefined;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
