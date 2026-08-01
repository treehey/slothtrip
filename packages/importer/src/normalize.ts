import { createTripIssue, stableFingerprint } from "@slothtrip/core";
import { escapeJsonPointerSegment, migrateV1_0_to_1_1, type JsonObject } from "@slothtrip/schema";
import { cloneJsonObject, recordArray } from "./document.js";
import type { RepairAction, TripIssue } from "./types.js";

export interface NormalizationResult {
  document: JsonObject;
  issues: TripIssue[];
  repairs: RepairAction[];
}

export function migrateAndNormalize(input: unknown, schemaVersion: string): NormalizationResult {
  const original = cloneJsonObject(input);
  const migrated = schemaVersion === "1.0.0" ? migrateV1_0_to_1_1(original).document : original;
  const repairs = schemaVersion === "1.0.0" ? collectMigrationRepairs(original, migrated) : [];
  const issues: TripIssue[] = [];

  for (const key of [
    "travelers",
    "candidate_items",
    "alternative_groups",
    "trip_expenses"
  ] as const) {
    if (migrated[key] === undefined) {
      const repair = createRepair("DEFAULT_EMPTY_ARRAY", `/${key}`, undefined, [], false);
      migrated[key] = [];
      repairs.push(repair);
    }
  }

  for (const [dayIndex, day] of recordArray(migrated["days"]).entries()) {
    for (const [itemIndex, item] of recordArray(day["items"]).entries()) {
      const itemPath = `/days/${dayIndex}/items/${itemIndex}`;
      if (item["time"] === undefined) {
        const repair = createRepair(
          "DEFAULT_UNSCHEDULED_TIME",
          `${itemPath}/time`,
          undefined,
          { precision: "unscheduled" },
          false
        );
        item["time"] = { precision: "unscheduled" };
        repairs.push(repair);
        issues.push(
          createTripIssue({
            code: "ITEM_TIME_DEFAULTED",
            severity: "warning",
            stage: "normalize",
            messageKey: "import.normalize.itemTimeDefaulted",
            documentPath: `${itemPath}/time`,
            dayId: stringOrUndefined(day["id"]),
            itemId: stringOrUndefined(item["id"]),
            repairId: repair.id
          })
        );
      }

      const transport = recordOrUndefined(item["transport_from_previous"]);
      if (transport?.["mode"] === "other") {
        const repair = createRepair(
          "MAP_TRANSPORT_OTHER_TO_CUSTOM",
          `${itemPath}/transport_from_previous/mode`,
          "other",
          "custom",
          false
        );
        transport["mode"] = "custom";
        repairs.push(repair);
        issues.push(
          createTripIssue({
            code: "TRANSPORT_MODE_MAPPED",
            severity: "info",
            stage: "normalize",
            messageKey: "import.normalize.transportModeMapped",
            documentPath: `${itemPath}/transport_from_previous/mode`,
            dayId: stringOrUndefined(day["id"]),
            itemId: stringOrUndefined(item["id"]),
            repairId: repair.id
          })
        );
      }
    }
  }

  if (schemaVersion === "1.0.0") {
    const repair = repairs[0];
    issues.unshift(
      createTripIssue({
        code: "SCHEMA_VERSION_MIGRATED",
        severity: "info",
        stage: "normalize",
        messageKey: "import.normalize.schemaVersionMigrated",
        documentPath: "/schema_version",
        params: { from: "1.0.0", to: "1.1.0" },
        ...(repair === undefined ? {} : { repairId: repair.id })
      })
    );
  }

  return { document: migrated, issues, repairs };
}

function collectMigrationRepairs(before: JsonObject, after: JsonObject): RepairAction[] {
  const repairs: RepairAction[] = [];
  collect(before, after, "");
  return repairs;

  function collect(previous: unknown, next: unknown, path: string): void {
    if (Object.is(previous, next)) {
      return;
    }
    if (Array.isArray(previous) && Array.isArray(next)) {
      const length = Math.max(previous.length, next.length);
      for (let index = 0; index < length; index += 1) {
        collect(previous[index], next[index], `${path}/${index}`);
      }
      return;
    }
    if (isPlainRecord(previous) && isPlainRecord(next)) {
      const keys = new Set([...Object.keys(previous), ...Object.keys(next)]);
      for (const key of keys) {
        collect(previous[key], next[key], `${path}/${escapeJsonPointerSegment(key)}`);
      }
      return;
    }
    repairs.push(createRepair("MIGRATION_DEFAULT_APPLIED", path || "/", previous, next, false));
  }
}

function createRepair(
  code: string,
  documentPath: string,
  before: unknown,
  after: unknown,
  requiresConfirmation: boolean
): RepairAction {
  const id = `repair_${stableFingerprint([code, documentPath]).slice(3)}`;
  return {
    id,
    code,
    documentPath,
    descriptionKey: `import.repair.${code.toLowerCase()}`,
    ...(before === undefined ? {} : { before }),
    ...(after === undefined ? {} : { after }),
    requiresConfirmation
  };
}

function recordOrUndefined(value: unknown): Record<string, unknown> | undefined {
  return isPlainRecord(value) ? value : undefined;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
