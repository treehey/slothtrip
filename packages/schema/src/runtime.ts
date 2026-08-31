import type {
  Booking,
  CandidateItemType,
  Expense,
  Geo,
  ItineraryItemType,
  Money,
  Source,
  TimeSpec,
  TransportMode
} from "./dto.js";
import type { ValidateFunction } from "ajv";
import { createTripSpecValueValidator } from "./validator.js";
import { tripSpecSchema } from "./schema.js";

type GeoCrs = NonNullable<Geo["crs"]>;
type GeoSource = NonNullable<Geo["source"]>;

export const TRIPSPEC_TRANSPORT_MODES = schemaValues<TransportMode>(
  tripSpecSchema.$defs.transport.properties.mode.enum
);
export const TRIPSPEC_GEO_CRS_VALUES = schemaValues<GeoCrs>(
  tripSpecSchema.$defs.geo.properties.crs.enum
);
export const TRIPSPEC_GEO_SOURCE_VALUES = schemaValues<GeoSource>(
  tripSpecSchema.$defs.geo.properties.source.enum
);
export const TRIPSPEC_ITEM_TYPES = schemaValues<ItineraryItemType>(
  tripSpecSchema.$defs.item.properties.type.enum
);
export const TRIPSPEC_CANDIDATE_TYPES = schemaValues<CandidateItemType>(
  tripSpecSchema.$defs.candidate.properties.type.enum
);

const stableIdPattern = new RegExp(tripSpecSchema.$defs.id.pattern);
let timeSpecValidator: ValidateFunction<TimeSpec> | undefined;
let bookingValidator: ValidateFunction<Booking> | undefined;
let expenseValidator: ValidateFunction<Expense> | undefined;
let moneyValidator: ValidateFunction<Money> | undefined;
let sourceValidator: ValidateFunction<Source> | undefined;

export function isTripSpecStableId(value: unknown): value is string {
  return typeof value === "string" && stableIdPattern.test(value);
}

/** Runtime validators keep UI-originated edits on the same schema contract as imports. */
export function isTripSpecTimeSpec(value: unknown): value is TimeSpec {
  timeSpecValidator ??= createRuntimeValidator<TimeSpec>("timeSpec");
  return timeSpecValidator(value);
}

export function isTripSpecBooking(value: unknown): value is Booking {
  bookingValidator ??= createRuntimeValidator<Booking>("booking");
  return bookingValidator(value);
}

export function isTripSpecExpense(value: unknown): value is Expense {
  expenseValidator ??= createRuntimeValidator<Expense>("expense");
  return expenseValidator(value);
}

export function isTripSpecMoney(value: unknown): value is Money {
  moneyValidator ??= createRuntimeValidator<Money>("money");
  return moneyValidator(value);
}

export function isTripSpecSource(value: unknown): value is Source {
  sourceValidator ??= createRuntimeValidator<Source>("source");
  return sourceValidator(value);
}

function createRuntimeValidator<T>(
  definition: keyof typeof tripSpecSchema.$defs
): ValidateFunction<T> {
  // Reuse the production AJV factory so formats and strictness cannot drift from import/export.
  return createTripSpecValueValidator<T>(definition);
}

function schemaValues<T extends string>(values: readonly string[]): readonly T[] {
  return Object.freeze([...values]) as readonly T[];
}
