export { TRIPSPEC_SCHEMA_ID, TRIPSPEC_SCHEMA_VERSION } from "./constants.js";
export { migrateV1_0_to_1_1, type MigrationResult, type MigrationWarning } from "./migration.js";
export type {
  AlternativeGroup,
  AlternativeOption,
  Booking,
  CandidateItem,
  Day,
  Expense,
  Extensions,
  Geo,
  ItineraryItem,
  JsonArray,
  JsonObject,
  JsonPrimitive,
  JsonValue,
  Money,
  Place,
  Source,
  TimeSpec,
  Transport,
  Trip,
  TripSpecDocument
} from "./dto.js";
export { tripSpecSchema } from "./schema.js";
export { createTripSpecValidator } from "./validator.js";
