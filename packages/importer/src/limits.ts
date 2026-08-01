import { createTripIssue } from "@slothtrip/core";
import { escapeJsonPointerSegment } from "@slothtrip/schema";
import type { TripIssue } from "./types.js";

export const IMPORT_LIMITS = {
  fileBytes: 10 * 1024 * 1024,
  yamlAliases: 50,
  nestingDepth: 64,
  days: 100,
  places: 1_000,
  itineraryItems: 5_000,
  candidateItems: 2_000,
  sources: 10_000,
  stringCharacters: 100_000
} as const;

export function checkByteLimit(byteLength: number): TripIssue[] {
  return byteLength <= IMPORT_LIMITS.fileBytes
    ? []
    : [
        limitIssue("FILE_SIZE_LIMIT_EXCEEDED", "import.limit.fileSize", "/", {
          actual: byteLength,
          limit: IMPORT_LIMITS.fileBytes
        })
      ];
}

export function checkDocumentLimits(value: unknown): TripIssue[] {
  const issues: TripIssue[] = [];
  const active = new WeakSet<object>();
  let sourceCount = 0;
  let itemCount = 0;

  visit(value, "", 1);

  if (isRecord(value)) {
    checkArrayLength(value, "days", IMPORT_LIMITS.days, issues, "DAYS_LIMIT_EXCEEDED");
    checkArrayLength(value, "places", IMPORT_LIMITS.places, issues, "PLACES_LIMIT_EXCEEDED");
    checkArrayLength(
      value,
      "candidate_items",
      IMPORT_LIMITS.candidateItems,
      issues,
      "CANDIDATE_ITEMS_LIMIT_EXCEEDED"
    );
  }

  if (itemCount > IMPORT_LIMITS.itineraryItems) {
    issues.push(
      limitIssue("ITINERARY_ITEMS_LIMIT_EXCEEDED", "import.limit.itineraryItems", "/days", {
        actual: itemCount,
        limit: IMPORT_LIMITS.itineraryItems
      })
    );
  }
  if (sourceCount > IMPORT_LIMITS.sources) {
    issues.push(
      limitIssue("SOURCES_LIMIT_EXCEEDED", "import.limit.sources", "/", {
        actual: sourceCount,
        limit: IMPORT_LIMITS.sources
      })
    );
  }

  return deduplicateIssues(issues);

  function visit(current: unknown, path: string, depth: number): void {
    if (typeof current === "string") {
      if (current.length > IMPORT_LIMITS.stringCharacters) {
        issues.push(
          limitIssue("STRING_LIMIT_EXCEEDED", "import.limit.string", path || "/", {
            actual: current.length,
            limit: IMPORT_LIMITS.stringCharacters
          })
        );
      }
      return;
    }
    if (typeof current !== "object" || current === null) {
      return;
    }
    if (depth > IMPORT_LIMITS.nestingDepth) {
      issues.push(
        limitIssue("NESTING_DEPTH_LIMIT_EXCEEDED", "import.limit.nestingDepth", path || "/", {
          actual: depth,
          limit: IMPORT_LIMITS.nestingDepth
        })
      );
      return;
    }
    if (active.has(current)) {
      return;
    }
    active.add(current);

    if (Array.isArray(current)) {
      current.forEach((entry, index) => visit(entry, `${path}/${index}`, depth + 1));
      active.delete(current);
      return;
    }

    for (const [key, entry] of Object.entries(current)) {
      if (key === "sources" && Array.isArray(entry)) {
        sourceCount += entry.length;
      }
      if (key === "items" && Array.isArray(entry) && /^\/days\/\d+$/u.test(path)) {
        itemCount += entry.length;
      }
      visit(entry, `${path}/${escapeJsonPointerSegment(key)}`, depth + 1);
    }
    active.delete(current);
  }
}

function checkArrayLength(
  value: Record<string, unknown>,
  key: string,
  limit: number,
  issues: TripIssue[],
  code: string
): void {
  const entries = value[key];
  if (Array.isArray(entries) && entries.length > limit) {
    issues.push(
      limitIssue(code, `import.limit.${key}`, `/${key}`, { actual: entries.length, limit })
    );
  }
}

function limitIssue(
  code: string,
  messageKey: string,
  documentPath: string,
  params: Record<string, number>
): TripIssue {
  return createTripIssue({
    code,
    severity: "fatal",
    stage: "parse",
    messageKey,
    documentPath,
    params
  });
}

function deduplicateIssues(issues: TripIssue[]): TripIssue[] {
  return [...new Map(issues.map((issue) => [issue.fingerprint, issue])).values()];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
