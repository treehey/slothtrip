import { describe, expect, it } from "vitest";
import { compileOutline, runStructuredImport } from "./index.js";

describe("攻略路线", () => {
  it("understands city changes and Markdown from external assistants", () => {
    const draft = compileOutline(
      "**标题：关西三日**\n城市：京都\n- **Day 1**：*清水寺 → 八坂神社【傍晚】\n城市：大阪\nD2：大阪城公园 -> 道顿堀\n备选：心斋桥",
      "2027-05-01"
    );
    if (!draft.ok) throw new Error(draft.error);
    expect(draft.document.places.map((p) => p.city)).toEqual([
      "京都",
      "京都",
      "大阪",
      "大阪",
      "大阪"
    ]);
    expect(draft.document.days[0]?.items[0]?.priority).toBe("must");
    expect(draft.document.days[0]?.items[1]?.notes).toBe("傍晚");
    expect(compileOutline("城市：\n第1天：甲", "2027-05-01").ok).toBe(false);
  });
  it("retains explicitly labelled coordinates without confirming them or guessing a CRS", () => {
    const r = compileOutline(
      "第1天：*甲 @GCJ02(30.1,120.3)【慢走】 → 乙 @WGS84(-10,0)",
      "2027-01-20"
    );
    if (!r.ok) throw new Error(r.error);
    expect(r.document.places[0]).toEqual({
      id: "place_1",
      name: "甲",
      geo: { latitude: 30.1, longitude: 120.3, source: "imported", crs: "GCJ02" }
    });
    expect(compileOutline("第1天：甲 @WGS84(120,30)", "2027-01-20").ok).toBe(false);
  });
  it("takes a short AI response through the real preview without inventing facts", async () => {
    const result = compileOutline(
      "```text\n标题：沿湖慢游\n第 1 天：*湖滨【去看晚霞】 → 音乐喷泉\nDay 2: 茶园 -> 寺庙\n备选：小吃街【雨天去】\n```",
      "2028-02-28"
    );
    if (!result.ok) throw new Error(result.error);
    const doc = result.document;
    expect(doc.trip).toMatchObject({ title: "沿湖慢游", end_date: "2028-02-29" });
    expect(doc.days[0]?.items[0]).toMatchObject({
      title: "湖滨",
      priority: "must",
      notes: "去看晚霞",
      time: { precision: "unscheduled" }
    });
    expect(doc.candidate_items?.[0]).toMatchObject({ title: "小吃街", notes: "雨天去" });
    expect(doc.places).toHaveLength(5);
    expect(doc.places.every((p) => !p.geo && !p.match_status)).toBe(true);
    const preview = await runStructuredImport({
      fileName: "outline.json",
      bytes: new TextEncoder().encode(JSON.stringify(doc))
    });
    expect(preview.status).not.toBe("blocked");
    expect(preview.repairs).toEqual([]);
    expect(preview.summary.itemCount).toBe(4);
    expect(preview.summary.errorCount).toBe(0);
  });
  it("accepts a day per line, including a free day", () => {
    const r = compileOutline("公园 → 书店\n第2天：留白\n第3天：剧院", "2027-12-31");
    if (!r.ok) throw new Error(r.error);
    expect(r.document.days.map((d) => [d.date, d.items.length])).toEqual([
      ["2027-12-31", 2],
      ["2028-01-01", 0],
      ["2028-01-02", 1]
    ]);
  });
  it.each([
    "第2天：海滩",
    "第1天：公园 → ",
    "第1天：湖边【未闭合",
    "备选：酒店",
    "标题：海边\n下面是行程",
    "第1天：甲\n第1天：乙",
    "第1天： → 甲",
    "第1天：*",
    "第1天：甲\n备注：小心",
    "第1天：甲\n```"
  ])("flags invalid rows without discarding them: %s", (text) => {
    expect(compileOutline(text, "2027-01-01").ok).toBe(false);
  });
  it("checks date rollover and outline length", () => {
    expect(compileOutline("第1天：公园", "2027-02-29").ok).toBe(false);
    expect(compileOutline("第1天：公园\n第2天：车站", "9999-12-31").ok).toBe(false);
    expect(compileOutline("甲 → 乙\n".repeat(101), "2027-01-01").ok).toBe(false);
  });
});
