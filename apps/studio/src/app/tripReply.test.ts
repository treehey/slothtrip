import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { createTripSpecValidator, type TripSpecDocument } from "@slothtrip/schema";
import { mapWorkspaceToTripSpec } from "@slothtrip/core";
import { createStudioRuntime } from "./createStudioRuntime.js";
import { tripPacket } from "./tripReply.js";

async function start() {
  const s = createStudioRuntime({ demo: true, demoCity: "chengdu" });
  await s.start();
  const current = () => s.getState().workspace.record!.domain;
  const packet = () => tripPacket(current())!.document;
  const preview = async (doc: TripSpecDocument) => {
    expect(
      (
        await s.dispatch({
          type: "import-content",
          tripReply: true,
          source: { kind: "paste", fileName: "pasted-trip.json", text: JSON.stringify(doc) }
        })
      ).status
    ).toBe("accepted");
    return s.getState().import.preview!;
  };
  const commit = (reviewed = false) => {
    const p = s.getState().import.preview!;
    return s.dispatch({
      type: "confirm-import",
      decision: {
        previewId: p.id,
        reviewed,
        acceptedRepairIds: p.repairs.map((r) => r.id),
        confirmedIssueIds: p.issues.filter((i) => i.status === "open").map((i) => i.id)
      }
    });
  };
  return { s, current, packet, preview, commit };
}
describe("TripSpec replies", () => {
  it("retains the official sample's paid hotel, budget, extensions, travelers and transport through a file reply", async () => {
    const { s, current, packet, commit, preview } = await start();
    await s.dispatch({ type: "open-example" });
    expect((await commit()).status).toBe("accepted");
    const original = mapWorkspaceToTripSpec(current()).document!;
    const response = packet();
    response.days[1]!.items[0]!.notes = "下午留白";
    await s.dispatch({
      type: "import-content",
      source: {
        kind: "file",
        request: {
          fileName: "answer.json",
          bytes: new TextEncoder().encode(JSON.stringify(response))
        }
      }
    });
    expect(s.getState().import.preview?.review?.changes).toEqual([
      { label: expect.stringContaining("备注变更"), risk: false }
    ]);
    expect((await commit()).status).toBe("accepted");
    const updated = mapWorkspaceToTripSpec(current()).document!;
    expect(updated).toEqual({
      ...original,
      days: response.days,
      revision: 2,
      updated_at: expect.any(String)
    });
    const dropped = packet();
    const hotel = dropped.days[0]!.items.find((i) => i.id === "item_hotel_checkin")!;
    delete hotel.booking;
    delete hotel.expenses;
    const checked = await preview(dropped);
    expect(checked.review?.changes).toContainEqual({
      label: expect.stringMatching(/预约.*费用/),
      risk: true
    });
    expect((await commit()).status).toBe("rejected");
    expect(mapWorkspaceToTripSpec(current()).document).toEqual(updated);
    s.dispose();
  });
  it("reviews by stable ID, preserves fields and rejects a risky edit without an explicit acknowledgement", async () => {
    const { s, current, packet, preview, commit } = await start();
    const before = current();
    const outgoing = packet();
    expect(createTripSpecValidator()(outgoing)).toBe(true);
    const first = outgoing.days[0]!.items[0]!;
    first.title = "杜甫草堂（东门）";
    outgoing.trip.budget_target = { currency: "CNY", amount: 1280 };
    const p = await preview(outgoing);
    expect(p.review?.changes.some((c) => c.label.includes("杜甫草堂") && c.risk)).toBe(true);
    expect((await commit()).status).toBe("rejected");
    expect(current()).toBe(before);
    expect((await commit(true)).status).toBe("accepted");
    const result = mapWorkspaceToTripSpec(current()).document!;
    expect(result.days[0]!.items[0]).toMatchObject({
      id: first.id,
      title: first.title,
      notes: "上午慢逛",
      priority: "must"
    });
    expect(result.trip.budget_target?.amount).toBe(1280);
    expect(result.extensions).toEqual(before.rootExtensions);
    expect(result.revision).toBe((before.meta.revision ?? 1) + 1);
    expect(s.getState().persistence.snapshots.length).toBeGreaterThan(0);
    s.dispose();
  });
  it("blocks the wrong trip, missing base, stale reply and changes made after preview", async () => {
    const { s, packet, current, preview, commit } = await start();
    const old = packet();
    for (const doc of [
      { ...old, trip: { ...old.trip, id: "trip_elsewhere" } },
      { ...old, extensions: {} }
    ]) {
      expect((await preview(doc)).review?.block).toBeTruthy();
      expect((await commit(true)).status).toBe("rejected");
    }
    const valid = packet();
    valid.days[0]!.items.reverse();
    const p = await preview(valid);
    expect(p.review?.changes.some((c) => c.label.includes("第 3 站"))).toBe(true);
    await s.dispatch({
      type: "update-item-field",
      itemId: old.days[0]!.items[0]!.id,
      field: "notes",
      value: "刚刚编辑"
    });
    expect((await commit(true)).status).toBe("rejected");
    expect((await preview(old)).review?.block).toContain("新版");
    expect((await commit(true)).status).toBe("rejected");
    expect(current().itemsById[old.days[0]!.items[0]!.id]?.notes).toBe("刚刚编辑");
    s.dispose();
  });
  it("invalidates the time of a reused route when the AI changes its endpoints", async () => {
    const { s, current, packet, preview } = await start();
    const doc = packet();
    const day = doc.days[0]!;
    const [first, second] = day.items;
    const from = doc.places.find((p) => p.id === first!.place_id)!.geo!;
    const to = doc.places.find((p) => p.id === second!.place_id)!.geo!;
    expect(
      (
        await s.dispatch({
          type: "apply-road-legs",
          dayId: day.id,
          legs: [
            {
              from,
              to,
              fromItemId: first!.id,
              toItemId: second!.id,
              suggestion: {
                mode: "walk",
                distanceKm: 3.2,
                durationMinutes: 43,
                providerId: "osrm-fossgis"
              }
            }
          ]
        })
      ).status
    ).toBe("accepted");
    const outgoing = packet();
    const route = outgoing.days[0]!.items;
    route.unshift(route.pop()!);
    route.splice(1, 2, route[2]!, route[1]!);
    const p = await preview(outgoing);
    expect(
      p.normalizedCandidate!.transportSegmentsById["segment_before:" + second!.id]
    ).toMatchObject({
      fromPlaceId: route[0]!.place_id,
      status: "stale",
      fileStatus: "needs_update"
    });
    expect(p.review?.changes.some((c) => c.risk && c.label.includes("交通需重新核对"))).toBe(true);
    expect(current().transportSegmentsById["segment_before:" + second!.id]?.status).toBe("current");
    s.dispose();
  });
});
