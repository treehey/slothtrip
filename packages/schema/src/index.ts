export { TRIPSPEC_SCHEMA_ID, TRIPSPEC_SCHEMA_VERSION } from "./constants.js";
export { migrateV1_0_to_1_1, type MigrationResult, type MigrationWarning } from "./migration.js";
export type {
  AlternativeGroup,
  AlternativeOption,
  Booking,
  CandidateItem,
  CandidateItemType,
  Day,
  Expense,
  Extensions,
  Generator,
  Geo,
  ItineraryItem,
  ItineraryItemType,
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
  TripDestination,
  TripSpecDocument
} from "./dto.js";
export { tripSpecSchema } from "./schema.js";
export { escapeJsonPointerSegment } from "./json-pointer.js";
export { isJsonCompatible } from "./json-value.js";
export {
  isTripSpecStableId,
  isTripSpecBooking,
  isTripSpecExpense,
  TRIPSPEC_CANDIDATE_TYPES,
  TRIPSPEC_GEO_CRS_VALUES,
  TRIPSPEC_GEO_SOURCE_VALUES,
  TRIPSPEC_ITEM_TYPES,
  TRIPSPEC_TRANSPORT_MODES,
  isTripSpecMoney,
  isTripSpecSource,
  isTripSpecTimeSpec
} from "./runtime.js";
export { createTripSpecValidator, isTripSpecDateTime, isTripSpecGeo } from "./validator.js";
