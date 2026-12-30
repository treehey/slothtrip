import { describe, expect, it, vi } from "vitest";
import { compileOutline } from "@slothtrip/importer";
import { indexPlaces, type Entry } from "./gazetteer.js";
import {
  clearOnlineCache,
  isPlausibleOnlineMatch,
  locateOnline,
  searchOnlinePlaces
} from "./onlineGeocode.js";

const hangzhouDb = indexPlaces([
  ["杭州|杭州市", 3025000, 12015000, 4970, 1500],
  ["胡雪岩故居", 3023970, 12016810, 15924642, 5],
  ["拱宸桥", 3032050, 12013470, 11077584, 5]
] satisfies Entry[]);

function photonResponse(
  items: Array<{ name: string; lon: number; lat: number; district?: string; city?: string }>
) {
  return new Response(
    JSON.stringify({
      type: "FeatureCollection",
      features: items.map((item) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [item.lon, item.lat] },
        properties: {
          name: item.name,
          district: item.district,
          city: item.city ?? "杭州市"
        }
      }))
    }),
    { status: 200, headers: { "content-type": "application/json" } }
  );
}

describe("online Photon geocoding", () => {
  it("accepts close venue name variants while blocking unrelated roads and main-branch downgrades", () => {
    expect(isPlausibleOnlineMatch("桥西历史文化街区", "桥西历史保护街区", "杭州")).toBe(true);
    expect(isPlausibleOnlineMatch("南宋御街", "南宋御街遗址陈列馆", "杭州")).toBe(true);
    expect(isPlausibleOnlineMatch("浙江省博物馆之江馆区", "浙江省博物馆之江馆", "杭州")).toBe(true);
    expect(isPlausibleOnlineMatch("浙江省博物馆之江馆区", "浙江省博物馆", "杭州")).toBe(false);
    expect(isPlausibleOnlineMatch("桥西历史文化街区", "湖州街杭行路口", "杭州")).toBe(false);
    expect(isPlausibleOnlineMatch("一家私房小店", "杭州市", "杭州")).toBe(false);
    expect(isPlausibleOnlineMatch("南京1912街区", "1912", "南京")).toBe(true);
    expect(isPlausibleOnlineMatch("南京1912街区", "1960街区", "南京")).toBe(false);
  });

  it("fills missing stops near day anchors and rejects far-away homonyms", async () => {
    clearOnlineCache();
    const compiled = compileOutline(
      [
        "标题：杭州慢游",
        "城市：杭州",
        "第1天：胡雪岩故居 → 南宋御街",
        "第2天：拱宸桥 → 桥西历史文化街区 → 小河直街",
        "备选：龙井村 → 浙江省博物馆之江馆区"
      ].join("\n"),
      "2027-01-10"
    );
    if (!compiled.ok) throw new Error(compiled.error);
    const doc = compiled.document;
    // 模拟本机已命中胡雪岩故居与拱宸桥，其余 5 站待联网补全
    doc.places[0]!.geo = {
      latitude: 30.2397,
      longitude: 120.1681,
      crs: "WGS84",
      source: "imported"
    };
    doc.places[2]!.geo = {
      latitude: 30.3205,
      longitude: 120.1347,
      crs: "WGS84",
      source: "imported"
    };

    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const q = url.searchParams.get("q") ?? "";
      if (q === "南宋御街") {
        // 临安同名街道距当日锚点 38 km，应被淘汰；清波街道 0.4 km 应胜出
        return photonResponse([
          { name: "南宋御街", lon: 119.7694, lat: 30.2569, district: "锦北街道" },
          { name: "南宋御街遗址陈列馆", lon: 120.1662, lat: 30.2447, district: "清波街道" }
        ]);
      }
      if (q === "桥西历史文化街区") {
        return photonResponse([
          { name: "桥西历史保护街区", lon: 120.1331, lat: 30.3197, district: "拱宸桥街道" }
        ]);
      }
      if (q === "小河直街") {
        return photonResponse([
          { name: "小河直街", lon: 120.1304, lat: 30.3101, district: "小河街道" }
        ]);
      }
      if (q === "龙井村") {
        return photonResponse([
          { name: "龙井村", lon: 120.0981, lat: 30.2219, district: "西湖街道" },
          { name: "龙井村", lon: 119.1206, lat: 30.1713, district: "临安区" }
        ]);
      }
      if (q === "浙江省博物馆之江馆区") {
        return photonResponse([
          { name: "浙江省博物馆", lon: 120.1387, lat: 30.2535, district: "孤山" },
          { name: "浙江省博物馆之江馆", lon: 120.0963, lat: 30.1613, district: "转塘街道" }
        ]);
      }
      return photonResponse([]);
    }) as typeof fetch;

    const summary = await locateOnline(doc, hangzhouDb, { delayMs: 0, fetcher });
    expect(summary).toEqual({ matched: 5, attempted: 5, failed: 0, skipped: 0 });
    expect(doc.places[1]?.geo).toMatchObject({ latitude: 30.2447, longitude: 120.1662 });
    expect(doc.places[3]?.geo).toMatchObject({ latitude: 30.3197, longitude: 120.1331 });
    expect(doc.places[4]?.geo).toMatchObject({ latitude: 30.3101, longitude: 120.1304 });
    expect(doc.places[5]?.geo).toMatchObject({ latitude: 30.2219, longitude: 120.0981 });
    expect(doc.places[6]?.geo).toMatchObject({ latitude: 30.1613, longitude: 120.0963 });
    expect(doc.places[1]?.sources?.[0]?.title).toContain("OpenStreetMap · Photon");
  });

  it("retries without generic suffixes when the full venue name misses and aborts cleanly after repeated failures", async () => {
    const seen: string[] = [];
    const suffixFetcher = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const q = url.searchParams.get("q") ?? "";
      seen.push(q);
      if (q === "德寿宫遗址") {
        return photonResponse([
          { name: "德寿宫", lon: 120.1685, lat: 30.2414, district: "小营街道" }
        ]);
      }
      return photonResponse([]);
    }) as typeof fetch;

    const hits = await searchOnlinePlaces("德寿宫遗址博物馆", {
      center: { latitude: 30.25, longitude: 120.15, crs: "WGS84", source: "imported" },
      city: "杭州",
      fetcher: suffixFetcher
    });
    expect(seen).toEqual(["德寿宫遗址博物馆", "德寿宫遗址"]);
    expect(hits[0]).toMatchObject({
      name: "德寿宫",
      area: "小营街道 · 杭州市",
      geo: { latitude: 30.2414, longitude: 120.1685, crs: "WGS84" }
    });

    const compiled = compileOutline(
      "城市：杭州\n第1天：小河直街 → 南宋御街 → 桥西街区 → 龙井村",
      "2027-01-10"
    );
    if (!compiled.ok) throw new Error(compiled.error);
    const brokenFetcher = vi.fn(
      async () => new Response("rate limit", { status: 429 })
    ) as typeof fetch;
    const failedSummary = await locateOnline(compiled.document, hangzhouDb, {
      delayMs: 0,
      fetcher: brokenFetcher
    });
    expect(failedSummary.matched).toBe(0);
    expect(failedSummary.attempted).toBe(3);
    expect(failedSummary.failed).toBe(3);
  });
});
