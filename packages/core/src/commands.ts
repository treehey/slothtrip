import { enablePatches, produceWithPatches, type Patch } from "immer";
import {
  isTripSpecDateTime,
  isTripSpecBooking,
  isTripSpecExpense,
  isTripSpecMoney,
  isTripSpecSource,
  isTripSpecGeo,
  isTripSpecStableId,
  isTripSpecTimeSpec,
  TRIPSPEC_TRANSPORT_MODES,
  type Booking,
  type CandidateItem,
  type Expense,
  type Geo,
  type ItineraryItem,
  type Money,
  type Source,
  type TimeSpec,
  type TransportMode
} from "@slothtrip/schema";
import { validateWorkspaceInvariants } from "./invariants.js";
import type { TripIssue } from "./issues.js";
import { workspaceHasStableId } from "./stable-ids.js";
import { valueOriginFromTransport } from "./workspace.js";
import type {
  ValueOrigin,
  WorkspaceDocument,
  WorkspaceItineraryItem,
  WorkspaceTransportSegment
} from "./workspace.js";

enablePatches();

const EDITABLE_FIELDS = ["title", "notes", "priority", "status", "protection"] as const;

export interface AppliedRouteValues {
  mode: TransportMode;
  durationMinutes?: number;
  distanceKm?: number;
  providerId?: string;
  calculatedAt?: string;
}

/** The only expense fields M4 is allowed to edit. `null` explicitly clears an optional field. */
export interface ExpenseChanges {
  money?: Money;
  description?: string | null;
  booking_status?: NonNullable<Expense["booking_status"]> | null;
}

export interface RoadUpdate {
  fromItemId: string;
  toItemId: string;
  from: Geo;
  to: Geo;
  suggestion: AppliedRouteValues;
}
export type WorkspaceCommand =
  | { type: "apply-road-legs"; commandId: string; dayId: string; legs: RoadUpdate[] }
  | { type: "append-day"; commandId: string; newDayId: string }
  | {
      type: "add-place";
      commandId: string;
      name: string;
      notes?: string;
      geo?: Geo;
      newPlaceId: string;
      newId: string;
      target?: { dayId: string; index: number };
    }
  | { type: "reorder-item"; commandId: string; dayId: string; itemId: string; toIndex: number }
  | {
      type: "move-item-to-day";
      commandId: string;
      itemId: string;
      targetDayId: string;
      targetIndex: number;
    }
  | {
      type: "update-item-field";
      commandId: string;
      itemId: string;
      field: EditableItemField;
      value: string | undefined;
    }
  | {
      type: "schedule-candidate";
      commandId: string;
      candidateId: string;
      dayId: string;
      index: number;
      newItemId: string;
      replace?: { itemId: string; newCandidateId: string };
    }
  | {
      type: "return-item-to-candidate-pool";
      commandId: string;
      itemId: string;
      newCandidateId?: string;
    }
  | { type: "confirm-place-match"; commandId: string; placeId: string; geo?: Geo }
  | {
      type: "apply-route-suggestion";
      commandId: string;
      segmentId: string;
      suggestion: AppliedRouteValues;
    }
  | {
      type: "set-manual-transport";
      commandId: string;
      segmentId: string;
      transport: AppliedRouteValues;
    }
  | { type: "lock-value"; commandId: string; segmentId: string }
  | { type: "unlock-value"; commandId: string; segmentId: string }
  | { type: "update-item-time"; commandId: string; itemId: string; value: TimeSpec }
  | { type: "update-item-booking"; commandId: string; itemId: string; value?: Booking }
  | { type: "update-expense"; commandId: string; expenseId: string; changes: ExpenseChanges }
  | { type: "update-item-sources"; commandId: string; itemId: string; value: readonly Source[] }
  | { type: "update-trip-budget-target"; commandId: string; value?: Money };

const WORKSPACE_COMMAND_TYPES = [
  "append-day",
  "add-place",
  "reorder-item",
  "move-item-to-day",
  "update-item-field",
  "schedule-candidate",
  "return-item-to-candidate-pool",
  "confirm-place-match",
  "apply-route-suggestion",
  "apply-road-legs",
  "set-manual-transport",
  "lock-value",
  "unlock-value",
  "update-item-time",
  "update-item-booking",
  "update-expense",
  "update-item-sources",
  "update-trip-budget-target"
] as const satisfies readonly WorkspaceCommand["type"][];

export type EditableItemField = (typeof EDITABLE_FIELDS)[number];
export interface CommandFailure {
  code: string;
  messageKey: string;
}
export interface CommandResult {
  commandId: string;
  applied: boolean;
  next: WorkspaceDocument;
  patches: Patch[];
  inversePatches: Patch[];
  affectedEntityIds: string[];
  generatedIssues: TripIssue[];
  failure?: CommandFailure;
}
export interface ApplyDecision {
  allowed: boolean;
  requiresConfirmation: boolean;
  reason: "allowed" | "manual_value" | "manual_lock";
}

/** Pure priority rule shared by route, place, and future provider suggestions. */
export function canApplySuggestedValue(
  current: ValueOrigin,
  suggestion: "provider" | "ai",
  locked = false
): ApplyDecision {
  if (locked || current === "manual_locked")
    return { allowed: false, requiresConfirmation: true, reason: "manual_lock" };
  if (current === "manual")
    return { allowed: false, requiresConfirmation: false, reason: "manual_value" };
  return {
    allowed: suggestion === "provider" || current === "imported_unknown" || current === "ai",
    requiresConfirmation: false,
    reason: "allowed"
  };
}

/** The sole external seam for deterministic, side-effect-free workspace edits. */
export function executeWorkspaceCommand(
  workspace: WorkspaceDocument,
  command: WorkspaceCommand
): CommandResult {
  if (!isWorkspaceCommandEnvelope(command))
    return failure(workspace, runtimeCommandId(command), fail("COMMAND"));
  const precondition = validateCommand(workspace, command);
  if (precondition !== undefined) return failure(workspace, command.commandId, precondition);
  const [next, patches, inversePatches] = produceWithPatches(workspace, (draft) => {
    switch (command.type) {
      case "append-day": {
        const id = command.newDayId;
        const date = followingDate(draft.trip.end_date)!;
        draft.trip.end_date = date;
        draft.daysById[id] = { id, date };
        draft.dayOrder.push(id);
        draft.itemOrderByDayId[id] = [];
        break;
      }
      case "add-place": {
        const { newId, newPlaceId, target } = command;
        const title = command.name.trim();
        draft.placesById[newPlaceId] = {
          id: newPlaceId,
          name: title,
          ...(command.geo ? { geo: { ...command.geo, source: "manual" } } : {}),
          match_status: "confirmed",
          match_source: "manual"
        };
        const entry = {
          id: newId,
          title,
          place_id: newPlaceId,
          type: "other",
          priority: "want",
          ...(command.notes?.trim() ? { notes: command.notes.trim() } : {})
        } as const;
        if (target) {
          draft.itemsById[newId] = {
            ...entry,
            dayId: target.dayId,
            expenseIds: [],
            time: { precision: "unscheduled" }
          };
          draft.itemOrderByDayId[target.dayId]!.splice(target.index, 0, newId);
          rebuildSegments(draft, [target.dayId]);
        } else {
          draft.candidatesById[newId] = { ...entry, state: "available" };
        }
        break;
      }
      case "reorder-item":
        moveWithin(draft.itemOrderByDayId[command.dayId]!, command.itemId, command.toIndex);
        rebuildSegments(draft, [command.dayId]);
        break;
      case "move-item-to-day": {
        const item = draft.itemsById[command.itemId]!;
        const sourceDayId = item.dayId;
        remove(draft.itemOrderByDayId[sourceDayId]!, item.id);
        draft.itemOrderByDayId[command.targetDayId]!.splice(command.targetIndex, 0, item.id);
        item.dayId = command.targetDayId;
        rebuildSegments(draft, [sourceDayId, command.targetDayId]);
        break;
      }
      case "update-item-field":
        setEditableItemField(draft.itemsById[command.itemId]!, command.field, command.value);
        break;
      case "schedule-candidate":
        if (command.replace)
          returnItemToCandidatePool(draft, {
            type: "return-item-to-candidate-pool",
            commandId: command.commandId,
            ...command.replace
          });
        scheduleCandidate(draft, command);
        break;
      case "return-item-to-candidate-pool":
        returnItemToCandidatePool(draft, command);
        break;
      case "confirm-place-match": {
        const place = draft.placesById[command.placeId]!;
        const geoChanged =
          command.geo !== undefined && hasCoordinateChanged(place.geo, command.geo);
        place.match_status = "confirmed";
        place.match_source = "manual";
        if (command.geo !== undefined && place.geo?.locked !== true)
          place.geo = { ...command.geo, source: "manual" };
        rebuildSegments(draft, draft.dayOrder);
        if (geoChanged) markPlaceRoutesStale(draft, command.placeId);
        break;
      }
      case "apply-road-legs":
        for (const leg of command.legs) {
          const id = "segment_before:" + leg.toItemId;
          const segment: WorkspaceTransportSegment = draft.transportSegmentsById[id] ?? {
            id,
            dayId: command.dayId,
            destinationItemId: leg.toItemId,
            mode: leg.suggestion.mode,
            locked: false,
            extensions: {},
            origin: "provider",
            status: "current",
            fileSource: "map"
          };
          segment.fromPlaceId = draft.itemsById[leg.fromItemId]!.place_id;
          segment.toPlaceId = draft.itemsById[leg.toItemId]!.place_id;
          applySuggestion(segment, leg.suggestion, "provider");
          // Accepting a routing estimate does not verify a journey or traffic conditions.
          segment.fileStatus = "suggested";
          draft.transportSegmentsById[id] = segment;
        }
        break;
      case "apply-route-suggestion":
        applySuggestion(
          draft.transportSegmentsById[command.segmentId]!,
          command.suggestion,
          "provider"
        );
        break;
      case "set-manual-transport":
        applySuggestion(
          draft.transportSegmentsById[command.segmentId]!,
          command.transport,
          "manual"
        );
        break;
      case "lock-value": {
        const segment = draft.transportSegmentsById[command.segmentId]!;
        segment.locked = true;
        segment.origin = "manual_locked";
        break;
      }
      case "unlock-value": {
        const segment = draft.transportSegmentsById[command.segmentId]!;
        segment.locked = false;
        segment.origin = valueOriginFromTransport(segment.fileSource, false);
        break;
      }
      case "update-item-time":
        draft.itemsById[command.itemId]!.time = command.value;
        break;
      case "update-item-booking": {
        const item = draft.itemsById[command.itemId]!;
        if (command.value === undefined) delete item.booking;
        else item.booking = command.value;
        break;
      }
      case "update-expense":
        updateExpense(draft.expensesById[command.expenseId]!, command.changes);
        break;
      case "update-item-sources":
        draft.itemsById[command.itemId]!.sources = [...command.value];
        break;
      case "update-trip-budget-target":
        if (command.value === undefined) delete draft.trip.budget_target;
        else draft.trip.budget_target = command.value;
        break;
    }
  });
  const generatedIssues = validateWorkspaceInvariants(next);
  if (patches.length === 0 || inversePatches.length === 0)
    return failure(workspace, command.commandId, {
      code: "NO_CHANGE",
      messageKey: "workspace.command.noChange"
    });
  if (generatedIssues.length > 0)
    return failure(
      workspace,
      command.commandId,
      { code: "INVARIANT_VIOLATION", messageKey: "workspace.command.invariantViolation" },
      generatedIssues
    );
  return {
    commandId: command.commandId,
    applied: true,
    next,
    patches,
    inversePatches,
    affectedEntityIds: affectedIds(command, workspace),
    generatedIssues
  };
}

function isWorkspaceCommandEnvelope(value: unknown): value is WorkspaceCommand {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["commandId"] === "string" &&
    record["commandId"].length > 0 &&
    typeof record["type"] === "string" &&
    WORKSPACE_COMMAND_TYPES.includes(record["type"] as WorkspaceCommand["type"])
  );
}

function runtimeCommandId(value: unknown): string {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "";
  const commandId = (value as Record<string, unknown>)["commandId"];
  return typeof commandId === "string" ? commandId : "";
}

function followingDate(date: string): string | undefined {
  const d = new Date(date + "T00:00:00Z");
  if (
    !Number.isFinite(d.getTime()) ||
    d.toISOString().slice(0, 10) !== date ||
    date === "9999-12-31"
  )
    return undefined;
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function canSaveRoad(segment?: WorkspaceTransportSegment) {
  if (!segment) return true;
  if (
    segment.locked ||
    segment.expenseId ||
    segment.note ||
    !canApplySuggestedValue(segment.origin, "provider").allowed
  )
    return false;
  return (
    (segment.fileSource === "map" && ["walk", "bike", "car"].includes(segment.mode)) ||
    (!segment.fileSource &&
      segment.mode === "custom" &&
      segment.distanceKm == null &&
      segment.durationMinutes == null)
  );
}
function validateCommand(
  workspace: WorkspaceDocument,
  command: WorkspaceCommand
): CommandFailure | undefined {
  if (command.type === "apply-road-legs") {
    const order = workspace.itemOrderByDayId[command.dayId];
    const seen = new Set<string>();
    if (!order || !Array.isArray(command.legs) || !command.legs.length) return fail("TRANSPORT");
    for (const leg of command.legs) {
      if (
        !leg ||
        !isValidAppliedRouteValues(leg.suggestion) ||
        !["walk", "bike", "car"].includes(leg.suggestion.mode) ||
        leg.suggestion.durationMinutes == null ||
        leg.suggestion.distanceKm == null
      )
        return fail("TRANSPORT_VALUES");
      const index = order.indexOf(leg.toItemId);
      if (
        index < 1 ||
        order[index - 1] !== leg.fromItemId ||
        seen.has(leg.toItemId) ||
        !canSaveRoad(workspace.transportSegmentsById["segment_before:" + leg.toItemId])
      )
        return fail("TRANSPORT");
      seen.add(leg.toItemId);
      const matches = (id: string, geo: Geo) =>
        geo?.crs === "WGS84" &&
        !hasCoordinateChanged(
          workspace.placesById[workspace.itemsById[id]?.place_id ?? ""]?.geo,
          geo
        );
      if (!matches(leg.fromItemId, leg.from) || !matches(leg.toItemId, leg.to))
        return fail("TRANSPORT");
    }
    return;
  }
  if (command.type === "append-day") {
    const last = workspace.dayOrder.at(-1);
    return !isTripSpecStableId(command.newDayId) ||
      workspaceHasStableId(workspace, command.newDayId) ||
      !last ||
      workspace.daysById[last]?.date !== workspace.trip.end_date ||
      !followingDate(workspace.trip.end_date)
      ? fail("APPEND_DAY")
      : undefined;
  }
  if (command.type === "add-place") {
    const { newId, newPlaceId, target } = command;
    if (
      typeof command.name !== "string" ||
      !command.name.trim() ||
      (command.geo !== undefined && !isTripSpecGeo(command.geo)) ||
      (command.notes !== undefined && typeof command.notes !== "string") ||
      !isTripSpecStableId(newId) ||
      !isTripSpecStableId(newPlaceId) ||
      newId === newPlaceId ||
      workspaceHasStableId(workspace, newId) ||
      workspaceHasStableId(workspace, newPlaceId)
    )
      return fail("ADD_PLACE");
    if (target === undefined) return undefined;
    if (!target || !isTripSpecStableId(target.dayId)) return fail("ADD_PLACE");
    return validInsert(workspace, target.dayId, target.index, "ADD_PLACE");
  }
  if (command.type === "reorder-item")
    return validOrder(workspace, command.dayId, command.itemId, command.toIndex, "REORDER");
  if (command.type === "move-item-to-day")
    return workspace.itemsById[command.itemId] === undefined
      ? fail("MOVE")
      : validInsert(workspace, command.targetDayId, command.targetIndex, "MOVE");
  if (command.type === "update-item-field")
    return workspace.itemsById[command.itemId] === undefined || !isEditableValue(command)
      ? fail("UPDATE")
      : undefined;
  if (command.type === "update-item-time")
    return workspace.itemsById[command.itemId] === undefined || !isTripSpecTimeSpec(command.value)
      ? fail("TIME")
      : undefined;
  if (command.type === "update-item-booking")
    return workspace.itemsById[command.itemId] === undefined ||
      (command.value !== undefined &&
        (!isTripSpecBooking(command.value) ||
          (command.value.owner_traveler_id !== undefined &&
            workspace.travelersById[command.value.owner_traveler_id] === undefined)))
      ? fail("BOOKING")
      : undefined;
  if (command.type === "update-expense")
    return workspace.expensesById[command.expenseId] === undefined ||
      !isExpenseChanges(workspace.expensesById[command.expenseId]!, command.changes)
      ? fail("EXPENSE")
      : undefined;
  if (command.type === "update-item-sources")
    return workspace.itemsById[command.itemId] === undefined ||
      !areValidItemSources(workspace, command.itemId, command.value)
      ? fail("SOURCES")
      : undefined;
  if (command.type === "update-trip-budget-target")
    return command.value !== undefined && !isTripSpecMoney(command.value)
      ? fail("BUDGET")
      : undefined;
  if (command.type === "schedule-candidate") {
    const candidate = workspace.candidatesById[command.candidateId];
    const replacement = command.replace;
    if (
      replacement !== undefined &&
      (!replacement ||
        !isTripSpecStableId(replacement.itemId) ||
        workspace.itemOrderByDayId[command.dayId]?.[command.index] !== replacement.itemId ||
        !isTripSpecStableId(replacement.newCandidateId) ||
        replacement.newCandidateId === command.newItemId ||
        workspaceHasStableId(workspace, replacement.newCandidateId))
    )
      return fail("SCHEDULE");
    return candidate === undefined ||
      candidate.state !== "available" ||
      typeof candidate.title !== "string" ||
      candidate.title.length === 0 ||
      !isTripSpecStableId(command.newItemId) ||
      workspaceHasStableId(workspace, command.newItemId)
      ? fail("SCHEDULE")
      : validInsert(workspace, command.dayId, command.index, "SCHEDULE");
  }
  if (command.type === "return-item-to-candidate-pool") {
    const item = workspace.itemsById[command.itemId];
    return item === undefined ||
      (item.origin_candidate_id === undefined &&
        (!isTripSpecStableId(command.newCandidateId) ||
          workspaceHasStableId(workspace, command.newCandidateId)))
      ? fail("RETURN")
      : undefined;
  }
  if (command.type === "confirm-place-match")
    return workspace.placesById[command.placeId] === undefined ||
      (command.geo !== undefined && workspace.placesById[command.placeId]?.geo?.locked === true) ||
      (command.geo !== undefined && !isTripSpecGeo(command.geo))
      ? fail("PLACE_CONFIRMATION")
      : undefined;
  const segment = workspace.transportSegmentsById[command.segmentId];
  if (segment === undefined) return fail("TRANSPORT");
  if (
    (command.type === "apply-route-suggestion" && !isValidAppliedRouteValues(command.suggestion)) ||
    (command.type === "set-manual-transport" && !isValidAppliedRouteValues(command.transport))
  )
    return fail("TRANSPORT_VALUES");
  if (command.type === "set-manual-transport" && segment.locked)
    return {
      code: "LOCKED_VALUE",
      messageKey: "workspace.command.suggestionNotAllowed"
    };
  if (command.type === "apply-route-suggestion") {
    const decision = canApplySuggestedValue(segment.origin, "provider", segment.locked);
    return decision.allowed
      ? undefined
      : {
          code: decision.reason === "manual_lock" ? "LOCKED_VALUE" : "MANUAL_VALUE",
          messageKey: "workspace.command.suggestionNotAllowed"
        };
  }
  return undefined;
}

function scheduleCandidate(
  workspace: WorkspaceDocument,
  command: Extract<WorkspaceCommand, { type: "schedule-candidate" }>
): void {
  const candidate = workspace.candidatesById[command.candidateId]!;
  workspace.itemsById[command.newItemId] = {
    id: command.newItemId,
    dayId: command.dayId,
    title: candidate.title,
    type: candidateTypeToItemType(candidate.type),
    time: { precision: "unscheduled" },
    ...(candidate.place_id === undefined ? {} : { place_id: candidate.place_id }),
    priority: candidate.priority,
    ...(candidate.notes === undefined ? {} : { notes: candidate.notes }),
    ...(candidate.tags === undefined ? {} : { tags: candidate.tags }),
    ...(candidate.extensions === undefined ? {} : { extensions: candidate.extensions }),
    expenseIds: [],
    origin_candidate_id: candidate.id
  };
  candidate.state = "scheduled";
  candidate.scheduled_item_id = command.newItemId;
  workspace.itemOrderByDayId[command.dayId]!.splice(command.index, 0, command.newItemId);
  const order = workspace.itemOrderByDayId[command.dayId]!;
  const previous = command.index === 0 ? undefined : workspace.itemsById[order[command.index - 1]!];
  workspace.transportSegmentsById[`segment_before:${command.newItemId}`] = {
    id: `segment_before:${command.newItemId}`,
    dayId: command.dayId,
    destinationItemId: command.newItemId,
    ...(previous?.place_id === undefined &&
    workspace.daysById[command.dayId]?.start_place_id === undefined
      ? {}
      : { fromPlaceId: previous?.place_id ?? workspace.daysById[command.dayId]?.start_place_id }),
    ...(candidate.place_id === undefined ? {} : { toPlaceId: candidate.place_id }),
    mode: "custom",
    origin: "imported_unknown",
    locked: false,
    status: candidate.place_id === undefined ? "missing" : "stale",
    fileSource: undefined,
    fileStatus: "needs_update",
    extensions: {}
  };
  rebuildSegments(workspace, [command.dayId]);
}
function returnItemToCandidatePool(
  workspace: WorkspaceDocument,
  command: Extract<WorkspaceCommand, { type: "return-item-to-candidate-pool" }>
): void {
  const item = workspace.itemsById[command.itemId]!;
  remove(workspace.itemOrderByDayId[item.dayId]!, item.id);
  delete workspace.itemsById[item.id];
  delete workspace.transportSegmentsById[`segment_before:${item.id}`];
  if (item.origin_candidate_id !== undefined) {
    const candidate = workspace.candidatesById[item.origin_candidate_id]!;
    candidate.state = "available";
    candidate.title = item.title;
    candidate.priority = item.priority ?? candidate.priority;
    if (item.notes === undefined) delete candidate.notes;
    else candidate.notes = item.notes;
    delete candidate.scheduled_item_id;
    rebuildSegments(workspace, [item.dayId]);
    return;
  }
  workspace.candidatesById[command.newCandidateId!] = {
    id: command.newCandidateId!,
    title: item.title,
    type: itemTypeToCandidateType(item.type),
    ...(item.place_id === undefined ? {} : { place_id: item.place_id }),
    priority: item.priority ?? "normal",
    ...(item.expenseIds[0] === undefined ? {} : { estimatedExpenseId: item.expenseIds[0] }),
    ...(item.sources === undefined ? {} : { sources: item.sources }),
    ...(item.notes === undefined ? {} : { notes: item.notes }),
    ...(item.tags === undefined ? {} : { tags: item.tags }),
    ...(item.extensions === undefined ? {} : { extensions: item.extensions }),
    state: "available"
  };
  rebuildSegments(workspace, [item.dayId]);
}
function applySuggestion(
  segment: WorkspaceTransportSegment,
  suggestion: AppliedRouteValues,
  origin: "provider" | "manual"
): void {
  segment.mode = suggestion.mode;
  segment.durationMinutes = suggestion.durationMinutes;
  segment.distanceKm = suggestion.distanceKm;
  segment.providerId = suggestion.providerId;
  segment.calculatedAt = suggestion.calculatedAt;
  segment.fileSource = origin === "provider" ? "map" : "manual";
  segment.origin = segment.locked ? "manual_locked" : origin;
  segment.status = "current";
  segment.fileStatus = origin === "provider" ? "verified" : "manual_override";
}
function updateExpense(expense: Expense, changes: ExpenseChanges): void {
  if (changes.money !== undefined) expense.money = changes.money;
  if (changes.description === null) delete expense.description;
  else if (changes.description !== undefined) expense.description = changes.description;
  if (changes.booking_status === null) delete expense.booking_status;
  else if (changes.booking_status !== undefined) expense.booking_status = changes.booking_status;
}
function rebuildSegments(workspace: WorkspaceDocument, dayIds: readonly string[]): void {
  for (const dayId of new Set(dayIds)) {
    const order = workspace.itemOrderByDayId[dayId] ?? [];
    for (const [index, itemId] of order.entries()) {
      const segment = workspace.transportSegmentsById[`segment_before:${itemId}`];
      const item = workspace.itemsById[itemId];
      if (segment === undefined || item === undefined) continue;
      const previous = index === 0 ? undefined : workspace.itemsById[order[index - 1]!];
      const from =
        previous?.place_id ?? (index === 0 ? workspace.daysById[dayId]?.start_place_id : undefined);
      const to = item.place_id;
      if (segment.fromPlaceId !== from || segment.toPlaceId !== to || segment.dayId !== dayId) {
        segment.dayId = dayId;
        segment.fromPlaceId = from;
        segment.toPlaceId = to;
        segment.status = from === undefined || to === undefined ? "missing" : "stale";
        segment.fileStatus = "needs_update";
      }
    }
  }
}
function markPlaceRoutesStale(workspace: WorkspaceDocument, placeId: string): void {
  for (const segment of Object.values(workspace.transportSegmentsById)) {
    if (segment.fromPlaceId !== placeId && segment.toPlaceId !== placeId) continue;
    segment.status = "stale";
    segment.fileStatus = "needs_update";
  }
}
function hasCoordinateChanged(
  current: { latitude: number; longitude: number; crs?: string } | undefined,
  next: { latitude: number; longitude: number; crs?: string }
): boolean {
  return (
    current?.latitude !== next.latitude ||
    current?.longitude !== next.longitude ||
    current?.crs !== next.crs
  );
}
function setEditableItemField(
  item: WorkspaceItineraryItem,
  field: EditableItemField,
  value: string | undefined
): void {
  if (field === "title") item.title = value ?? "";
  else if (field === "notes") item.notes = value;
  else if (field === "priority") item.priority = value as WorkspaceItineraryItem["priority"];
  else if (field === "status") item.status = value as WorkspaceItineraryItem["status"];
  else item.protection = value as WorkspaceItineraryItem["protection"];
}
function isEditableValue(
  command: Extract<WorkspaceCommand, { type: "update-item-field" }>
): boolean {
  if (!EDITABLE_FIELDS.includes(command.field)) return false;
  if (command.field === "title")
    return typeof command.value === "string" && command.value.length > 0;
  if (command.value === undefined) return true;
  if (command.field === "priority")
    return ["must", "want", "normal", "backup", "exclude"].includes(command.value);
  if (command.field === "status")
    return ["planned", "confirmed", "completed", "skipped", "cancelled"].includes(command.value);
  if (command.field === "protection")
    return ["normal", "prefer_keep", "confirmed", "booked", "paid"].includes(command.value);
  return typeof command.value === "string";
}
function isValidAppliedRouteValues(values: unknown): values is AppliedRouteValues {
  if (typeof values !== "object" || values === null || Array.isArray(values)) return false;
  const record = values as Record<string, unknown>;
  if (
    Object.keys(record).some(
      (key) =>
        !["mode", "durationMinutes", "distanceKm", "providerId", "calculatedAt"].includes(key)
    )
  )
    return false;
  return (
    TRIPSPEC_TRANSPORT_MODES.includes(record["mode"] as TransportMode) &&
    (record["durationMinutes"] === undefined ||
      (Number.isInteger(record["durationMinutes"]) &&
        (record["durationMinutes"] as number) >= 0)) &&
    (record["distanceKm"] === undefined ||
      (Number.isFinite(record["distanceKm"]) && (record["distanceKm"] as number) >= 0)) &&
    (record["providerId"] === undefined || typeof record["providerId"] === "string") &&
    (record["calculatedAt"] === undefined || isTripSpecDateTime(record["calculatedAt"]))
  );
}
function isExpenseChanges(current: Expense, value: unknown): value is ExpenseChanges {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (
    keys.length === 0 ||
    keys.some((key) => !["money", "description", "booking_status"].includes(key))
  )
    return false;
  if (
    !(
      record["description"] === undefined ||
      record["description"] === null ||
      typeof record["description"] === "string"
    ) ||
    !(
      record["booking_status"] === undefined ||
      record["booking_status"] === null ||
      typeof record["booking_status"] === "string"
    )
  )
    return false;
  const candidate: Expense = {
    ...current,
    ...(record["money"] === undefined ? {} : { money: record["money"] as Money }),
    ...(record["description"] === null
      ? { description: undefined }
      : record["description"] === undefined
        ? {}
        : { description: record["description"] as string }),
    ...(record["booking_status"] === null
      ? { booking_status: undefined }
      : record["booking_status"] === undefined
        ? {}
        : { booking_status: record["booking_status"] as Expense["booking_status"] })
  };
  return isTripSpecExpense(candidate);
}
function areValidItemSources(
  workspace: WorkspaceDocument,
  itemId: string,
  sources: unknown
): sources is readonly Source[] {
  if (!Array.isArray(sources) || sources.some((source) => !isTripSpecSource(source))) return false;
  const sourceIds = sources.map((source) => source.id);
  if (new Set(sourceIds).size !== sourceIds.length) return false;
  const existingItemSourceIds = new Set(
    workspace.itemsById[itemId]?.sources?.map((source) => source.id) ?? []
  );
  return sourceIds.every(
    (sourceId) =>
      isTripSpecStableId(sourceId) &&
      (existingItemSourceIds.has(sourceId) || !workspaceHasStableId(workspace, sourceId))
  );
}
function validOrder(
  workspace: WorkspaceDocument,
  dayId: string,
  itemId: string,
  index: number,
  prefix: string
): CommandFailure | undefined {
  const order = workspace.itemOrderByDayId[dayId];
  return order === undefined ||
    !order.includes(itemId) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= order.length
    ? fail(prefix)
    : undefined;
}
function validInsert(
  workspace: WorkspaceDocument,
  dayId: string,
  index: number,
  prefix: string
): CommandFailure | undefined {
  const order = workspace.itemOrderByDayId[dayId];
  return order === undefined || !Number.isInteger(index) || index < 0 || index > order.length
    ? fail(prefix)
    : undefined;
}
function candidateTypeToItemType(type: CandidateItem["type"]): ItineraryItem["type"] {
  return type === "transport" ? "local_transport" : (type ?? "other");
}
function itemTypeToCandidateType(type: ItineraryItem["type"]): NonNullable<CandidateItem["type"]> {
  if (type === "intercity_transport" || type === "local_transport") return "transport";
  if (type === "free_time" || type === "note") return "other";
  return type;
}
function fail(prefix: string): CommandFailure {
  return {
    code: `${prefix}_PRECONDITION_FAILED`,
    messageKey: `workspace.command.${prefix.toLowerCase()}Precondition`
  };
}
function moveWithin(values: string[], id: string, targetIndex: number): void {
  remove(values, id);
  values.splice(targetIndex, 0, id);
}
function remove(values: string[], id: string): void {
  const index = values.indexOf(id);
  if (index >= 0) values.splice(index, 1);
}
function affectedIds(command: WorkspaceCommand, workspace: WorkspaceDocument): string[] {
  if (command.type === "apply-road-legs")
    return command.legs.map((leg) => "segment_before:" + leg.toItemId);
  if (command.type === "append-day") return [command.newDayId, "trip"];
  if (command.type === "add-place")
    return [command.newPlaceId, command.newId, ...(command.target ? [command.target.dayId] : [])];
  if (command.type === "reorder-item") return [command.dayId, command.itemId];
  if (command.type === "move-item-to-day") return [command.itemId, command.targetDayId];
  if (command.type === "schedule-candidate")
    return [
      command.candidateId,
      command.newItemId,
      command.dayId,
      ...(command.replace
        ? [
            command.replace.itemId,
            workspace.itemsById[command.replace.itemId]?.origin_candidate_id ??
              command.replace.newCandidateId
          ]
        : [])
    ];
  if (command.type === "return-item-to-candidate-pool") return [command.itemId];
  if (command.type === "confirm-place-match") return [command.placeId];
  if (command.type === "update-item-field") return [command.itemId];
  if (command.type === "update-item-time") return [command.itemId];
  if (command.type === "update-item-booking") return [command.itemId];
  if (command.type === "update-expense") return [command.expenseId];
  if (command.type === "update-item-sources")
    return [command.itemId, ...command.value.map((source) => source.id)];
  if (command.type === "update-trip-budget-target") return ["trip"];
  return [command.segmentId];
}
function failure(
  workspace: WorkspaceDocument,
  commandId: string,
  cause: CommandFailure,
  generatedIssues: TripIssue[] = []
): CommandResult {
  return {
    commandId,
    applied: false,
    next: workspace,
    patches: [],
    inversePatches: [],
    affectedEntityIds: [],
    generatedIssues,
    failure: cause
  };
}
