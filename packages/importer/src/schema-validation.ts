import { createTripIssue } from "@slothtrip/core";
import {
  createTripSpecValidator,
  escapeJsonPointerSegment,
  type TripSpecDocument
} from "@slothtrip/schema";
import type { TripIssue } from "./types.js";

interface SchemaErrorLike {
  instancePath: string;
  keyword: string;
  params: Record<string, unknown>;
}

export interface SchemaValidationResult {
  valid: boolean;
  document?: TripSpecDocument;
  issues: TripIssue[];
}

export function validateSchema(
  value: unknown,
  schemaVersion: "1.0.0" | "1.1.0" = "1.1.0"
): SchemaValidationResult {
  if (schemaVersion === "1.0.0") {
    const legacyValidator = createTripSpecValidator("1.0.0");
    return legacyValidator(value)
      ? { valid: true, issues: [] }
      : {
          valid: false,
          issues: ((legacyValidator.errors ?? []) as readonly SchemaErrorLike[]).map(mapSchemaError)
        };
  }

  const validator = createTripSpecValidator();
  if (validator(value)) {
    return { valid: true, document: value, issues: [] };
  }

  const errors = (validator.errors ?? []) as readonly SchemaErrorLike[];
  return { valid: false, issues: errors.map(mapSchemaError) };
}

function mapSchemaError(error: SchemaErrorLike): TripIssue {
  const missingProperty =
    error.keyword === "required" && typeof error.params["missingProperty"] === "string"
      ? error.params["missingProperty"]
      : undefined;
  const documentPath = `${error.instancePath}${
    missingProperty === undefined ? "" : `/${escapeJsonPointerSegment(missingProperty)}`
  }`;

  return createTripIssue({
    code: `SCHEMA_${error.keyword.toUpperCase()}`,
    severity: "error",
    stage: "schema",
    messageKey: `import.schema.${error.keyword}`,
    documentPath: documentPath || "/",
    params: schemaParams(error.params)
  });
}

function schemaParams(params: Record<string, unknown>): Record<string, string | number> {
  const safe: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string" || typeof value === "number") {
      safe[key] = value;
    }
  }
  return safe;
}
