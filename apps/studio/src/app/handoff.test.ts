import { describe, expect, it } from "vitest";
import { compileOutline, runStructuredImport } from "@slothtrip/importer";
import {
  carryOverWorkspaceDetails,
  diffItinerary,
  extractOutlineLines,
  hasReusableDetails
} from "./handoff.js";
import example from "../../../../examples/qingyuan-3d2n.v1.1.0.sample.json";

describe("AI 继续调整往返辅助", () => {
  it("extracts valid route lines when conversational prose has no code fence", () => {
    const raw = [
      "好的，已经帮你把行程调得更顺路了：",
      "标题：成都慢游",
      "城市：成都",
      "第1天：*杜甫草堂 → 人民公园",
      "希望这份安排合你心意！"
    ].join("\n");
    const extracted = extractOutlineLines(raw);
    expect(extracted).toEqual({
      text: "标题：成都慢游\n城市：成都\n第1天：*杜甫草堂 → 人民公园",
      dropped: 2
    });
    expect(compileOutline(extracted!.text, "2027-05-01").ok).toBe(true);
    expect(extractOutlineLines("标题：成都\n第1天：人民公园")).toBeUndefined();
  });

  it("carries over verified coordinates, schedule details and trip budget without cross-city collision", async () => {
    const baseImport = await runStructuredImport({
      fileName: "qingyuan.json",
      bytes: new TextEncoder().encode(JSON.stringify(example))
    });
    const current = baseImport.normalizedCandidate!;
    // 模拟用户在工作区手动确认并补充了「古龙峡」坐标与预约状态
    const placeId = Object.values(current.itemsById).find(
      (i) => i.title === "古龙峡漂流"
    )!.place_id!;
    current.placesById[placeId] = {
      ...current.placesById[placeId]!,
      city: "清远",
      geo: { crs: "WGS84", latitude: 23.77, longitude: 113.02, source: "manual" },
      match_status: "confirmed",
      match_source: "manual"
    };
    const itemId = Object.values(current.itemsById).find((i) => i.title === "古龙峡漂流")!.id;
    current.itemsById[itemId] = {
      ...current.itemsById[itemId]!,
      booking: { ...current.itemsById[itemId]!.booking, status: "booked", required: true },
      protection: "confirmed"
    };

    expect(hasReusableDetails(current)).toBe(true);

    // AI 返回重排后的新版路线，另外第 2 天有一个不同城市（成都）的同名地点测试防串台
    const compiled = compileOutline(
      [
        "标题：清远与成都",
        "城市：清远",
        "第1天：古龙峡漂流 → 顺路新茶馆",
        "城市：成都",
        "第2天：古龙峡漂流"
      ].join("\n"),
      current.trip.start_date
    );
    if (!compiled.ok) throw new Error(compiled.error);

    const summary = carryOverWorkspaceDetails(compiled.document, current);
    expect(summary.matchedStops).toBe(1);
    expect(summary.keptCoords).toBe(1);
    expect(summary.keptDetails).toBe(1);
    expect(summary.keptTripSettings).toBe(true);

    // 经完整导入流程验证继承后的文档。
    const reimported = await runStructuredImport({
      fileName: "updated.json",
      bytes: new TextEncoder().encode(JSON.stringify(compiled.document))
    });
    expect(reimported.status).not.toBe("blocked");
    expect(reimported.summary.errorCount).toBe(0);

    const next = reimported.normalizedCandidate!;
    expect(next.trip.budget_target).toEqual(current.trip.budget_target);
    expect(next.trip.traveler_count).toBe(current.trip.traveler_count);
    expect(Object.keys(next.travelersById).length).toBe(Object.keys(current.travelersById).length);

    const day1Stop = Object.values(next.itemsById).find(
      (i) => i.dayId === next.dayOrder[0] && i.title === "古龙峡漂流"
    )!;
    expect(day1Stop.time).toEqual(current.itemsById[itemId]!.time);
    expect(day1Stop.booking).toMatchObject({
      status: "booked",
      owner_traveler_id: "traveler_tree"
    });
    expect(day1Stop.protection).toBe("confirmed");
    expect(next.placesById[day1Stop.place_id!]?.geo?.latitude).toBe(23.77);

    // 成都的同名地点绝不串用清远的坐标或预约
    const day2Stop = Object.values(next.itemsById).find((i) => i.dayId === next.dayOrder[1])!;
    expect(next.placesById[day2Stop.place_id!]?.geo).toBeUndefined();
    expect(day2Stop.time.precision).toBe("unscheduled");

    const diff = diffItinerary(current, next);
    expect(diff.added).toContain("顺路新茶馆");
    expect(diff.removed.length).toBeGreaterThan(0);
    expect(diff.keptScheduledCount).toBe(1);
  });

  it("keeps booking and expense ownership when an imported traveler ID collides with a new day", async () => {
    const base = compileOutline("第1天：博物馆", "2027-05-01");
    const revised = compileOutline("第1天：博物馆\n第2天：留白", "2027-05-01");
    if (!base.ok || !revised.ok) throw new Error("Invalid outline");
    base.document.travelers = [{ id: "day_2", display_name: "旅客甲" }];
    const stop = base.document.days[0]!.items[0]!;
    stop.booking = { status: "booked", owner_traveler_id: "day_2" };
    stop.expenses = [
      {
        id: "ticket",
        category: "ticket_activity",
        money: { amount: 80, currency: "CNY" },
        owner_traveler_id: "day_2"
      }
    ];
    const preview = await runStructuredImport({
      fileName: "base.json",
      bytes: new TextEncoder().encode(JSON.stringify(base.document))
    });
    carryOverWorkspaceDetails(revised.document, preview.normalizedCandidate!);
    const owner = revised.document.travelers![0]!.id;
    const updated = revised.document.days[0]!.items[0]!;
    expect(owner).not.toBe("day_2");
    expect(updated.booking?.owner_traveler_id).toBe(owner);
    expect(updated.expenses?.[0]?.owner_traveler_id).toBe(owner);
  });
});
