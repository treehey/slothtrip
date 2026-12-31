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
  TripSpecDocument,
  Transport
} from "@slothtrip/schema";
import { createTripIssue, type TripIssue } from "./issues.js";

export interface WorkspaceMeta {
  schemaVersion: "1.1.0";
  documentId?: string;
  revision?: number;
  createdAt?: string;
  updatedAt?: string;
  generator?: Generator;
}

export type WorkspaceDay = Omit<Day, "items">;
export type WorkspaceItineraryItem = Omit<ItineraryItem, "transport_from_previous" | "expenses"> & {
  dayId: string;
  expenseIds: string[];
};
export type WorkspaceCandidateItem = Omit<CandidateItem, "estimated_expense" | "state"> & {
  state: "available" | "scheduled" | "excluded";
  estimatedExpenseId?: string;
};
export type ValueOrigin = "manual_locked" | "manual" | "provider" | "ai" | "imported_unknown";
/** Domain status is distinct from the TripSpec transport status serialized on export. */
export type RouteStatus = "current" | "stale" | "missing" | "failed";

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
  /** Serialized source retained independently from the lock-derived domain origin. */
  fileSource: Transport["source"];
  fileStatus?: Transport["status"];
  providerId?: string;
  calculatedAt?: string;
  note?: string;
  extensions: Extensions;
  expenseId?: string;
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
  candidatesById: Record<string, WorkspaceCandidateItem>;
  alternativeGroupsById: Record<string, AlternativeGroup>;
  expensesById: Record<string, Expense>;
  tripExpenseIds: string[];
  rootExtensions: Extensions;
}

export interface CandidatePreparationResult {
  candidate?: WorkspaceDocument;
  issues: TripIssue[];
}

export interface WorkspaceMappingResult {
  document?: TripSpecDocument;
  issues: TripIssue[];
}

export interface WorkspaceCandidateMappingResult {
  candidate?: WorkspaceDocument;
  issues: TripIssue[];
}

function toWorkspaceDocumentUnchecked(document: TripSpecDocument): WorkspaceDocument {
  const itemsById: Record<string, WorkspaceItineraryItem> = {};
  const itemOrderByDayId: Record<string, string[]> = {};
  const transportSegmentsById: Record<string, WorkspaceTransportSegment> = {};
  const expensesById: Record<string, Expense> = {};

  for (const day of document.days) {
    itemOrderByDayId[day.id] = day.items.map((item) => item.id);
    for (const [itemIndex, item] of day.items.entries()) {
      const { transport_from_previous: transport, expenses, ...itemFields } = item;
      itemsById[item.id] = {
        ...cloneDto(itemFields),
        dayId: day.id,
        expenseIds: (expenses ?? []).map((expense) => expense.id)
      };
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
          origin: valueOriginFromTransport(transport.source, transport.locked),
          locked: transport.locked ?? false,
          status:
            transport.source === "map" && transport.status === "suggested"
              ? "current"
              : toDomainRouteStatus(transport.status),
          fileSource: transport.source,
          ...(transport.status === undefined ? {} : { fileStatus: transport.status }),
          ...(transport.provider_id === undefined ? {} : { providerId: transport.provider_id }),
          ...(transport.calculated_at === undefined
            ? {}
            : { calculatedAt: transport.calculated_at }),
          ...(transport.note === undefined ? {} : { note: transport.note }),
          extensions: cloneDto(transport.extensions ?? {}),
          ...(transport.expense === undefined ? {} : { expenseId: transport.expense.id })
        };
        if (transport.expense !== undefined) {
          expensesById[transport.expense.id] = cloneDto(transport.expense);
        }
      }
      expenses?.forEach((expense) => {
        expensesById[expense.id] = cloneDto(expense);
      });
    }
  }
  document.candidate_items?.forEach((candidate) => {
    if (candidate.estimated_expense !== undefined) {
      expensesById[candidate.estimated_expense.id] = cloneDto(candidate.estimated_expense);
    }
  });
  document.trip_expenses?.forEach((expense) => {
    expensesById[expense.id] = cloneDto(expense);
  });

  return {
    meta: {
      schemaVersion: document.schema_version,
      ...(document.document_id === undefined ? {} : { documentId: document.document_id }),
      ...(document.revision === undefined ? {} : { revision: document.revision }),
      ...(document.created_at === undefined ? {} : { createdAt: document.created_at }),
      ...(document.updated_at === undefined ? {} : { updatedAt: document.updated_at }),
      ...(document.generator === undefined ? {} : { generator: cloneDto(document.generator) })
    },
    trip: cloneDto(document.trip),
    travelersById: indexById((document.travelers ?? []).map(cloneDto)),
    placesById: indexById(document.places.map(cloneDto)),
    daysById: Object.fromEntries(document.days.map((day) => [day.id, toWorkspaceDay(day)])),
    dayOrder: document.days.map((day) => day.id),
    itemsById,
    itemOrderByDayId,
    transportSegmentsById,
    candidatesById: indexById((document.candidate_items ?? []).map(toWorkspaceCandidate)),
    alternativeGroupsById: indexById((document.alternative_groups ?? []).map(cloneDto)),
    expensesById,
    tripExpenseIds: (document.trip_expenses ?? []).map((expense) => expense.id),
    rootExtensions: cloneDto(document.extensions ?? {})
  };
}

export function toWorkspaceDocument(document: TripSpecDocument): WorkspaceCandidateMappingResult {
  const issues = validateTripSpecMapping(document);
  return issues.length === 0
    ? { candidate: toWorkspaceDocumentUnchecked(document), issues }
    : { issues };
}

function toTripSpecDocumentUnchecked(workspace: WorkspaceDocument): TripSpecDocument {
  const days = workspace.dayOrder.map((dayId) => {
    const day = workspace.daysById[dayId];
    if (day === undefined) {
      throw new Error(`Workspace day ${dayId} is missing.`);
    }
    return {
      ...day,
      items: (workspace.itemOrderByDayId[dayId] ?? []).map((itemId) => {
        const item = workspace.itemsById[itemId];
        if (item === undefined) {
          throw new Error(`Workspace item ${itemId} is missing.`);
        }
        const { dayId: omittedDayId, expenseIds, ...itemFields } = item;
        void omittedDayId;
        const segment = workspace.transportSegmentsById[`segment_before:${item.id}`];
        return {
          ...itemFields,
          ...(expenseIds.length === 0
            ? {}
            : {
                expenses: expenseIds.flatMap((expenseId) => {
                  const expense = workspace.expensesById[expenseId];
                  return expense === undefined ? [] : [expense];
                })
              }),
          ...(segment === undefined
            ? {}
            : { transport_from_previous: toTransport(segment, workspace) })
        };
      })
    };
  });

  return cloneDto({
    schema_version: "1.1.0",
    ...(workspace.meta.documentId === undefined ? {} : { document_id: workspace.meta.documentId }),
    ...(workspace.meta.revision === undefined ? {} : { revision: workspace.meta.revision }),
    ...(workspace.meta.createdAt === undefined ? {} : { created_at: workspace.meta.createdAt }),
    ...(workspace.meta.updatedAt === undefined ? {} : { updated_at: workspace.meta.updatedAt }),
    ...(workspace.meta.generator === undefined ? {} : { generator: workspace.meta.generator }),
    trip: workspace.trip,
    travelers: Object.values(workspace.travelersById),
    places: Object.values(workspace.placesById),
    days,
    candidate_items: Object.values(workspace.candidatesById).map((candidate) => {
      const { estimatedExpenseId, ...candidateFields } = candidate;
      const expense =
        estimatedExpenseId === undefined ? undefined : workspace.expensesById[estimatedExpenseId];
      return {
        ...candidateFields,
        ...(expense === undefined ? {} : { estimated_expense: expense })
      };
    }),
    alternative_groups: Object.values(workspace.alternativeGroupsById),
    trip_expenses: workspace.tripExpenseIds.flatMap((id) => {
      const expense = workspace.expensesById[id];
      return expense === undefined ? [] : [expense];
    }),
    extensions: workspace.rootExtensions
  });
}

export function mapWorkspaceToTripSpec(workspace: WorkspaceDocument): WorkspaceMappingResult {
  try {
    return { document: toTripSpecDocumentUnchecked(workspace), issues: [] };
  } catch (error) {
    return {
      issues: [
        {
          id: "issue_workspace_mapping_failed",
          fingerprint: "v1_workspace_mapping_failed",
          code: "WORKSPACE_MAPPING_FAILED",
          severity: "error",
          status: "open",
          stage: "semantic",
          messageKey: "workspace.mapping.failed",
          params: { reason: error instanceof Error ? error.message : "unknown" }
        }
      ]
    };
  }
}

function indexById<T extends { id: string }>(values: readonly T[]): Record<string, T> {
  return Object.fromEntries(values.map((value) => [value.id, value]));
}

function toWorkspaceDay(day: Day): WorkspaceDay {
  const { items: omittedItems, ...dayFields } = day;
  void omittedItems;
  return cloneDto(dayFields);
}

function toWorkspaceCandidate(candidate: CandidateItem): WorkspaceCandidateItem {
  const { estimated_expense: estimatedExpense, state, ...candidateFields } = candidate;
  return {
    ...cloneDto(candidateFields),
    state: state ?? "available",
    ...(estimatedExpense === undefined ? {} : { estimatedExpenseId: estimatedExpense.id })
  };
}

function cloneDto<T>(value: T): T {
  return structuredClone(value);
}

export function valueOriginFromTransport(
  source: Transport["source"],
  locked: boolean | undefined
): ValueOrigin {
  if (locked === true) return "manual_locked";
  if (source === "manual") {
    return "manual";
  }
  if (source === "map") {
    return "provider";
  }
  return source ?? "imported_unknown";
}

function toTransport(segment: WorkspaceTransportSegment, workspace: WorkspaceDocument): Transport {
  return {
    mode: segment.mode,
    ...(segment.fromPlaceId === undefined ? {} : { from_place_id: segment.fromPlaceId }),
    ...(segment.toPlaceId === undefined ? {} : { to_place_id: segment.toPlaceId }),
    ...(segment.durationMinutes === undefined ? {} : { duration_minutes: segment.durationMinutes }),
    ...(segment.distanceKm === undefined ? {} : { distance_km: segment.distanceKm }),
    ...(segment.fileSource === undefined ? {} : { source: segment.fileSource }),
    status: segment.fileStatus ?? toDtoRouteStatus(segment.status),
    ...(segment.expenseId === undefined || workspace.expensesById[segment.expenseId] === undefined
      ? {}
      : { expense: workspace.expensesById[segment.expenseId] }),
    ...(segment.note === undefined ? {} : { note: segment.note }),
    locked: segment.locked,
    ...(segment.providerId === undefined ? {} : { provider_id: segment.providerId }),
    ...(segment.calculatedAt === undefined ? {} : { calculated_at: segment.calculatedAt }),
    extensions: segment.extensions
  };
}

function toDtoRouteStatus(status: RouteStatus): Transport["status"] {
  if (status === "current") return "verified";
  if (status === "stale" || status === "missing" || status === "failed") return "needs_update";
  return "needs_update";
}

function toDomainRouteStatus(status: Transport["status"]): RouteStatus {
  return status === "verified" || status === "manual_override" ? "current" : "stale";
}

function validateTripSpecMapping(document: TripSpecDocument): TripIssue[] {
  const ids = new Set<string>();
  const issues: TripIssue[] = [];
  const add = (id: string) => {
    if (ids.has(id))
      issues.push(
        createTripIssue({
          code: "DUPLICATE_STABLE_ID",
          severity: "error",
          stage: "semantic",
          messageKey: "workspace.mapping.duplicateId",
          params: { id }
        })
      );
    ids.add(id);
  };
  if (document.document_id !== undefined) add(document.document_id);
  add(document.trip.id);
  for (const values of [
    document.travelers ?? [],
    document.places,
    document.days,
    document.candidate_items ?? [],
    document.alternative_groups ?? [],
    document.trip_expenses ?? []
  ])
    for (const value of values) add(value.id);
  for (const place of document.places) {
    for (const source of place.sources ?? []) add(source.id);
  }
  for (const day of document.days)
    for (const item of day.items) {
      add(item.id);
      for (const source of item.sources ?? []) add(source.id);
      for (const expense of item.expenses ?? []) add(expense.id);
      if (item.transport_from_previous?.expense !== undefined)
        add(item.transport_from_previous.expense.id);
    }
  for (const candidate of document.candidate_items ?? []) {
    for (const source of candidate.sources ?? []) add(source.id);
    if (candidate.estimated_expense !== undefined) add(candidate.estimated_expense.id);
  }
  for (const group of document.alternative_groups ?? []) {
    for (const option of group.options) add(option.id);
  }
  return issues;
}
