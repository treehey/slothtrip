import type { Money } from "@slothtrip/schema";
import type { Booking, Expense, Place } from "@slothtrip/schema";
import type { TripIssue } from "./issues.js";
import type {
  WorkspaceCandidateItem,
  WorkspaceDay,
  WorkspaceDocument,
  WorkspaceItineraryItem
} from "./workspace.js";

export interface BudgetSummary {
  byCurrency: Record<string, number>;
  currency: string;
  total?: number;
  unresolvedExpenseIds: string[];
}
export interface CandidateGroup {
  id: string;
  kind: "alternative" | "priority" | "excluded";
  candidates: WorkspaceCandidateItem[];
  alternativeGroup?: WorkspaceDocument["alternativeGroupsById"][string];
  priority?: WorkspaceCandidateItem["priority"];
}
interface MapMarkerLocation {
  placeId?: string;
  latitude?: number;
  longitude?: number;
  crs?: string;
}
export type MapMarkerModel =
  | (MapMarkerLocation & {
      kind: "item";
      itemId: string;
      dayId: string;
    })
  | (MapMarkerLocation & {
      kind: "candidate";
      candidateId: string;
      state: WorkspaceCandidateItem["state"];
      priority: WorkspaceCandidateItem["priority"];
    });

export type ReliabilityLabel = "confirmed" | "reference" | "estimated" | "pending";
export interface ReliabilityPresentation {
  label?: ReliabilityLabel;
  /** Business facts stay visible beside this derived display label. */
  routeStatus?: WorkspaceDocument["transportSegmentsById"][string]["status"];
  paymentStatus?: Expense["booking_status"];
  bookingStatus?: Booking["status"];
}

export function selectGeoReliability(place: Place): ReliabilityPresentation {
  if (place.geo?.locked || place.geo?.source === "manual" || place.match_status === "confirmed")
    return { label: "confirmed" };
  if (place.geo?.source === "provider" || place.match_source === "provider")
    return { label: "reference" };
  if (
    place.geo?.source === "ai" ||
    place.match_source === "ai" ||
    place.match_status === "auto_matched"
  )
    return { label: "estimated" };
  return { label: "pending" };
}

export function selectTransportReliability(
  segment: WorkspaceDocument["transportSegmentsById"][string]
): ReliabilityPresentation {
  const routeStatus = segment.status;
  if (routeStatus === "missing" || routeStatus === "failed")
    return { label: "pending", routeStatus };
  if (
    segment.origin === "manual" ||
    segment.origin === "manual_locked" ||
    segment.fileStatus === "verified"
  )
    return { label: "confirmed", routeStatus };
  if (segment.origin === "ai" || segment.fileSource === "ai" || segment.fileStatus === "suggested")
    return { label: "estimated", routeStatus };
  if (segment.origin === "provider" || segment.fileSource === "map")
    return { label: "reference", routeStatus };
  return { label: "pending", routeStatus };
}

export function selectMoneyReliability(expense: Expense): ReliabilityPresentation {
  const paymentStatus = expense.booking_status;
  if (expense.money.certainty === "confirmed" || expense.money.certainty === "paid")
    return { label: "confirmed", paymentStatus };
  if (expense.money.certainty === "estimated") return { label: "estimated", paymentStatus };
  return { label: "pending", paymentStatus };
}

export function selectBookingReliability(booking: Booking | undefined): ReliabilityPresentation {
  const bookingStatus = booking?.status;
  if (bookingStatus === "not_required" || bookingStatus === "cancelled") return { bookingStatus };
  return { label: bookingStatus === "booked" ? "confirmed" : "pending", bookingStatus };
}

export function selectOrderedDays(workspace: WorkspaceDocument): WorkspaceDay[] {
  return workspace.dayOrder.flatMap((id) =>
    workspace.daysById[id] === undefined ? [] : [workspace.daysById[id]!]
  );
}
export function selectOrderedItemsForDay(
  workspace: WorkspaceDocument,
  dayId: string
): WorkspaceItineraryItem[] {
  return (workspace.itemOrderByDayId[dayId] ?? []).flatMap((id) =>
    workspace.itemsById[id] === undefined ? [] : [workspace.itemsById[id]!]
  );
}
export function selectItemDayId(workspace: WorkspaceDocument, itemId: string): string | undefined {
  return workspace.itemsById[itemId]?.dayId;
}
export function selectCurrentTransportEndpoints(workspace: WorkspaceDocument, itemId: string) {
  const segment = workspace.transportSegmentsById[`segment_before:${itemId}`];
  return segment === undefined
    ? undefined
    : { fromPlaceId: segment.fromPlaceId, toPlaceId: segment.toPlaceId };
}
export function selectDailyBudget(workspace: WorkspaceDocument, dayId: string): BudgetSummary {
  return summarizeExpenses(workspace, expenseIdsForDay(workspace, dayId), "total");
}
export function selectTotalBudget(workspace: WorkspaceDocument): BudgetSummary {
  return summarizeExpenses(workspace, scheduledExpenseIds(workspace), "total");
}
export function selectPerPersonBudget(workspace: WorkspaceDocument): BudgetSummary {
  return summarizeExpenses(workspace, scheduledExpenseIds(workspace), "perPerson");
}
export function selectMissingBudgetItems(workspace: WorkspaceDocument): WorkspaceItineraryItem[] {
  return Object.values(workspace.itemsById).filter(
    (item) => expenseIdsForItem(workspace, item).length === 0
  );
}
export function selectCandidateGroups(workspace: WorkspaceDocument): CandidateGroup[] {
  const groupedCandidateIds = new Set<string>();
  const alternativeGroups = Object.values(workspace.alternativeGroupsById).map((group) => {
    const candidates = group.options.flatMap((option) => {
      const candidate = workspace.candidatesById[option.candidate_item_id];
      if (candidate?.state !== "available") return [];
      groupedCandidateIds.add(option.candidate_item_id);
      return [candidate];
    });
    return candidates.length === 0
      ? []
      : [
          {
            id: `alternative:${group.id}`,
            kind: "alternative" as const,
            alternativeGroup: group,
            candidates
          }
        ];
  });
  const priorityGroups = (["must", "want", "normal", "backup", "exclude"] as const).flatMap(
    (priority) => {
      const candidates = Object.values(workspace.candidatesById).filter(
        (candidate) =>
          candidate.state === "available" &&
          !groupedCandidateIds.has(candidate.id) &&
          candidate.priority === priority
      );
      return candidates.length === 0
        ? []
        : [{ id: `priority:${priority}`, kind: "priority" as const, priority, candidates }];
    }
  );
  const excluded = Object.values(workspace.candidatesById).filter(
    (candidate) => candidate.state === "excluded"
  );
  const excludedGroups =
    excluded.length === 0
      ? []
      : [{ id: "state:excluded", kind: "excluded" as const, candidates: excluded }];
  return [...alternativeGroups.flat(), ...priorityGroups, ...excludedGroups];
}
export function selectRouteStaleness(workspace: WorkspaceDocument) {
  return Object.values(workspace.transportSegmentsById).filter(
    (segment) =>
      segment.status === "stale" || segment.status === "missing" || segment.status === "failed"
  );
}
export function selectMapMarkerModel(workspace: WorkspaceDocument): MapMarkerModel[] {
  const itemMarkers: MapMarkerModel[] = Object.values(workspace.itemsById).map((item) => ({
    kind: "item",
    itemId: item.id,
    dayId: item.dayId,
    ...markerLocation(workspace, item.place_id)
  }));
  const candidateMarkers: MapMarkerModel[] = Object.values(workspace.candidatesById).flatMap(
    (candidate) =>
      candidate.state === "scheduled"
        ? []
        : [
            {
              kind: "candidate" as const,
              candidateId: candidate.id,
              state: candidate.state,
              priority: candidate.priority,
              ...markerLocation(workspace, candidate.place_id)
            }
          ]
  );
  return [...itemMarkers, ...candidateMarkers];
}

function markerLocation(
  workspace: WorkspaceDocument,
  placeId: string | undefined
): MapMarkerLocation {
  const place = placeId === undefined ? undefined : workspace.placesById[placeId];
  return {
    ...(placeId === undefined ? {} : { placeId }),
    ...(place?.geo === undefined
      ? {}
      : {
          latitude: place.geo.latitude,
          longitude: place.geo.longitude,
          crs: place.geo.crs ?? "UNKNOWN"
        })
  };
}
export function selectIssuesByDay(issues: readonly TripIssue[]): Record<string, TripIssue[]> {
  return groupBy(issues, (issue) => issue.dayId);
}
export function selectIssuesByEntity(issues: readonly TripIssue[]): Record<string, TripIssue[]> {
  return groupBy(
    issues,
    (issue) =>
      issue.itemId ?? issue.placeId ?? stringParam(issue, "candidateId") ?? stringParam(issue, "id")
  );
}

function expenseIdsForDay(workspace: WorkspaceDocument, dayId: string): string[] {
  return selectOrderedItemsForDay(workspace, dayId).flatMap((item) =>
    expenseIdsForItem(workspace, item)
  );
}
function scheduledExpenseIds(workspace: WorkspaceDocument): string[] {
  return [
    ...workspace.tripExpenseIds,
    ...Object.values(workspace.itemsById).flatMap((item) => expenseIdsForItem(workspace, item))
  ];
}
function expenseIdsForItem(workspace: WorkspaceDocument, item: WorkspaceItineraryItem): string[] {
  const transportExpenseId =
    workspace.transportSegmentsById[`segment_before:${item.id}`]?.expenseId;
  return [
    ...item.expenseIds,
    ...candidateExpenseIdsForItem(workspace, item),
    ...(transportExpenseId === undefined ? [] : [transportExpenseId])
  ];
}
function candidateExpenseIdsForItem(
  workspace: WorkspaceDocument,
  item: WorkspaceItineraryItem
): string[] {
  if (item.expenseIds.length > 0 || item.origin_candidate_id === undefined) return [];
  const expenseId = workspace.candidatesById[item.origin_candidate_id]?.estimatedExpenseId;
  return expenseId === undefined ? [] : [expenseId];
}
function summarizeExpenses(
  workspace: WorkspaceDocument,
  ids: readonly string[],
  view: "total" | "perPerson"
): BudgetSummary {
  const byCurrency: Record<string, number> = {};
  const unresolvedExpenseIds: string[] = [];
  const people = Math.max(
    1,
    Object.keys(workspace.travelersById).length || workspace.trip.traveler_count || 1
  );
  for (const id of new Set(ids)) {
    const expense = workspace.expensesById[id];
    if (expense === undefined) continue;
    const amount = normalizedAmount(expense.money.amount, expense.money.per, people, view);
    if (amount === undefined) {
      unresolvedExpenseIds.push(id);
      continue;
    }
    byCurrency[expense.money.currency] = (byCurrency[expense.money.currency] ?? 0) + amount;
  }
  const currency = workspace.trip.default_currency;
  return {
    byCurrency,
    currency,
    ...(byCurrency[currency] === undefined ? {} : { total: byCurrency[currency] }),
    unresolvedExpenseIds
  };
}
function normalizedAmount(
  amount: number,
  per: Money["per"],
  people: number,
  view: "total" | "perPerson"
): number | undefined {
  const normalizedPer = per ?? "total";
  if (normalizedPer !== "total" && normalizedPer !== "person") return undefined;
  if (view === "total") return normalizedPer === "person" ? amount * people : amount;
  return normalizedPer === "person" ? amount : amount / people;
}
function groupBy(
  issues: readonly TripIssue[],
  key: (issue: TripIssue) => string | undefined
): Record<string, TripIssue[]> {
  const result: Record<string, TripIssue[]> = {};
  for (const issue of issues) {
    const id = key(issue);
    if (id !== undefined) (result[id] ??= []).push(issue);
  }
  return result;
}
function stringParam(issue: TripIssue, key: string): string | undefined {
  const value = issue.params?.[key];
  return typeof value === "string" ? value : undefined;
}
