import type {
  AlternativeGroup,
  CandidateItem,
  Day,
  Expense,
  Extensions,
  Generator,
  ItineraryItem,
  Place,
  TransportMode,
  Traveler,
  Trip,
  TripSpecDocument
} from "@slothtrip/schema";
import type { TripIssue } from "./issues.js";

export interface WorkspaceMeta {
  schemaVersion: "1.1.0";
  documentId?: string;
  revision?: number;
  createdAt?: string;
  updatedAt?: string;
  generator?: Generator;
}

export type WorkspaceDay = Omit<Day, "items">;
export type WorkspaceItineraryItem = Omit<ItineraryItem, "transport_from_previous"> & {
  dayId: string;
};
export type ValueOrigin = "manual_locked" | "manual" | "provider" | "ai" | "imported_unknown";
export type RouteStatus = "suggested" | "verified" | "manual_override" | "needs_update";

export interface WorkspaceTransportSegment {
  id: string;
  dayId: string;
  destinationItemId: string;
  fromPlaceId?: string;
  toPlaceId?: string;
  mode: TransportMode;
  durationMinutes?: number;
  distanceKm?: number;
  origin: ValueOrigin;
  locked: boolean;
  status: RouteStatus;
  providerId?: string;
  calculatedAt?: string;
  note?: string;
  extensions: Extensions;
}

export interface WorkspaceDocument {
  meta: WorkspaceMeta;
  trip: Trip;
  travelersById: Record<string, Traveler>;
  placesById: Record<string, Place>;
  daysById: Record<string, WorkspaceDay>;
  dayOrder: string[];
  itemsById: Record<string, WorkspaceItineraryItem>;
  itemOrderByDayId: Record<string, string[]>;
  transportSegmentsById: Record<string, WorkspaceTransportSegment>;
  candidatesById: Record<string, CandidateItem>;
  alternativeGroupsById: Record<string, AlternativeGroup>;
  expensesById: Record<string, Expense>;
  rootExtensions: Extensions;
}

export interface CandidatePreparationResult {
  candidate?: WorkspaceDocument;
  issues: TripIssue[];
}

export function mapToWorkspaceDocument(document: TripSpecDocument): WorkspaceDocument {
  const itemsById: Record<string, WorkspaceItineraryItem> = {};
  const itemOrderByDayId: Record<string, string[]> = {};
  const transportSegmentsById: Record<string, WorkspaceTransportSegment> = {};
  const expensesById: Record<string, Expense> = {};

  for (const day of document.days) {
    itemOrderByDayId[day.id] = day.items.map((item) => item.id);
    for (const [itemIndex, item] of day.items.entries()) {
      const { transport_from_previous: transport, ...itemFields } = item;
      itemsById[item.id] = { ...itemFields, dayId: day.id };
      if (transport !== undefined) {
        const segmentId = `segment_before:${item.id}`;
        const previousItem = itemIndex === 0 ? undefined : day.items[itemIndex - 1];
        transportSegmentsById[segmentId] = {
          id: segmentId,
          dayId: day.id,
          destinationItemId: item.id,
          ...(transport.from_place_id === undefined &&
          previousItem?.place_id === undefined &&
          day.start_place_id === undefined
            ? {}
            : {
                fromPlaceId: transport.from_place_id ?? previousItem?.place_id ?? day.start_place_id
              }),
          ...(transport.to_place_id === undefined && item.place_id === undefined
            ? {}
            : { toPlaceId: transport.to_place_id ?? item.place_id }),
          mode: transport.mode,
          ...(transport.duration_minutes === undefined
            ? {}
            : { durationMinutes: transport.duration_minutes }),
          ...(transport.distance_km === undefined ? {} : { distanceKm: transport.distance_km }),
          origin: toValueOrigin(transport.source, transport.locked),
          locked: transport.locked ?? false,
          status: transport.status ?? "needs_update",
          ...(transport.provider_id === undefined ? {} : { providerId: transport.provider_id }),
          ...(transport.calculated_at === undefined
            ? {}
            : { calculatedAt: transport.calculated_at }),
          ...(transport.note === undefined ? {} : { note: transport.note }),
          extensions: transport.extensions ?? {}
        };
        if (transport.expense !== undefined) {
          expensesById[transport.expense.id] = transport.expense;
        }
      }
      item.expenses?.forEach((expense) => {
        expensesById[expense.id] = expense;
      });
    }
  }
  document.candidate_items?.forEach((candidate) => {
    if (candidate.estimated_expense !== undefined) {
      expensesById[candidate.estimated_expense.id] = candidate.estimated_expense;
    }
  });
  document.trip_expenses?.forEach((expense) => {
    expensesById[expense.id] = expense;
  });

  return {
    meta: {
      schemaVersion: document.schema_version,
      ...(document.document_id === undefined ? {} : { documentId: document.document_id }),
      ...(document.revision === undefined ? {} : { revision: document.revision }),
      ...(document.created_at === undefined ? {} : { createdAt: document.created_at }),
      ...(document.updated_at === undefined ? {} : { updatedAt: document.updated_at }),
      ...(document.generator === undefined ? {} : { generator: document.generator })
    },
    trip: document.trip,
    travelersById: indexById(document.travelers ?? []),
    placesById: indexById(document.places),
    daysById: Object.fromEntries(document.days.map((day) => [day.id, toWorkspaceDay(day)])),
    dayOrder: document.days.map((day) => day.id),
    itemsById,
    itemOrderByDayId,
    transportSegmentsById,
    candidatesById: indexById(document.candidate_items ?? []),
    alternativeGroupsById: indexById(document.alternative_groups ?? []),
    expensesById,
    rootExtensions: document.extensions ?? {}
  };
}

function indexById<T extends { id: string }>(values: readonly T[]): Record<string, T> {
  return Object.fromEntries(values.map((value) => [value.id, value]));
}

function toWorkspaceDay(day: Day): WorkspaceDay {
  return {
    id: day.id,
    date: day.date,
    ...(day.title === undefined ? {} : { title: day.title }),
    ...(day.start_place_id === undefined ? {} : { start_place_id: day.start_place_id }),
    ...(day.end_place_id === undefined ? {} : { end_place_id: day.end_place_id }),
    ...(day.notes === undefined ? {} : { notes: day.notes }),
    ...(day.extensions === undefined ? {} : { extensions: day.extensions })
  };
}

function toValueOrigin(
  source: "ai" | "map" | "manual" | undefined,
  locked: boolean | undefined
): ValueOrigin {
  if (source === "manual") {
    return locked === true ? "manual_locked" : "manual";
  }
  if (source === "map") {
    return "provider";
  }
  return source ?? "imported_unknown";
}
