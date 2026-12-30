import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { compileOutline, runStructuredImport } from "@slothtrip/importer";
import { guidebookPrompt } from "@slothtrip/prompts";
import { cityDemo, sampleReplies } from "../app/cityDemo.js";
import { itineraryForChat } from "../app/handoff.js";
import { indexPlaces, locate, type Catalog } from "./gazetteer.js";

let db: Catalog;
beforeAll(() => {
  const file = readFileSync("apps/studio/src/maps/world-places.bin");
  db = indexPlaces(JSON.parse(gunzipSync(file).toString("utf8")));
}, 15000);
function compile(source: string) {
  const r = compileOutline(source, "2027-04-17");
  if (!r.ok) throw Error(r.error);
  locate(r.document, db, false);
  return r.document;
}
describe("external AI outline and local name matching", () => {
  it("handles the same name in different cities and keeps uncertain results empty", () => {
    expect(db.resolve("人民公园")).toBeUndefined();
    expect(db.resolve("人民公园", db.city("成都"))?.geo.longitude).toBeCloseTo(104.055, 2);
    expect(db.resolve("太古里", db.city("北京"))?.geo.latitude).toBeGreaterThan(39);
    expect(db.resolve("太古里", db.city("成都"))?.geo.latitude).toBeLessThan(31);
    expect(db.resolve("天安门广场", db.city("东京"))).toBeUndefined();
    expect(db.resolve("没有收录的小馆子")).toBeUndefined();
  });
  it("matches explicit city prefixes and local-script aliases without stripping unrelated city names", () => {
    const d = compile(
      "城市：成都市\n第1天：成都宽窄巷子 → 成都市人民公园 → 上海人民公园\n城市：京都\n第2天：二年坂 → 二寧坂\n城市：上海\n第3天：武康大楼"
    );
    expect(d.places[0]?.geo?.longitude).toBeCloseTo(104.04918);
    expect(d.places[1]?.geo?.longitude).toBeCloseTo(104.05541);
    expect(d.places[2]?.geo).toBeUndefined();
    expect(d.places[3]?.geo?.latitude).toBeCloseTo(34.998593);
    expect(d.places[4]?.geo).toEqual(d.places[3]?.geo);
    expect(d.places[5]?.geo?.longitude).toBeCloseTo(121.43362);
    expect(db.resolve("白云山", db.city("广州"))).toBeUndefined();
  });
  it("honors city changes and preserves explicit coordinates, including non-WGS84 and backup places", () => {
    const result = compile(
      "标题：东京与京都\n城市：东京\n第1天：东京塔 → 浅草寺 → 小店 @GCJ02(31,110)\n城市：京都\n第2天：清水寺 → 伏见稻荷大社\n备选：金阁寺"
    );
    expect(result.places[0]?.geo?.longitude).toBeCloseTo(139.74556);
    expect(result.places[2]?.geo).toMatchObject({ crs: "GCJ02", longitude: 110, latitude: 31 });
    expect(result.places[3]?.geo?.longitude).toBeCloseTo(135.785);
    expect(result.places[5]?.geo?.crs).toBe("WGS84");
  });
  it("matches representative domestic and overseas itineraries without city-specific templates", () => {
    for (const [city, names] of [
      ["北京", "故宫 → 天安门广场 → 颐和园"],
      ["上海", "外滩 → 豫园 → 东方明珠"],
      ["巴黎", "卢浮宫 → 埃菲尔铁塔"],
      ["纽约", "中央公园 → 自由女神像"],
      ["西安", "大雁塔 → 西安城墙 → 兵马俑"]
    ]) {
      const d = compile("城市：" + city + "\n第1天：" + names);
      expect(
        d.places.filter((p) => !p.geo).map((p) => p.name),
        city
      ).toEqual([]);
    }
  });
  it.each(["chengdu", "tokyo"] as const)(
    "maps the pasted %s example like its isolated demo",
    async (city) => {
      const trip = compile(sampleReplies[city]);
      const coords = trip.places.map((p) => p.geo);
      expect(coords).toEqual(cityDemo(city).places.map((p) => p.geo));
      expect(coords.every((g) => g?.crs === "WGS84")).toBe(true);
      const preview = await runStructuredImport({
        fileName: "plan.json",
        bytes: new TextEncoder().encode(JSON.stringify(trip))
      });
      expect(preview.summary.errorCount).toBe(0);
      const domain = preview.normalizedCandidate!;
      const { material: clean, missing } = itineraryForChat(domain, false, false);
      expect(missing).toEqual([]);
      expect(clean).not.toContain("WGS84");
      expect(clean).not.toContain("【");
      expect(clean).not.toContain("wikidata");
      const { material: full } = itineraryForChat(domain, true, true);
      expect(full).toContain("WGS84");
      expect(full).toContain("【");
      expect(compile(full).places.map((p) => p.geo)).toEqual(coords);
    }
  );
  it("keeps an existing conversation independent of the screenshot instructions", () => {
    const prompt = guidebookPrompt("", "想少走路", true);
    expect(prompt).toContain("本次对话");
    expect(prompt).not.toContain("攻略截图");
    expect(prompt).toContain("城市：");
  });
  it("strips generic venue suffixes within a known city without downgrading named branches", () => {
    const d = compile("城市：杭州\n第1天：德寿宫遗址博物馆 → 浙江省博物馆之江馆区 → 灵隐寺风景区");
    expect(d.places[0]?.geo?.latitude).toBeCloseTo(30.241, 2);
    expect(d.places[1]?.geo).toBeUndefined();
    expect(d.places[2]?.geo?.latitude).toBeCloseTo(30.2428, 2);
    expect(db.options("德寿宫遗址博物馆", db.city("杭州"), "杭州").length).toBeGreaterThan(0);
  });
});
