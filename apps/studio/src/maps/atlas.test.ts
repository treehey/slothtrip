import { it, expect } from "vitest";
import {
  lookup,
  covered,
  extractLakeNotes,
  position,
  locationAt,
  fitsAtlas,
  walk,
  type Atlas
} from "./atlas.js";
import { fit, viewport, routeLines } from "./layout.js";
import { collectedNotes, demoTrip } from "../app/demo.js";
import catalog from "./places.json";
import data from "./west-lake.json";

const atlas = data as unknown as Atlas;
it("keeps the offline gazetteer, geometry, and demo in sync", () => {
  expect(data.places).toEqual(catalog);
  for (const name of Object.keys(catalog)) expect(covered(lookup(name))).toBe(true);
  expect(data.credit).toContain("ODbL");
  for (const d of demoTrip.days) {
    const stops = d.items.map((i) => demoTrip.places.find((p) => p.id === i.place_id)!.geo!);
    expect(fitsAtlas(stops)).toBe(true);
    for (const [i, stop] of stops.entries()) {
      if (!i) continue;
      const leg = walk(atlas, stops[i - 1]!, stop)!;
      expect(leg.meters).toBeGreaterThan(0);
      expect(walk(atlas, stop, stops[i - 1]!)?.path).toEqual(leg.path.slice().reverse());
      expect(walk(atlas, stop, { ...stops[i - 1]!, latitude: 30.24 })).toBeUndefined();
    }
  }
});

it("separates unmapped and other-CRS stops without connecting across gaps", () => {
  const a = lookup("杭州断桥")!,
    b = lookup("平湖秋月")!;
  expect(fitsAtlas([a, undefined, { ...b, crs: "GCJ02" }])).toBe(true);
  expect(fitsAtlas([a, { ...b, longitude: 105 }])).toBe(false);
  expect(fitsAtlas([{ ...a, crs: "GCJ02" }])).toBe(false);
  const route = [a, undefined, b, a].map((geo, i) => ({
    id: "i" + i,
    title: "地点",
    geo,
    mode: undefined
  }));
  const result = routeLines(atlas, { id: "day", route, titles: [] });
  expect(result).toHaveLength(1);
  expect(result[0]?.leg?.meters).toBeGreaterThan(0);
  const other = routeLines(atlas, {
    id: "day",
    route: route.map((s) => ({ ...s, mode: "taxi" })),
    titles: []
  });
  expect(other[0]?.leg).toBeUndefined();
  expect(lookup("断桥附近民宿")).toBeUndefined();
  expect(lookup("constructor")).toBeUndefined();
});
it("round trips picked points, with room for controls at mobile widths", () => {
  const positions = ["断桥", "白堤", "曲院风荷"].map((n) => position(lookup(n)!));
  for (const w of [284, 355, 744]) {
    const { project, unproject } = viewport(fit(positions, w, 338), w, 338);
    for (const p of positions) {
      const pixel = project(p);
      expect(pixel.x).toBeGreaterThan(30);
      expect(pixel.x).toBeLessThan(w - 64);
      const q = unproject(pixel);
      expect(locationAt(q.x, q.y)).toEqual(locationAt(p.x, p.y));
    }
  }
});
it("keeps longest literal matches, day boundaries and backups in the editable proposal", () => {
  const result = extractLakeNotes(collectedNotes.join("\n"))!;
  expect(result.text).toContain("第1天：断桥 → 白堤 → 平湖秋月 → 西泠印社 → 曲院风荷");
  expect(result.text).toContain("第2天：花港观鱼 → 净慈寺 → 雷峰塔 → 柳浪闻莺");
  expect(result.text).toContain("备选：浙江省博物馆 → 中国丝绸博物馆");
  expect(extractLakeNotes("断桥残雪，断桥残雪，白堤")?.count).toBe(2);
  expect(extractLakeNotes("一家不知名的小店")).toBeUndefined();
});
