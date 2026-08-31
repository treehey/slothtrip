import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import type { AnySchema, ValidateFunction } from "ajv";
import type { TripSpecDocument } from "./dto.js";
import type { Geo } from "./dto.js";
import { tripSpecSchema, tripSpecV1_0Schema } from "./schema.js";

export function createTripSpecValidator(): ValidateFunction<TripSpecDocument>;
export function createTripSpecValidator(schemaVersion: "1.0.0"): ValidateFunction<unknown>;
export function createTripSpecValidator(
  schemaVersion: "1.0.0" | "1.1.0"
): ValidateFunction<unknown>;
export function createTripSpecValidator(
  schemaVersion: "1.0.0" | "1.1.0" = "1.1.0"
): ValidateFunction<unknown> {
  const ajv = createConfiguredAjv();

  if (schemaVersion === "1.1.0") {
    return ajv.compile<TripSpecDocument>(tripSpecSchema as AnySchema);
  }

  return ajv.compile(tripSpecV1_0Schema as AnySchema);
}

let dateTimeValidator: ValidateFunction<string> | undefined;
let geoValidator: ValidateFunction<Geo> | undefined;

/** Uses the exact Ajv/ajv-formats configuration that validates TripSpec documents. */
export function isTripSpecDateTime(value: unknown): value is string {
  dateTimeValidator ??= createConfiguredAjv().compile<string>({
    type: "string",
    format: "date-time"
  });
  return dateTimeValidator(value);
}

/** Validates the complete Geo object, including additionalProperties. */
export function isTripSpecGeo(value: unknown): value is Geo {
  geoValidator ??= createConfiguredAjv().compile<Geo>(tripSpecSchema.$defs.geo as AnySchema);
  return geoValidator(value);
}

/** Compiles a subschema with the exact AJV and format configuration used by TripSpec. */
export function createTripSpecValueValidator<T>(
  definition: keyof typeof tripSpecSchema.$defs
): ValidateFunction<T> {
  const ajv = createConfiguredAjv();
  ajv.addSchema(tripSpecSchema as AnySchema);
  const validator = ajv.getSchema<T>(`${tripSpecSchema.$id}#/$defs/${definition}`);
  if (validator === undefined) throw new Error(`TripSpec definition not found: ${definition}`);
  return validator;
}

function createConfiguredAjv(): Ajv2020 {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv, ["date", "date-time", "uri"]);
  return ajv;
}
