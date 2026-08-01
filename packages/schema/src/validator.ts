import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import type { AnySchema, ValidateFunction } from "ajv";
import type { TripSpecDocument } from "./dto.js";
import { tripSpecSchema, tripSpecV1_0Schema } from "./schema.js";

export function createTripSpecValidator(): ValidateFunction<TripSpecDocument>;
export function createTripSpecValidator(schemaVersion: "1.0.0"): ValidateFunction<unknown>;
export function createTripSpecValidator(
  schemaVersion: "1.0.0" | "1.1.0"
): ValidateFunction<unknown>;
export function createTripSpecValidator(
  schemaVersion: "1.0.0" | "1.1.0" = "1.1.0"
): ValidateFunction<unknown> {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv, ["date", "date-time", "uri"]);

  if (schemaVersion === "1.1.0") {
    return ajv.compile<TripSpecDocument>(tripSpecSchema as AnySchema);
  }

  return ajv.compile(tripSpecV1_0Schema as AnySchema);
}
