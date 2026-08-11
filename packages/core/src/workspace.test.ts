import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { TripSpecDocument } from "@slothtrip/schema";
import {
  exportTripSpec,
  mapWorkspaceToTripSpec,
  selectCandidateGroups,
  selectDailyBudget,
  selectIssuesByDay,
  selectIssuesByEntity,
  selectMapMarkerModel,
  selectOrderedItemsForDay,
  selectPerPersonBudget,
  selectTotalBudget,
  toWorkspaceDocument,
  validateWorkspaceInvariants
} from "./index.js";

function workspaceFromDocument(input: ReturnType<typeof read>) {
  const result = toWorkspaceDocument(input);
  if (result.candidate === undefined) throw new Error("Expected mappable fixture.");
  return result.candidate;
}

function tripSpecFromWorkspace(workspace: Parameters<typeof mapWorkspaceToTripSpec>[0]) {
  const result = mapWorkspaceToTripSpec(workspace);
  if (result.document === undefined) throw new Error("Expected mappable workspace.");
  return result.document;
}

const read = (path: string) =>
  JSON.parse(readFileSync(resolve(process.cwd(), path), "utf8")) as TripSpecDocument;

describe("Workspace mapper and export", () => {
  it("round-trips a fixture without mutating the DTO or losing protected data", () => {
    const document = read("packages/test-fixtures/fixtures/round-trip/booking-protection.json");
    const before = structuredClone(document);
    const workspace = workspaceFromDocument(document);
    const roundTrip = tripSpecFromWorkspace(workspace);
    expect(document).toEqual(before);
    expect(roundTrip.days.map((day) => day.items.map((item) => item.id))).toEqual(
      document.days.map((day) => day.items.map((item) => item.id))
    );
    expect(roundTrip.days[0]?.items[0]?.booking).toEqual(document.days[0]?.items[0]?.booking);
    expect(roundTrip.days[0]?.items[0]?.protection).toEqual(document.days[0]?.items[0]?.protection);
    expect(validateWorkspaceInvariants(workspace)).toEqual([]);
  });

  it("isolates both Workspace and exported DTO objects from the source document", () => {
    const document = read("packages/test-fixtures/fixtures/valid/qingyuan-3d2n-1.1.0.json");
    const before = structuredClone(document);
    const workspace = workspaceFromDocument(document);
    workspace.trip.title = "Workspace title";
    workspace.travelersById.traveler_tree!.display_name = "Workspace traveler";
    workspace.placesById.place_gulongxia!.sources![0]!.title = "Workspace source";
    workspace.itemsById.item_gulongxia!.booking!.note = "Workspace booking";
    workspace.itemsById.item_gulongxia!.time = { precision: "unscheduled" };
    workspace.expensesById.exp_ticket_gulong!.money.amount = 999;
    expect(document).toEqual(before);

    const exported = tripSpecFromWorkspace(workspace);
    exported.trip.title = "External title";
    exported.places[1]!.sources![0]!.title = "External source";
    exported.days[0]!.items[1]!.booking!.note = "External booking";
    expect(workspace.trip.title).toBe("Workspace title");
    expect(workspace.placesById.place_gulongxia!.sources![0]!.title).toBe("Workspace source");
    expect(workspace.itemsById.item_gulongxia!.booking!.note).toBe("Workspace booking");
  });

  it("exports a changed document with one revision increment and no input mutation", () => {
    const document = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    const workspace = workspaceFromDocument(document);
    const result = exportTripSpec({
      workspace,
      baseDocument: document,
      changed: true,
      now: () => "2026-08-02T00:00:00.000Z"
    });
    expect(result.status).toBe("exportable");
    expect(result.document?.revision).toBe((document.revision ?? 1) + 1);
    expect(result.document?.updated_at).toBe("2026-08-02T00:00:00.000Z");
    expect(document.updated_at).not.toBe("2026-08-02T00:00:00.000Z");
    expect(result.json).toContain('"schema_version": "1.1.0"');
  });

  it("validates final export metadata and structures finalization failures", () => {
    const document = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    const workspace = workspaceFromDocument(document);
    const invalidDate = exportTripSpec({
      workspace,
      baseDocument: document,
      changed: true,
      now: () => "not-a-date"
    });
    expect(invalidDate).toMatchObject({
      status: "blocked",
      issues: [expect.objectContaining({ code: "SCHEMA_FORMAT" })]
    });

    const thrown = exportTripSpec({
      workspace,
      baseDocument: document,
      changed: true,
      now: () => {
        throw new Error("clock unavailable");
      }
    });
    expect(thrown).toMatchObject({
      status: "blocked",
      issues: [expect.objectContaining({ code: "EXPORT_FINALIZATION_FAILED" })]
    });
  });

  it("derives item order and currency-safe budgets from normalized expense references", () => {
    const workspace = workspaceFromDocument(
      read("packages/test-fixtures/fixtures/valid/qingyuan-3d2n-1.1.0.json")
    );
    const dayId = workspace.dayOrder[0]!;
    expect(selectOrderedItemsForDay(workspace, dayId).map((item) => item.id)).toEqual(
      workspace.itemOrderByDayId[dayId]
    );
    expect(selectDailyBudget(workspace, dayId).total).toBeGreaterThanOrEqual(0);
    expect(selectTotalBudget(workspace)).toMatchObject({
      currency: "CNY",
      total: 3032,
      byCurrency: { CNY: 3032 },
      unresolvedExpenseIds: []
    });
    expect(selectPerPersonBudget(workspace)).toMatchObject({
      total: 758,
      byCurrency: { CNY: 758 }
    });
    expect(selectTotalBudget(workspace).byCurrency.CNY).not.toBe(1736);
    workspace.expensesById.exp_ticket_gulong!.money.currency = "USD";
    expect(selectTotalBudget(workspace)).toMatchObject({
      currency: "CNY",
      total: 2600,
      byCurrency: { CNY: 2600, USD: 432 }
    });
    workspace.expensesById.exp_ticket_gulong!.money.currency = "CNY";
    workspace.expensesById.exp_ticket_gulong!.money.amount = 109;
    expect(tripSpecFromWorkspace(workspace).days[0]?.items[1]?.expenses?.[0]?.money.amount).toBe(
      109
    );
  });

  it("reports order, reference, and candidate-link invariant failures structurally", () => {
    const workspace = workspaceFromDocument(
      read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json")
    );
    workspace.dayOrder.push(workspace.dayOrder[0]!);
    workspace.candidatesById["candidate_bad"] = {
      id: "candidate_bad",
      title: "Bad",
      priority: "normal",
      state: "scheduled",
      scheduled_item_id: "missing_item"
    };
    const codes = validateWorkspaceInvariants(workspace).map((issue) => issue.code);
    expect(codes).toContain("DAY_ORDER_DUPLICATE");
    expect(codes).toContain("CANDIDATE_LINK_MISMATCH");
    const issues = validateWorkspaceInvariants(workspace);
    expect(selectIssuesByDay(issues)[workspace.dayOrder[0]!]).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "DAY_ORDER_DUPLICATE" })])
    );
    expect(selectIssuesByEntity(issues).candidate_bad).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "CANDIDATE_LINK_MISMATCH" })])
    );
  });

  it("normalizes locked transport values to manual_locked", () => {
    const document = read("packages/test-fixtures/fixtures/valid/qingyuan-3d2n-1.1.0.json");
    document.days[0]!.items[1]!.transport_from_previous = {
      mode: "walk",
      source: "map",
      locked: true
    };
    const workspace = workspaceFromDocument(document);
    expect(workspace.transportSegmentsById["segment_before:item_gulongxia"]).toMatchObject({
      locked: true,
      origin: "manual_locked",
      fileSource: "map"
    });
    expect(validateWorkspaceInvariants(workspace)).toEqual([]);
    const roundTrip = tripSpecFromWorkspace(workspace);
    expect(roundTrip.days[0]?.items[1]?.transport_from_previous).toMatchObject({
      source: "map",
      locked: true
    });
    expect(
      workspaceFromDocument(roundTrip).transportSegmentsById["segment_before:item_gulongxia"]
    ).toMatchObject({ origin: "manual_locked", fileSource: "map" });
  });

  it("rejects duplicate DTO stable IDs without silently overwriting an entity", () => {
    const document = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    document.places = [{ id: document.trip.id, name: "Collision" }];
    const result = toWorkspaceDocument(document);
    expect(result.candidate).toBeUndefined();
    expect(result.issues).toContainEqual(expect.objectContaining({ code: "DUPLICATE_STABLE_ID" }));

    const documentCollision = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    documentCollision.document_id = documentCollision.trip.id;
    expect(toWorkspaceDocument(documentCollision).issues).toContainEqual(
      expect.objectContaining({ code: "DUPLICATE_STABLE_ID" })
    );
  });

  it("includes nested Source and AlternativeOption identities in duplicate checks", () => {
    const sourceCollision = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    sourceCollision.candidate_items = [
      {
        id: "candidate_nested_ids",
        title: "Nested IDs",
        priority: "want",
        sources: [{ id: sourceCollision.trip.id, platform: "other" }]
      }
    ];
    const sourceResult = toWorkspaceDocument(sourceCollision);
    expect(sourceResult.candidate).toBeUndefined();
    expect(sourceResult.issues).toContainEqual(
      expect.objectContaining({ code: "DUPLICATE_STABLE_ID" })
    );

    const optionCollision = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    optionCollision.candidate_items = [
      { id: "candidate_option", title: "Option", priority: "want" }
    ];
    optionCollision.alternative_groups = [
      {
        id: "group_option",
        title: "Group",
        options: [{ id: optionCollision.trip.id, candidate_item_id: "candidate_option" }]
      }
    ];
    const optionResult = toWorkspaceDocument(optionCollision);
    expect(optionResult.candidate).toBeUndefined();
    expect(optionResult.issues).toContainEqual(
      expect.objectContaining({ code: "DUPLICATE_STABLE_ID" })
    );
  });

  it("reports reverse mapping failures without throwing through the public mapper", () => {
    const workspace = workspaceFromDocument(
      read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json")
    );
    delete workspace.daysById[workspace.dayOrder[0]!];

    const result = mapWorkspaceToTripSpec(workspace);
    expect(result.document).toBeUndefined();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "WORKSPACE_MAPPING_FAILED" })
    );
  });

  it("blocks invalid workspaces without changing the base revision and keeps unchanged exports stable", () => {
    const document = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    const workspace = workspaceFromDocument(document);
    const unchanged = exportTripSpec({ workspace, baseDocument: document, changed: false });
    expect(unchanged.status).toBe("exportable");
    expect(unchanged.revision).toBeUndefined();
    expect(unchanged.document?.updated_at).toBeUndefined();
    workspace.dayOrder.push(workspace.dayOrder[0]!);
    const blocked = exportTripSpec({ workspace, baseDocument: document, changed: true });
    expect(blocked.status).toBe("blocked");
    expect(document.revision).toBeUndefined();
  });

  it("blocks an export when any extension is not JSON-compatible", () => {
    const document = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    const workspace = workspaceFromDocument(document);
    workspace.rootExtensions = {
      invalid: new Date("2026-01-01T00:00:00.000Z") as unknown as never
    };
    const result = exportTripSpec({ workspace, baseDocument: document, changed: true });
    expect(result.status).toBe("blocked");
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "EXTENSIONS_NOT_JSON_COMPATIBLE" })
    );
  });

  it("blocks non-JSON extensions nested in item, transport, and expense values", () => {
    const document = read("packages/test-fixtures/fixtures/valid/qingyuan-3d2n-1.1.0.json");
    const workspace = workspaceFromDocument(document);
    const item = workspace.itemsById.item_gulongxia!;
    item.extensions = {
      invalid: new Date("2026-01-01T00:00:00.000Z") as unknown as never
    };
    workspace.transportSegmentsById["segment_before:item_gulongxia"]!.extensions = {
      invalid: new Date("2026-01-01T00:00:00.000Z") as unknown as never
    };
    workspace.expensesById.exp_ticket_gulong!.extensions = {
      invalid: new Date("2026-01-01T00:00:00.000Z") as unknown as never
    };
    const result = exportTripSpec({ workspace, baseDocument: document, changed: true });
    expect(result.status).toBe("blocked");
    expect(
      result.issues.filter((issue) => issue.code === "EXTENSIONS_NOT_JSON_COMPATIBLE")
    ).toHaveLength(3);
  });

  it("classifies available candidates and keeps excluded candidates visible", () => {
    const workspace = workspaceFromDocument(
      read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json")
    );
    workspace.candidatesById.candidate_available = {
      id: "candidate_available",
      title: "Ungrouped",
      priority: "must",
      state: "available"
    };
    workspace.candidatesById.candidate_scheduled = {
      id: "candidate_scheduled",
      title: "Scheduled",
      priority: "must",
      state: "scheduled",
      scheduled_item_id: "item_1"
    };
    workspace.candidatesById.candidate_excluded = {
      id: "candidate_excluded",
      title: "Excluded",
      priority: "must",
      state: "excluded"
    };
    workspace.alternativeGroupsById.group_candidates = {
      id: "group_candidates",
      title: "Candidates",
      options: [
        { id: "option_available", candidate_item_id: "candidate_available" },
        { id: "option_scheduled", candidate_item_id: "candidate_scheduled" }
      ]
    };
    expect(selectCandidateGroups(workspace)).toContainEqual(
      expect.objectContaining({
        id: "alternative:group_candidates",
        candidates: [expect.objectContaining({ id: "candidate_available" })]
      })
    );
    expect(selectCandidateGroups(workspace).flatMap((group) => group.candidates)).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "candidate_scheduled" })])
    );
    expect(selectCandidateGroups(workspace)).toContainEqual(
      expect.objectContaining({
        id: "state:excluded",
        kind: "excluded",
        candidates: [expect.objectContaining({ id: "candidate_excluded" })]
      })
    );
  });

  it("builds map markers for itinerary items and unscheduled candidate places", () => {
    const document = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    document.places = [
      {
        id: "place_marker",
        name: "Marker",
        geo: { latitude: 23.1, longitude: 113.2, crs: "WGS84" }
      }
    ];
    document.days[0]!.items = [
      {
        id: "item_marker",
        title: "Scheduled marker",
        type: "attraction",
        time: { precision: "unscheduled" },
        place_id: "place_marker"
      }
    ];
    document.candidate_items = [
      {
        id: "candidate_marker",
        title: "Candidate marker",
        priority: "want",
        place_id: "place_marker"
      },
      {
        id: "candidate_scheduled_marker",
        title: "Already scheduled",
        priority: "want",
        state: "scheduled",
        scheduled_item_id: "item_marker"
      }
    ];
    document.days[0]!.items[0]!.origin_candidate_id = "candidate_scheduled_marker";
    const workspace = workspaceFromDocument(document);

    expect(selectMapMarkerModel(workspace)).toEqual([
      {
        kind: "item",
        itemId: "item_marker",
        dayId: "day_minimal",
        placeId: "place_marker",
        latitude: 23.1,
        longitude: 113.2,
        crs: "WGS84"
      },
      {
        kind: "candidate",
        candidateId: "candidate_marker",
        state: "available",
        priority: "want",
        placeId: "place_marker",
        latitude: 23.1,
        longitude: 113.2,
        crs: "WGS84"
      }
    ]);
  });

  it("round-trips valid explicit transport endpoints without normalizing them", () => {
    const document = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    document.places = ["place_a", "place_b", "place_explicit"].map((id, index) => ({
      id,
      name: id,
      geo: {
        latitude: 23 + index / 10,
        longitude: 113 + index / 10,
        crs: "WGS84" as const,
        source: "manual" as const
      },
      match_status: "confirmed" as const,
      match_source: "manual" as const
    }));
    document.days[0]!.items = [
      {
        id: "item_a",
        title: "Previous item",
        type: "attraction",
        time: { precision: "unscheduled" },
        place_id: "place_a"
      },
      {
        id: "item_b",
        title: "Destination item",
        type: "attraction",
        time: { precision: "unscheduled" },
        place_id: "place_b",
        transport_from_previous: {
          mode: "walk",
          from_place_id: "place_explicit",
          to_place_id: "place_explicit",
          source: "manual",
          status: "manual_override"
        }
      }
    ];
    const workspace = workspaceFromDocument(document);

    expect(validateWorkspaceInvariants(workspace)).toEqual([]);
    const result = exportTripSpec({ workspace, baseDocument: document, changed: false });
    expect(result.status).toBe("exportable");
    expect(result.document?.days[0]?.items[1]?.transport_from_previous).toMatchObject({
      from_place_id: "place_explicit",
      to_place_id: "place_explicit"
    });
  });

  it("normalizes an omitted candidate state as available", () => {
    const document = read("packages/test-fixtures/fixtures/valid/minimal-1.1.0.json");
    document.candidate_items = [{ id: "candidate_default", title: "Default", priority: "want" }];
    const workspace = workspaceFromDocument(document);

    expect(workspace.candidatesById.candidate_default?.state).toBe("available");
    expect(selectCandidateGroups(workspace)).toContainEqual(
      expect.objectContaining({
        id: "priority:want",
        candidates: [expect.objectContaining({ id: "candidate_default" })]
      })
    );
    expect(tripSpecFromWorkspace(workspace).candidate_items?.[0]?.state).toBe("available");
  });
});
