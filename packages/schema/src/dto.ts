export type JsonPrimitive = boolean | null | number | string;
export type JsonValue = JsonArray | JsonObject | JsonPrimitive;
export interface JsonObject {
  [key: string]: JsonValue;
}
export type JsonArray = JsonValue[];

export type Extensions = Record<string, JsonValue>;

export interface Generator {
  name?: string;
  version?: string;
  model?: string;
  note?: string;
}

export interface Money {
  amount: number;
  currency: string;
  per?: "person" | "total" | "room" | "item";
  certainty?: "estimated" | "confirmed" | "paid";
  note?: string;
}

export interface Source {
  id: string;
  platform: "xiaohongshu" | "douyin" | "bilibili" | "website" | "map" | "friend" | "ai" | "other";
  title?: string;
  url?: string;
  author?: string;
  summary?: string;
  note?: string;
}

export interface Booking {
  required?: boolean;
  status?: "not_required" | "unhandled" | "to_book" | "booked" | "cancelled";
  opens_at?: string;
  deadline?: string;
  url?: string;
  owner_traveler_id?: string;
  reference_code?: string;
  note?: string;
}

export interface Geo {
  latitude: number;
  longitude: number;
  crs?: "WGS84" | "GCJ02" | "BD09" | "UNKNOWN";
  source?: "ai" | "provider" | "manual" | "imported" | "unknown";
  locked?: boolean;
}

export interface Place {
  id: string;
  name: string;
  aliases?: string[];
  category?:
    | "attraction"
    | "restaurant"
    | "hotel"
    | "station"
    | "airport"
    | "shopping"
    | "activity"
    | "meeting_point"
    | "other";
  address?: string;
  city?: string;
  country_code?: string;
  geo?: Geo;
  provider_refs?: Record<string, string>;
  match_status?: "confirmed" | "auto_matched" | "needs_confirmation" | "unmatched";
  match_confidence?: number;
  match_source?: "manual" | "provider" | "ai" | "imported" | "unknown";
  match_provider_id?: string;
  indoor_outdoor?: "indoor" | "outdoor" | "mixed" | "unknown";
  opening_hours_note?: string;
  sources?: Source[];
  notes?: string;
  extensions?: Extensions;
}

export type TimeSpec =
  | { precision: "unscheduled"; note?: string }
  | {
      precision: "period";
      period: "early_morning" | "morning" | "noon" | "afternoon" | "evening" | "night";
      duration_minutes?: number;
      note?: string;
    }
  | {
      precision: "approximate";
      approximate_start: string;
      duration_minutes?: number;
      flexibility_minutes?: number;
      note?: string;
    }
  | {
      precision: "exact";
      start: string;
      duration_minutes?: number;
      flexibility_minutes?: number;
      note?: string;
    }
  | {
      precision: "range";
      start: string;
      end: string;
      end_day_offset?: number;
      duration_minutes?: number;
      flexibility_minutes?: number;
      note?: string;
    };

export interface Expense {
  id: string;
  category:
    | "intercity_transport"
    | "local_transport"
    | "accommodation"
    | "food"
    | "ticket_activity"
    | "shopping"
    | "other";
  money: Money;
  description?: string;
  booking_status?: "none" | "to_pay" | "paid" | "refunded";
  owner_traveler_id?: string;
  extensions?: Extensions;
}

export type ItineraryItemType =
  | "attraction"
  | "meal"
  | "accommodation"
  | "intercity_transport"
  | "local_transport"
  | "rest"
  | "free_time"
  | "note"
  | "other";

export type TransportMode =
  | "walk"
  | "public_transit"
  | "taxi"
  | "car"
  | "bike"
  | "train"
  | "flight"
  | "ferry"
  | "shuttle"
  | "custom";

export interface Transport {
  mode: TransportMode;
  from_place_id?: string;
  to_place_id?: string;
  duration_minutes?: number;
  distance_km?: number;
  source?: "ai" | "map" | "manual";
  status?: "suggested" | "verified" | "manual_override" | "needs_update";
  expense?: Expense;
  note?: string;
  locked?: boolean;
  provider_id?: string;
  calculated_at?: string;
  extensions?: Extensions;
}

export interface ItineraryItem {
  id: string;
  type: ItineraryItemType;
  title: string;
  place_id?: string;
  time: TimeSpec;
  transport_from_previous?: Transport;
  expenses?: Expense[];
  booking?: Booking;
  protection?: "normal" | "prefer_keep" | "confirmed" | "booked" | "paid";
  priority?: "must" | "want" | "normal" | "backup" | "exclude";
  status?: "planned" | "confirmed" | "completed" | "skipped" | "cancelled";
  sources?: Source[];
  ai_summary?: string;
  notes?: string;
  tags?: string[];
  extensions?: Extensions;
  origin_candidate_id?: string;
}

export type CandidateItemType =
  "attraction" | "meal" | "accommodation" | "transport" | "rest" | "other";

export interface Day {
  id: string;
  date: string;
  title?: string;
  start_place_id?: string;
  end_place_id?: string;
  items: ItineraryItem[];
  notes?: string;
  extensions?: Extensions;
}

export interface CandidateItem {
  id: string;
  title: string;
  type?: CandidateItemType;
  place_id?: string;
  priority: "must" | "want" | "normal" | "backup" | "exclude";
  recommended_duration_minutes?: number;
  estimated_expense?: Expense;
  sources?: Source[];
  notes?: string;
  tags?: string[];
  extensions?: Extensions;
  state?: "available" | "scheduled" | "excluded";
  scheduled_item_id?: string;
}

export interface AlternativeOption {
  id: string;
  candidate_item_id: string;
  label?: string;
  impact_summary?: string;
}

export interface AlternativeGroup {
  id: string;
  title: string;
  day_id?: string;
  status?: "open" | "decided" | "archived";
  selected_option_id?: string;
  options: AlternativeOption[];
  decision_note?: string;
  extensions?: Extensions;
}

export interface Traveler {
  id: string;
  display_name: string;
  role?: "planner" | "participant" | "viewer";
  notes?: string;
}

export interface TripDestination {
  country_code?: string;
  country?: string;
  region?: string;
  city?: string;
  display_name?: string;
}

export interface Trip {
  id: string;
  title: string;
  start_date: string;
  end_date: string;
  default_currency: string;
  summary?: string;
  timezone?: string;
  locale?: string;
  destination?: TripDestination;
  traveler_count?: number;
  pace?: "relaxed" | "balanced" | "intensive" | "unspecified";
  budget_target?: Money;
  notes?: string;
  extensions?: Extensions;
}

export interface TripSpecDocument {
  schema_version: "1.1.0";
  document_id?: string;
  revision?: number;
  created_at?: string;
  updated_at?: string;
  generator?: Generator;
  trip: Trip;
  travelers?: Traveler[];
  places: Place[];
  days: Day[];
  candidate_items?: CandidateItem[];
  alternative_groups?: AlternativeGroup[];
  trip_expenses?: Expense[];
  extensions?: Extensions;
}
