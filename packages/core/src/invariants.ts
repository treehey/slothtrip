import { isJsonCompatible, isTripSpecStableId } from "@slothtrip/schema";
import { createTripIssue, type TripIssue } from "./issues.js";
import { collectWorkspaceStableIds } from "./stable-ids.js";
import type { WorkspaceDocument } from "./workspace.js";

/** The sole pure validation seam for a normalized WorkspaceDocument. */
export function validateWorkspaceInvariants(workspace: WorkspaceDocument): TripIssue[] {
  const issues: TripIssue[] = [];
  const stableIds = new Set<string>();
  const itemOwners = new Map<string, string>();
  const dayIds = new Set(workspace.dayOrder);
  validateExtensions(workspace, issues);
  for (const id of collectWorkspaceStableIds(workspace)) {
    if (!isTripSpecStableId(id)) issues.push(issue("STABLE_ID_INVALID", { id }));
    if (stableIds.has(id)) issues.push(issue("DUPLICATE_STABLE_ID", { id }));
    stableIds.add(id);
  }

  for (const dayId of workspace.dayOrder) {
    if (workspace.daysById[dayId] === undefined)
      issues.push(issue("DAY_ORDER_REFERENCE_INVALID", { dayId }));
    else if ([...workspace.dayOrder].filter((id) => id === dayId).length > 1)
      issues.push(issue("DAY_ORDER_DUPLICATE", { dayId }));
  }
  for (const day of Object.values(workspace.daysById)) {
    if (!dayIds.has(day.id)) issues.push(issue("DAY_ORDER_MISSING", { dayId: day.id }));
    if (workspace.itemOrderByDayId[day.id] === undefined)
      issues.push(issue("ITEM_ORDER_DAY_MISSING", { dayId: day.id }));
    if (day.start_place_id !== undefined && workspace.placesById[day.start_place_id] === undefined)
      issues.push(issue("DAY_PLACE_REFERENCE_INVALID", { dayId: day.id }));
    if (day.end_place_id !== undefined && workspace.placesById[day.end_place_id] === undefined)
      issues.push(issue("DAY_PLACE_REFERENCE_INVALID", { dayId: day.id }));
  }
  for (const [dayId, order] of Object.entries(workspace.itemOrderByDayId)) {
    if (workspace.daysById[dayId] === undefined)
      issues.push(issue("ITEM_ORDER_DAY_INVALID", { dayId }));
    const seen = new Set<string>();
    for (const itemId of order) {
      const item = workspace.itemsById[itemId];
      if (item === undefined) {
        issues.push(issue("ITEM_ORDER_REFERENCE_INVALID", { dayId, itemId }));
        continue;
      }
      if (seen.has(itemId)) issues.push(issue("ITEM_ORDER_DUPLICATE", { dayId, itemId }));
      if (itemOwners.has(itemId)) issues.push(issue("ITEM_MULTIPLE_DAY_OWNERS", { dayId, itemId }));
      if (item.dayId !== dayId)
        issues.push(issue("ITEM_DAY_OWNERSHIP_MISMATCH", { dayId, itemId }));
      seen.add(itemId);
      itemOwners.set(itemId, dayId);
    }
  }
  for (const item of Object.values(workspace.itemsById)) {
    if (!itemOwners.has(item.id))
      issues.push(issue("ITEM_ORDER_MISSING", { itemId: item.id, dayId: item.dayId }));
    if (workspace.daysById[item.dayId] === undefined)
      issues.push(issue("ITEM_DAY_REFERENCE_INVALID", { itemId: item.id, dayId: item.dayId }));
    if (item.place_id !== undefined && workspace.placesById[item.place_id] === undefined)
      issues.push(issue("ITEM_PLACE_REFERENCE_INVALID", { itemId: item.id }));
    if (item.origin_candidate_id !== undefined) {
      const candidate = workspace.candidatesById[item.origin_candidate_id];
      if (
        candidate === undefined ||
        candidate.state !== "scheduled" ||
        candidate.scheduled_item_id !== item.id
      )
        issues.push(issue("CANDIDATE_LINK_MISMATCH", { itemId: item.id }));
    }
    for (const expenseId of item.expenseIds) validateExpense(workspace, expenseId, issues);
  }
  for (const candidate of Object.values(workspace.candidatesById)) {
    const item =
      candidate.scheduled_item_id === undefined
        ? undefined
        : workspace.itemsById[candidate.scheduled_item_id];
    if (
      candidate.state === "scheduled"
        ? item === undefined || item.origin_candidate_id !== candidate.id
        : candidate.scheduled_item_id !== undefined
    )
      issues.push(issue("CANDIDATE_LINK_MISMATCH", { candidateId: candidate.id }));
    if (candidate.estimatedExpenseId !== undefined)
      validateExpense(workspace, candidate.estimatedExpenseId, issues);
  }
  for (const group of Object.values(workspace.alternativeGroupsById)) {
    if (group.day_id !== undefined && workspace.daysById[group.day_id] === undefined)
      issues.push(issue("ALTERNATIVE_GROUP_DAY_INVALID", { id: group.id }));
    for (const option of group.options)
      if (workspace.candidatesById[option.candidate_item_id] === undefined)
        issues.push(issue("ALTERNATIVE_GROUP_CANDIDATE_INVALID", { id: group.id }));
    if (
      group.selected_option_id !== undefined &&
      !group.options.some((option) => option.id === group.selected_option_id)
    )
      issues.push(issue("ALTERNATIVE_GROUP_SELECTION_INVALID", { id: group.id }));
  }
  for (const segment of Object.values(workspace.transportSegmentsById)) {
    if (segment.locked !== (segment.origin === "manual_locked"))
      issues.push(issue("TRANSPORT_LOCK_ORIGIN_MISMATCH", { itemId: segment.destinationItemId }));
    const item = workspace.itemsById[segment.destinationItemId];
    if (
      segment.id !== `segment_before:${segment.destinationItemId}` ||
      item === undefined ||
      item.dayId !== segment.dayId
    )
      issues.push(
        issue("TRANSPORT_SEGMENT_INVALID", {
          itemId: segment.destinationItemId,
          dayId: segment.dayId
        })
      );
    if (
      segment.fromPlaceId !== undefined &&
      workspace.placesById[segment.fromPlaceId] === undefined
    )
      issues.push(
        issue("TRANSPORT_PLACE_REFERENCE_INVALID", { itemId: segment.destinationItemId })
      );
    if (segment.toPlaceId !== undefined && workspace.placesById[segment.toPlaceId] === undefined)
      issues.push(
        issue("TRANSPORT_PLACE_REFERENCE_INVALID", { itemId: segment.destinationItemId })
      );
    if (segment.expenseId !== undefined) {
      const expense = workspace.expensesById[segment.expenseId];
      if (expense === undefined)
        issues.push(issue("EXPENSE_REFERENCE_INVALID", { id: segment.expenseId }));
      else validateExpense(workspace, expense.id, issues);
    }
  }
  for (const id of workspace.tripExpenseIds) {
    const expense = workspace.expensesById[id];
    if (expense === undefined) issues.push(issue("EXPENSE_REFERENCE_INVALID", { id }));
    else validateExpense(workspace, expense.id, issues);
  }
  return issues;
}

function validateExpense(workspace: WorkspaceDocument, id: string, issues: TripIssue[]): void {
  const expense = workspace.expensesById[id];
  if (expense === undefined) issues.push(issue("EXPENSE_REFERENCE_INVALID", { id }));
  else if (
    expense.owner_traveler_id !== undefined &&
    workspace.travelersById[expense.owner_traveler_id] === undefined
  )
    issues.push(issue("EXPENSE_OWNER_REFERENCE_INVALID", { id }));
}
function issue(code: string, params: Record<string, string>): TripIssue {
  return createTripIssue({
    code,
    severity: "error",
    stage: "semantic",
    messageKey: `workspace.invariant.${code.toLowerCase()}`,
    params,
    ...(params.dayId === undefined ? {} : { dayId: params.dayId }),
    ...(params.itemId === undefined ? {} : { itemId: params.itemId }),
    ...(params.placeId === undefined ? {} : { placeId: params.placeId })
  });
}

function validateExtensions(workspace: WorkspaceDocument, issues: TripIssue[]): void {
  const visited = new WeakSet<object>();
  if (!isJsonCompatible(workspace.rootExtensions))
    issues.push(issue("EXTENSIONS_NOT_JSON_COMPATIBLE", { id: "root" }));
  const visit = (value: unknown, location: string): void => {
    if (value === null || typeof value !== "object" || visited.has(value)) return;
    visited.add(value);
    const record = value as Record<string, unknown>;
    if (record.extensions !== undefined && !isJsonCompatible(record.extensions))
      issues.push(issue("EXTENSIONS_NOT_JSON_COMPATIBLE", { id: location }));
    for (const [key, child] of Object.entries(record)) {
      if (key !== "extensions") visit(child, `${location}/${key}`);
    }
  };
  visit(workspace, "root");
}
