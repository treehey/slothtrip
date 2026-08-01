import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import type { AnySchema, ValidateFunction } from "ajv";
import type { TripSpecDocument } from "./dto.js";
import { tripSpecSchema } from "./schema.js";

export function createTripSpecValidator(): ValidateFunction<TripSpecDocument> {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  addFormats(ajv, ["date", "date-time", "uri"]);

  return ajv.compile<TripSpecDocument>(tripSpecSchema as AnySchema);
}
