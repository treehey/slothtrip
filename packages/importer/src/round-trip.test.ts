import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { exportTripSpec } from "@slothtrip/core";
import type { TripSpecDocument } from "@slothtrip/schema";
import { runImport } from "./pipeline.js";

const fixture = (path: string) =>
  new Uint8Array(readFileSync(resolve(process.cwd(), "packages/test-fixtures/fixtures", path)));

describe("M1 import to M2 export round-trip", () => {
  it("keeps the minimal document importable after Core export", async () => {
    const first = await runImport({
      fileName: "minimal.json",
      bytes: fixture("valid/minimal-1.1.0.json")
    });
    expect(first.normalizedCandidate).toBeDefined();
    const exported = exportTripSpec({
      workspace: first.normalizedCandidate!,
      baseDocument: first.originalDocument as TripSpecDocument,
      changed: false
    });
    expect(exported.status).toBe("exportable");
    const second = await runImport({
      fileName: "minimal.json",
      bytes: new TextEncoder().encode(exported.json!)
    });
    expect(second.status).not.toBe("blocked");
    expect(second.normalizedCandidate?.dayOrder).toEqual(first.normalizedCandidate?.dayOrder);
    expect(second.originalDocument).toEqual(exported.document);
  });

  it("preserves booking and protection through import and export", async () => {
    const first = await runImport({
      fileName: "booking.json",
      bytes: fixture("round-trip/booking-protection.json")
    });
    const candidate = first.normalizedCandidate!;
    const exported = exportTripSpec({
      workspace: candidate,
      baseDocument: first.originalDocument as TripSpecDocument,
      changed: false
    });
    expect(exported.status).toBe("exportable");
    expect(exported.document?.days[0]?.items[0]).toMatchObject({
      booking:
        candidate.itemsById[candidate.itemOrderByDayId[candidate.dayOrder[0]!]![0]!]!.booking,
      protection:
        candidate.itemsById[candidate.itemOrderByDayId[candidate.dayOrder[0]!]![0]!]!.protection
    });
    const second = await runImport({
      fileName: "booking.json",
      bytes: new TextEncoder().encode(exported.json!)
    });
    expect(second.status).not.toBe("blocked");
    expect(second.originalDocument).toEqual(exported.document);
  });

  it("keeps unknown extensions, stable IDs, and transport values through the domain", async () => {
    const first = await runImport({
      fileName: "extensions.json",
      bytes: fixture("round-trip/extensions.json")
    });
    const candidate = first.normalizedCandidate!;
    const exported = exportTripSpec({
      workspace: candidate,
      baseDocument: first.originalDocument as TripSpecDocument,
      changed: false
    });
    expect(exported.status).toBe("exportable");
    expect(exported.document?.extensions).toEqual(candidate.rootExtensions);
    expect(exported.document?.days.map((day) => day.id)).toEqual(candidate.dayOrder);
    const second = await runImport({
      fileName: "extensions.json",
      bytes: new TextEncoder().encode(exported.json!)
    });
    expect(second.status).not.toBe("blocked");
    expect(second.originalDocument).toEqual(exported.document);
  });

  it("round-trips the full domain fixture without losing linked or sourced fields", async () => {
    const first = await runImport({
      fileName: "qingyuan.json",
      bytes: fixture("valid/qingyuan-3d2n-1.1.0.json")
    });
    expect(first.status).not.toBe("blocked");
    const candidate = structuredClone(first.normalizedCandidate!);
    for (const place of Object.values(candidate.placesById)) {
      place.match_status = "confirmed";
      place.match_source = "manual";
    }
    expect(candidate.placesById.place_qingyuan_station?.geo).toMatchObject({
      crs: "WGS84",
      source: "provider"
    });
    expect(candidate.placesById.place_gulongxia?.sources).toHaveLength(1);
    expect(candidate.itemsById.item_gulongxia?.notes).toContain("换洗衣物");
    expect(candidate.expensesById.exp_ticket_gulong?.money.amount).toBe(108);
    expect(candidate.itemsById.item_gulongxia?.expenseIds).toEqual(["exp_ticket_gulong"]);
    expect(candidate.candidatesById.candidate_feilai_lake).toMatchObject({
      state: "scheduled",
      scheduled_item_id: "item_feilai_lake",
      estimatedExpenseId: "exp_candidate_feilai"
    });
    expect(candidate.itemsById.item_feilai_lake?.origin_candidate_id).toBe("candidate_feilai_lake");
    expect(candidate.transportSegmentsById["segment_before:item_gulongxia"]).toMatchObject({
      mode: "taxi",
      durationMinutes: 40,
      distanceKm: 28,
      origin: "ai",
      status: "stale"
    });
    const exported = exportTripSpec({
      workspace: candidate,
      baseDocument: first.originalDocument as TripSpecDocument,
      changed: false
    });
    expect(exported.status).toBe("exportable");
    expect(exported.document?.days[0]?.items[1]?.expenses?.[0]?.id).toBe("exp_ticket_gulong");
    expect(exported.document?.candidate_items?.[1]?.estimated_expense?.id).toBe(
      "exp_candidate_feilai"
    );
    const second = await runImport({
      fileName: "qingyuan.json",
      bytes: new TextEncoder().encode(exported.json!)
    });
    expect(second.status).not.toBe("blocked");
    expect(second.originalDocument).toEqual(exported.document);
    expect(second.normalizedCandidate?.itemsById.item_feilai_lake?.origin_candidate_id).toBe(
      "candidate_feilai_lake"
    );
  });
});
