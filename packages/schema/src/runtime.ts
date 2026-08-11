import type { CandidateItemType, Geo, ItineraryItemType, TransportMode } from "./dto.js";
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

export function isTripSpecStableId(value: unknown): value is string {
  return typeof value === "string" && stableIdPattern.test(value);
}

function schemaValues<T extends string>(values: readonly string[]): readonly T[] {
  return Object.freeze([...values]) as readonly T[];
}
