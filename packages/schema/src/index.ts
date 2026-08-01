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
  Generator,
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
  TransportMode,
  Traveler,
  Trip,
  TripSpecDocument
} from "./dto.js";
export { tripSpecSchema } from "./schema.js";
export { escapeJsonPointerSegment } from "./json-pointer.js";
export { isJsonCompatible } from "./json-value.js";
export { createTripSpecValidator } from "./validator.js";
