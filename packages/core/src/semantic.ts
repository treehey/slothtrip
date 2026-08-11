import type {
  AlternativeGroup,
  CandidateItem,
  Day,
  Expense,
  ItineraryItem,
  Place,
  Source,
  Transport,
  TripSpecDocument
} from "@slothtrip/schema";
import { escapeJsonPointerSegment, isJsonCompatible } from "@slothtrip/schema";
import { createTripIssue } from "./issues.js";
import type { IssueStage, TripIssue } from "./issues.js";
import { toWorkspaceDocument, type CandidatePreparationResult } from "./workspace.js";

interface EntityLocation {
  kind: string;
  path: string;
}

export function prepareWorkspaceCandidate(document: TripSpecDocument): CandidatePreparationResult {
  const issues = validateTripSpecSemantics(document);
  if (issues.some((issue) => issue.code === "DUPLICATE_STABLE_ID")) return { issues };
  const mapped = toWorkspaceDocument(document);
  return mapped.candidate === undefined
    ? { issues: [...issues, ...mapped.issues] }
    : { candidate: mapped.candidate, issues };
}

export function validateTripSpecSemantics(document: TripSpecDocument): TripIssue[] {
  const issues: TripIssue[] = [];
  const ids = new Map<string, EntityLocation>();
  const placeIds = new Set(document.places.map((place) => place.id));
  const dayIds = new Set(document.days.map((day) => day.id));
  const items = document.days.flatMap((day) => day.items);
  const itemIds = new Set(items.map((item) => item.id));
  const candidates = document.candidate_items ?? [];
  const candidateIds = new Set(candidates.map((candidate) => candidate.id));
  const travelerIds = new Set((document.travelers ?? []).map((traveler) => traveler.id));
  const alternativeGroups = document.alternative_groups ?? [];

  registerId(document.document_id, "document", "/document_id");
  registerId(document.trip.id, "trip", "/trip/id");
  document.travelers?.forEach((traveler, index) =>
    registerId(traveler.id, "traveler", `/travelers/${index}/id`)
  );
  document.places.forEach((place, index) => {
    registerId(place.id, "place", `/places/${index}/id`);
    place.sources?.forEach((source, sourceIndex) =>
      registerSource(source, `/places/${index}/sources/${sourceIndex}`)
    );
  });
  document.days.forEach((day, dayIndex) => {
    registerId(day.id, "day", `/days/${dayIndex}/id`);
    day.items.forEach((item, itemIndex) => {
      const itemPath = `/days/${dayIndex}/items/${itemIndex}`;
      registerId(item.id, "item", `${itemPath}/id`);
      item.expenses?.forEach((expense, expenseIndex) =>
        registerExpense(expense, `${itemPath}/expenses/${expenseIndex}`)
      );
      if (item.transport_from_previous?.expense !== undefined) {
        registerExpense(
          item.transport_from_previous.expense,
          `${itemPath}/transport_from_previous/expense`
        );
      }
      item.sources?.forEach((source, sourceIndex) =>
        registerSource(source, `${itemPath}/sources/${sourceIndex}`)
      );
    });
  });
  candidates.forEach((candidate, index) => {
    registerId(candidate.id, "candidate", `/candidate_items/${index}/id`);
    if (candidate.estimated_expense !== undefined) {
      registerExpense(candidate.estimated_expense, `/candidate_items/${index}/estimated_expense`);
    }
    candidate.sources?.forEach((source, sourceIndex) =>
      registerSource(source, `/candidate_items/${index}/sources/${sourceIndex}`)
    );
  });
  alternativeGroups.forEach((group, groupIndex) => {
    registerId(group.id, "alternative_group", `/alternative_groups/${groupIndex}/id`);
    group.options.forEach((option, optionIndex) =>
      registerId(
        option.id,
        "alternative_option",
        `/alternative_groups/${groupIndex}/options/${optionIndex}/id`
      )
    );
  });
  document.trip_expenses?.forEach((expense, index) =>
    registerExpense(expense, `/trip_expenses/${index}`)
  );

  document.days.forEach((day, dayIndex) =>
    validateDay(day, dayIndex, placeIds, candidateIds, travelerIds, issues)
  );
  candidates.forEach((candidate, index) =>
    validateCandidate(candidate, index, placeIds, itemIds, items, issues)
  );
  validateItemCandidateLinks(items, candidates, issues);
  alternativeGroups.forEach((group, index) =>
    validateAlternativeGroup(group, index, dayIds, candidateIds, issues)
  );
  document.places.forEach((place, index) => validatePlace(place, index, issues));
  validateTripDates(document, issues);
  validateBudgetPresence(document, issues);
  validateExtensions(document, issues);

  return issues;

  function registerId(id: string | undefined, kind: string, path: string): void {
    if (id === undefined) {
      return;
    }
    const existing = ids.get(id);
    if (existing !== undefined) {
      issues.push(
        createTripIssue({
          code: "DUPLICATE_STABLE_ID",
          severity: "error",
          stage: "semantic",
          messageKey: "import.semantic.duplicateStableId",
          documentPath: path,
          params: { id, firstPath: existing.path, firstKind: existing.kind, duplicateKind: kind }
        })
      );
      return;
    }
    ids.set(id, { kind, path });
  }

  function registerExpense(expense: Expense, path: string): void {
    registerId(expense.id, "expense", `${path}/id`);
    const ownerId = expense.owner_traveler_id;
    if (ownerId !== undefined && !travelerIds.has(ownerId)) {
      issues.push(invalidReference("traveler", ownerId, `${path}/owner_traveler_id`));
    }
  }

  function registerSource(source: Source, path: string): void {
    registerId(source.id, "source", `${path}/id`);
  }
}

function validateItemCandidateLinks(
  items: readonly ItineraryItem[],
  candidates: readonly CandidateItem[],
  issues: TripIssue[]
): void {
  const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  items.forEach((item) => {
    if (item.origin_candidate_id === undefined) {
      return;
    }
    const candidate = candidateById.get(item.origin_candidate_id);
    if (
      candidate !== undefined &&
      ((candidate.state ?? "available") !== "scheduled" || candidate.scheduled_item_id !== item.id)
    ) {
      issues.push(
        semanticIssue("CANDIDATE_LINK_MISMATCH", "import.semantic.candidateLinkMismatch", "/days", {
          candidateId: candidate.id,
          itemId: item.id
        })
      );
    }
  });
}

function validateDay(
  day: Day,
  dayIndex: number,
  placeIds: ReadonlySet<string>,
  candidateIds: ReadonlySet<string>,
  travelerIds: ReadonlySet<string>,
  issues: TripIssue[]
): void {
  const dayPath = `/days/${dayIndex}`;
  checkReference(day.start_place_id, placeIds, "place", `${dayPath}/start_place_id`, issues);
  checkReference(day.end_place_id, placeIds, "place", `${dayPath}/end_place_id`, issues);

  day.items.forEach((item, itemIndex) => {
    const itemPath = `${dayPath}/items/${itemIndex}`;
    checkReference(item.place_id, placeIds, "place", `${itemPath}/place_id`, issues, {
      dayId: day.id,
      itemId: item.id
    });
    if (item.origin_candidate_id !== undefined && !candidateIds.has(item.origin_candidate_id)) {
      issues.push(
        invalidReference("candidate", item.origin_candidate_id, `${itemPath}/origin_candidate_id`, {
          dayId: day.id,
          itemId: item.id
        })
      );
    }
    validateItemTime(item, day, itemPath, issues);
    validateTransport(item.transport_from_previous, day, item, itemPath, placeIds, issues);
    const bookingOwner = item.booking?.owner_traveler_id;
    if (bookingOwner !== undefined && !travelerIds.has(bookingOwner)) {
      issues.push(
        invalidReference("traveler", bookingOwner, `${itemPath}/booking/owner_traveler_id`, {
          dayId: day.id,
          itemId: item.id
        })
      );
    }
  });
}

function validateCandidate(
  candidate: CandidateItem,
  index: number,
  placeIds: ReadonlySet<string>,
  itemIds: ReadonlySet<string>,
  items: readonly ItineraryItem[],
  issues: TripIssue[]
): void {
  const path = `/candidate_items/${index}`;
  checkReference(candidate.place_id, placeIds, "place", `${path}/place_id`, issues);
  const state = candidate.state ?? "available";
  if (state === "scheduled") {
    if (candidate.scheduled_item_id === undefined) {
      issues.push(
        semanticIssue(
          "CANDIDATE_SCHEDULED_ITEM_REQUIRED",
          "import.semantic.candidateScheduledItemRequired",
          `${path}/scheduled_item_id`,
          { candidateId: candidate.id }
        )
      );
      return;
    }
    if (!itemIds.has(candidate.scheduled_item_id)) {
      issues.push(
        invalidReference("item", candidate.scheduled_item_id, `${path}/scheduled_item_id`)
      );
      return;
    }
    const item = items.find((entry) => entry.id === candidate.scheduled_item_id);
    if (item?.origin_candidate_id !== candidate.id) {
      issues.push(
        semanticIssue(
          "CANDIDATE_LINK_MISMATCH",
          "import.semantic.candidateLinkMismatch",
          `${path}/scheduled_item_id`,
          { candidateId: candidate.id, itemId: candidate.scheduled_item_id }
        )
      );
    }
  } else if (candidate.scheduled_item_id !== undefined) {
    issues.push(
      semanticIssue(
        "CANDIDATE_LINK_MISMATCH",
        "import.semantic.candidateLinkMismatch",
        `${path}/scheduled_item_id`,
        { candidateId: candidate.id, state }
      )
    );
  }
}

function validateAlternativeGroup(
  group: AlternativeGroup,
  index: number,
  dayIds: ReadonlySet<string>,
  candidateIds: ReadonlySet<string>,
  issues: TripIssue[]
): void {
  const path = `/alternative_groups/${index}`;
  checkReference(group.day_id, dayIds, "day", `${path}/day_id`, issues);
  const optionIds = new Set(group.options.map((option) => option.id));
  group.options.forEach((option, optionIndex) =>
    checkReference(
      option.candidate_item_id,
      candidateIds,
      "candidate",
      `${path}/options/${optionIndex}/candidate_item_id`,
      issues
    )
  );
  checkReference(
    group.selected_option_id,
    optionIds,
    "alternative_option",
    `${path}/selected_option_id`,
    issues
  );
}

function validatePlace(place: Place, index: number, issues: TripIssue[]): void {
  const path = `/places/${index}`;
  if (place.geo === undefined) {
    issues.push(
      createTripIssue({
        code: "PLACE_COORDINATE_MISSING",
        severity: "warning",
        stage: "place",
        messageKey: "import.place.coordinateMissing",
        documentPath: `${path}/geo`,
        placeId: place.id
      })
    );
  } else if ((place.geo.crs ?? "UNKNOWN") === "UNKNOWN") {
    issues.push(
      createTripIssue({
        code: "PLACE_CRS_UNKNOWN",
        severity: "warning",
        stage: "place",
        messageKey: "import.place.crsUnknown",
        documentPath: `${path}/geo/crs`,
        placeId: place.id
      })
    );
  }

  if (place.match_status === "needs_confirmation" || place.match_status === "unmatched") {
    issues.push(
      createTripIssue({
        code: "PLACE_CONFIRMATION_REQUIRED",
        severity: "error",
        stage: "place",
        messageKey: "import.place.confirmationRequired",
        documentPath: `${path}/match_status`,
        placeId: place.id,
        params: { matchStatus: place.match_status }
      })
    );
  }
  if (place.match_status === "confirmed" && place.match_source !== "manual") {
    issues.push(
      createTripIssue({
        code: "PLACE_CONFIRMATION_SOURCE_INVALID",
        severity: "error",
        stage: "place",
        messageKey: "import.place.confirmationSourceInvalid",
        documentPath: `${path}/match_source`,
        placeId: place.id
      })
    );
  }
}

function validateItemTime(
  item: ItineraryItem,
  day: Day,
  itemPath: string,
  issues: TripIssue[]
): void {
  if (item.time?.precision !== "range") {
    return;
  }
  const offset = item.time.end_day_offset ?? 0;
  if (offset > 1) {
    issues.push(
      createTripIssue({
        code: "END_DAY_OFFSET_UNSUPPORTED",
        severity: "error",
        stage: "semantic",
        messageKey: "import.semantic.endDayOffsetUnsupported",
        documentPath: `${itemPath}/time/end_day_offset`,
        dayId: day.id,
        itemId: item.id,
        params: { offset, maximum: 1 }
      })
    );
  }
  if (offset === 0 && item.time.end < item.time.start) {
    issues.push(
      createTripIssue({
        code: "OVERNIGHT_REQUIRES_CONFIRMATION",
        severity: "error",
        stage: "semantic",
        messageKey: "import.semantic.overnightRequiresConfirmation",
        documentPath: `${itemPath}/time/end_day_offset`,
        dayId: day.id,
        itemId: item.id,
        params: { start: item.time.start, end: item.time.end }
      })
    );
  }
}

function validateTransport(
  transport: Transport | undefined,
  day: Day,
  item: ItineraryItem,
  itemPath: string,
  placeIds: ReadonlySet<string>,
  issues: TripIssue[]
): void {
  if (transport === undefined) {
    return;
  }
  const path = `${itemPath}/transport_from_previous`;
  checkReference(transport.from_place_id, placeIds, "place", `${path}/from_place_id`, issues, {
    dayId: day.id,
    itemId: item.id,
    stage: "route"
  });
  checkReference(transport.to_place_id, placeIds, "place", `${path}/to_place_id`, issues, {
    dayId: day.id,
    itemId: item.id,
    stage: "route"
  });
  if (
    transport.from_place_id === undefined ||
    transport.to_place_id === undefined ||
    transport.status === "needs_update"
  ) {
    issues.push(
      createTripIssue({
        code: "ROUTE_VALIDATION_REQUIRED",
        severity: "warning",
        stage: "route",
        messageKey: "import.route.validationRequired",
        documentPath: path,
        dayId: day.id,
        itemId: item.id
      })
    );
  }
}

function validateTripDates(document: TripSpecDocument, issues: TripIssue[]): void {
  if (document.trip.end_date < document.trip.start_date) {
    issues.push(
      semanticIssue(
        "TRIP_DATE_RANGE_INVALID",
        "import.semantic.tripDateRangeInvalid",
        "/trip/end_date"
      )
    );
  }
  document.days.forEach((day, index) => {
    if (day.date < document.trip.start_date || day.date > document.trip.end_date) {
      issues.push(
        semanticIssue(
          "DAY_OUTSIDE_TRIP_RANGE",
          "import.semantic.dayOutsideTripRange",
          `/days/${index}/date`,
          {
            dayId: day.id,
            date: day.date
          }
        )
      );
    }
  });
}

function validateBudgetPresence(document: TripSpecDocument, issues: TripIssue[]): void {
  const hasItemExpense = document.days.some((day) =>
    day.items.some(
      (item) =>
        (item.expenses?.length ?? 0) > 0 || item.transport_from_previous?.expense !== undefined
    )
  );
  if (
    document.trip.budget_target === undefined &&
    (document.trip_expenses?.length ?? 0) === 0 &&
    !hasItemExpense
  ) {
    issues.push(
      createTripIssue({
        code: "BUDGET_MISSING",
        severity: "warning",
        stage: "budget",
        messageKey: "import.budget.missing",
        documentPath: "/trip/budget_target"
      })
    );
  }
}

function validateExtensions(document: TripSpecDocument, issues: TripIssue[]): void {
  visit(document, "");

  function visit(value: unknown, path: string): void {
    if (typeof value !== "object" || value === null) {
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((entry, index) => visit(entry, `${path}/${index}`));
      return;
    }
    for (const [key, entry] of Object.entries(value)) {
      const childPath = `${path}/${escapeJsonPointerSegment(key)}`;
      if (key === "extensions" && !isJsonCompatible(entry)) {
        issues.push(
          semanticIssue(
            "EXTENSIONS_NOT_JSON_SERIALIZABLE",
            "import.semantic.extensionsNotJsonSerializable",
            childPath
          )
        );
      } else {
        visit(entry, childPath);
      }
    }
  }
}

function checkReference(
  id: string | undefined,
  knownIds: ReadonlySet<string>,
  kind: string,
  path: string,
  issues: TripIssue[],
  context: {
    dayId?: string;
    itemId?: string;
    stage?: IssueStage;
  } = {}
): void {
  if (id !== undefined && !knownIds.has(id)) {
    issues.push(invalidReference(kind, id, path, context));
  }
}

function invalidReference(
  kind: string,
  id: string,
  documentPath: string,
  context: { dayId?: string; itemId?: string; stage?: IssueStage } = {}
): TripIssue {
  return createTripIssue({
    code: "INVALID_REFERENCE",
    severity: "error",
    stage: context.stage ?? "semantic",
    messageKey: "import.semantic.invalidReference",
    documentPath,
    params: { kind, id },
    ...(context.dayId === undefined ? {} : { dayId: context.dayId }),
    ...(context.itemId === undefined ? {} : { itemId: context.itemId })
  });
}

function semanticIssue(
  code: string,
  messageKey: string,
  documentPath: string,
  params?: Record<string, string | number>
): TripIssue {
  return createTripIssue({
    code,
    severity: "error",
    stage: "semantic",
    messageKey,
    documentPath,
    ...(params === undefined ? {} : { params })
  });
}
