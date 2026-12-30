import type { Geo } from "@slothtrip/schema";
import names from "./places.json";

export const atlasUrl = new URL("./west-lake.json", import.meta.url).href;
export const creditUrl = "https://www.openstreetmap.org/copyright";

const gazetteer = new Map(Object.entries(names));
const lakeBranchPattern = /(?:馆区|分馆|分院|分店|新馆|旧馆|东门|西门|南门|北门|入口|出口|站)$/u;
export function lookup(name: string): Geo | undefined {
  const clean = name.trim();
  const stripped = clean.replace(/^杭州市?/u, "");
  let pair = gazetteer.get(clean) ?? gazetteer.get(stripped);
  if (!pair && stripped && !lakeBranchPattern.test(stripped)) {
    const withoutVenue = stripped.replace(/(?:风景名胜区|旅游景区|风景区|景区)$/u, "");
    if (withoutVenue.length >= 2) pair = gazetteer.get(withoutVenue);
    // 兼容如「德寿宫遗址博物馆」命中西湖表内唯一的「南宋德寿宫遗址博物馆」。
    if (!pair && stripped.length >= 4) {
      const suffixHits = [...gazetteer.entries()].filter(([key]) => key.endsWith(stripped));
      if (suffixHits.length === 1) pair = suffixHits[0]![1];
    }
  }
  if (!pair) return;
  return { latitude: pair[0]!, longitude: pair[1]!, crs: "WGS84", source: "imported" };
}
export function suggestions(name: string) {
  const query = name.trim();
  if (!query) return [];
  return [...gazetteer.keys()]
    .filter((n) => n.includes(query))
    .sort((a, b) => a.length - b.length)
    .slice(0, 5);
}

// Names are matched literally and longest-first, so "断桥残雪" isn't also a stop at "断桥".
// Only an editable proposal. Do not infer dates, negative preferences or unseen places.
const dictionary = [...gazetteer.keys()]
  .sort((a, b) => b.length - a.length)
  .map((n) => n.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"));
const tokens = new RegExp(
  [
    "第\\s*[一二三四五六七八九十0-9]+\\s*天",
    "Day\\s*\\d+",
    "第二日",
    "次日",
    "另一天",
    "备选",
    "如果下雨",
    "雨天备选",
    ...dictionary
  ].join("|"),
  "giu"
);
export function extractLakeNotes(text: string) {
  const days: Set<string>[] = [new Set()];
  const backups = new Set<string>();
  let bucket = days[0]!;
  const normalized = text.replace(/浙江省博物馆的孤山馆区/gu, "浙江省博物馆");
  for (const [token] of normalized.matchAll(tokens)) {
    if (gazetteer.has(token)) {
      bucket.add(token);
    } else if (["备选", "如果下雨", "雨天备选"].includes(token)) {
      bucket = backups;
    } else {
      if (days.at(-1)!.size) days.push(new Set());
      bucket = days.at(-1)!;
    }
  }
  const rows = days.filter((s) => s.size);
  const count = rows.reduce((n, s) => n + s.size, 0) + backups.size;
  if (!rows.length || count < 2) return;
  const outline = [
    "标题：杭州西湖慢游",
    ...rows.map((s, i) => "第" + (i + 1) + "天：" + [...s].join(" → "))
  ];
  if (backups.size) outline.push("备选：" + [...backups].join(" → "));
  return { count, text: outline.join("\n") };
}

export function covered(g?: Geo): g is Geo {
  return (
    !!g &&
    g.crs === "WGS84" &&
    g.latitude >= 30.19 &&
    g.latitude <= 30.29 &&
    g.longitude >= 120.075 &&
    g.longitude <= 120.19
  );
}

// For mixed regions keep the coordinate diagram and its full extent.
export function fitsAtlas(places: (Geo | undefined)[]) {
  return places.some(covered) && places.every((g) => g?.crs !== "WGS84" || covered(g));
}

type Pair = [number, number];
export type Atlas = {
  layers: Record<"parks" | "woods" | "water" | "streets" | "trails" | "avenues", string>;
  walks: Record<string, [number, Pair[]]>;
};
export async function fetchAtlas(): Promise<Atlas> {
  const res = await fetch(atlasUrl, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error("Map asset unavailable");
  const data = await res.json();
  if (
    !["parks", "woods", "water", "streets", "trails", "avenues"].every(
      (k) => typeof data?.layers?.[k] === "string" && data.layers[k].startsWith("M")
    ) ||
    !data.walks ||
    !Object.values(data.walks).every(
      (leg) =>
        Array.isArray(leg) &&
        leg.length === 2 &&
        Number.isFinite(leg[0]) &&
        Array.isArray(leg[1]) &&
        leg[1].length >= 2 &&
        leg[1].every((p: unknown) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
    )
  )
    throw new Error("Invalid map asset");
  return data;
}

export const position = (g: Geo) => ({
  x: (g.longitude - 120) * 100000,
  y: (30.3 - g.latitude) * 100000
});
export const locationAt = (x: number, y: number): Geo => ({
  latitude: Number((30.3 - y / 100000).toFixed(6)),
  longitude: Number((120 + x / 100000).toFixed(6)),
  crs: "WGS84",
  source: "manual"
});
// Match *exact* geometry, never names. Moving a pin invalidates precomputed legs.
const stops = new Map<string, string>();
for (const [n, pair] of gazetteer) {
  if (!stops.has(pair.join(","))) stops.set(pair.join(","), n);
}
function station(g: Geo) {
  return covered(g) ? stops.get(g.latitude + "," + g.longitude) : undefined;
}
export function walk(atlas: Atlas, a: Geo, b: Geo) {
  const first = station(a),
    last = station(b);
  if (!first || !last) return;
  const forward = atlas.walks[first + "|" + last];
  const result = forward ?? atlas.walks[last + "|" + first];
  if (!result) return;
  const [meters, coords] = result;
  const path = coords.map(([x, y]) => ({ x, y }));
  return { meters, path: forward ? path : path.reverse() };
}
