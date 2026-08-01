import { describe, expect, it } from "vitest";
import type { TripSpecDocument } from "@slothtrip/schema";
import { prepareWorkspaceCandidate, validateTripSpecSemantics } from "./semantic.js";

describe("core semantic validation", () => {
  it("blocks workspace indexing when stable IDs collide", () => {
    const document = baseDocument();
    document.places.push({ ...document.places[0]!, name: "Duplicate" });

    const result = prepareWorkspaceCandidate(document);

    expect(result.candidate).toBeUndefined();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "DUPLICATE_STABLE_ID", severity: "error" })
    );
  });

  it("validates expense owners and the P0 end-day offset", () => {
    const document = baseDocument();
    document.days[0]!.items[0]!.time = {
      precision: "range",
      start: "22:00",
      end: "23:00",
      end_day_offset: 2
    };
    document.days[0]!.items[0]!.expenses = [
      {
        id: "expense_invalid_owner",
        category: "other",
        money: { amount: 10, currency: "CNY" },
        owner_traveler_id: "traveler_missing"
      }
    ];

    const codes = validateTripSpecSemantics(document).map((issue) => issue.code);

    expect(codes).toContain("INVALID_REFERENCE");
    expect(codes).toContain("END_DAY_OFFSET_UNSUPPORTED");
    expect(document.days[0]!.items[0]!.time.end_day_offset).toBe(2);
  });

  it("maps a safe candidate to normalized workspace indexes", () => {
    const result = prepareWorkspaceCandidate(baseDocument());

    expect(result.candidate).toMatchObject({
      dayOrder: ["day_core"],
      itemOrderByDayId: { day_core: ["item_core"] },
      rootExtensions: { "com.slothtrip.test": { preserved: true } }
    });
    expect(result.candidate?.itemsById["item_core"]?.dayId).toBe("day_core");
    expect(result.candidate?.transportSegmentsById["segment_before:item_core"]).toMatchObject({
      id: "segment_before:item_core",
      dayId: "day_core",
      destinationItemId: "item_core",
      fromPlaceId: "place_core",
      toPlaceId: "place_core",
      mode: "walk",
      origin: "imported_unknown",
      locked: false,
      status: "needs_update",
      extensions: {}
    });
  });
});

function baseDocument(): TripSpecDocument {
  return {
    schema_version: "1.1.0",
    trip: {
      id: "trip_core",
      title: "Core fixture",
      start_date: "2026-08-15",
      end_date: "2026-08-15",
      default_currency: "CNY",
      budget_target: { amount: 100, currency: "CNY" }
    },
    travelers: [],
    places: [
      {
        id: "place_core",
        name: "Core place",
        geo: {
          latitude: 23,
          longitude: 113,
          crs: "WGS84",
          source: "manual",
          locked: true
        }
      }
    ],
    days: [
      {
        id: "day_core",
        date: "2026-08-15",
        items: [
          {
            id: "item_core",
            type: "other",
            title: "Core item",
            time: { precision: "unscheduled" },
            place_id: "place_core",
            transport_from_previous: {
              mode: "walk",
              from_place_id: "place_core",
              to_place_id: "place_core"
            }
          }
        ]
      }
    ],
    candidate_items: [],
    alternative_groups: [],
    trip_expenses: [],
    extensions: { "com.slothtrip.test": { preserved: true } }
  };
}
