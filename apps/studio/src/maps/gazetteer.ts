import type { Geo, Place, TripSpecDocument } from "@slothtrip/schema";
import { usable } from "./mercator.js";
import { lookup, creditUrl } from "./atlas.js";

// Selected Wikidata places (CC0) and Atlas of China (CC BY 4.0).
// Format: searchable names, latitude E5, longitude E5, Wikidata ID (0 = Atlas), rank.
export type Entry = [string, number, number, number, number];
export const atlasSource = "https://www.atlasofchina.com/data/";
export const catalogUrl = new URL("./world-places.bin", import.meta.url).href;
export function normalize(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s·・.,，。'’()（）-]/gu, "");
}
export function distance(a: Geo, b: Geo) {
  const rad = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.min(
          1,
          Math.sin(((a.latitude - b.latitude) * rad) / 2) ** 2 +
            Math.cos(a.latitude * rad) *
              Math.cos(b.latitude * rad) *
              Math.sin(((a.longitude - b.longitude) * rad) / 2) ** 2
        )
      )
    )
  );
}
function describe(entry: Entry) {
  const [names, y, x, id, rank] = entry;
  return {
    name: names.split("|")[0]!,
    geo: { latitude: y / 100000, longitude: x / 100000, crs: "WGS84", source: "imported" } as Geo,
    id,
    rank
  };
}
export type Hit = ReturnType<typeof describe>;
const proximity = (hit: Hit, center?: Geo) => (center ? distance(center, hit.geo) : 0);
function order(hits: Hit[], center?: Geo) {
  return hits.sort((a, b) => {
    const diff = proximity(a, center) - proximity(b, center);
    if (Math.abs(diff) > 1) return diff;
    return Number(!!b.id) - Number(!!a.id) || b.rank - a.rank;
  });
}
export function indexPlaces(rows: Entry[]) {
  const names = new Map<string, Entry[]>();
  for (const row of rows) {
    for (const name of new Set(row[0].split("|").map(normalize))) {
      if (name.length < 2) continue;
      const entries = names.get(name);
      if (entries) entries.push(row);
      else names.set(name, [row]);
    }
  }
  const exact = (query: string) => (names.get(normalize(query)) ?? []).map(describe);
  function city(place: string) {
    const list = exact(place)
      .filter((n) => n.rank >= 1000)
      .sort((a, b) => b.rank - a.rank);
    if (list[1] && list[0]!.rank - list[1].rank < 15) return;
    return list[0]?.geo;
  }
  function context(title: string) {
    const text = normalize(title).slice(0, 80);
    for (let i = 0; i < text.length; i++) {
      for (let n = Math.min(12, text.length - i); n >= 2; n--) {
        const g = city(text.slice(i, i + n));
        if (g) return g;
      }
    }
  }
  function matches(name: string, area?: string) {
    const literal = exact(name);
    if (literal.length || !area || !city(area)) return literal;
    // Only remove a city repeated verbatim in a stop on the same itinerary day.
    // Keep complete names such as 巴黎圣母院 and never strip a different city's name.
    const prefix = normalize(area).replace(/市$/u, "");
    const label = normalize(name);
    if (prefix.length < 2 || !label.startsWith(prefix)) return literal;
    return exact(label.slice(prefix.length).replace(/^市/u, ""));
  }
  function options(name: string, center?: Geo, area?: string) {
    const hits = matches(name, area);
    const query = normalize(name);
    if (!hits.length && query.length >= 2) {
      for (const [key, rows] of names) {
        if (key.includes(query)) {
          hits.push(...rows.map(describe));
          if (hits.length > 70) break;
        }
      }
    }
    return order(hits, center)
      .filter((a, i, sorted) => sorted.slice(0, i).every((b) => distance(a.geo, b.geo) > 0.15))
      .slice(0, 6);
  }
  function resolve(name: string, center?: Geo, area?: string) {
    const hits = order(matches(name, area), center);
    if (!hits.length) return;
    const nearby = center ? hits.filter((h) => proximity(h, center) < 200) : hits;
    const best = nearby[0];
    if (!best) return;
    const other = nearby.find((h) => distance(h.geo, best.geo) > 1.5);
    if (!other) return best;
    if (
      center &&
      proximity(other, center) >
        Math.max(proximity(best, center) * 2.5, proximity(best, center) + 15)
    )
      return best;
    if (!center && best.rank >= 1000 && best.rank - other.rank > 30) return best;
    if (!center && best.rank >= 40 && best.rank > other.rank * 8) return best;
    return;
  }
  return { resolve, city, context, options };
}
export type Catalog = ReturnType<typeof indexPlaces>;
let pending: Promise<Catalog> | undefined;
export function loadPlaces() {
  if (!pending)
    pending = (async () => {
      const response = await fetch(catalogUrl, { signal: AbortSignal.timeout(25000) });
      if (!response.ok || !response.body) throw new Error("Place index unavailable");
      const data = await new Response(
        response.body.pipeThrough(new DecompressionStream("gzip"))
      ).json();
      if (!Array.isArray(data) || !data.length) throw new Error("Empty index");
      return indexPlaces(data);
    })().catch((e) => {
      pending = undefined;
      throw e;
    });
  return pending;
}

function attach(p: Place, hit: Hit) {
  p.geo = { ...hit.geo };
  p.match_status = "auto_matched";
  p.match_source = "imported";
  p.sources = [
    {
      id: "source_" + p.id,
      platform: "website",
      title: hit.id ? "Wikidata · " + hit.name : "Atlas of China · " + hit.name,
      url: hit.id ? "https://www.wikidata.org/wiki/Q" + hit.id : atlasSource
    }
  ];
}
export function locate(doc: TripSpecDocument, db: Catalog | undefined, lake: boolean) {
  const places = new Map(doc.places.map((p) => [p.id, p]));
  const tripCenter = db?.context(doc.trip.title);
  function group(ids: (string | undefined)[], theme?: string) {
    const stops = ids.flatMap((id) => (id && places.has(id) ? [places.get(id)!] : []));
    const region = (theme && db?.context(theme)) || tripCenter;
    const pending: Place[] = [];
    for (const p of stops) {
      if (p.geo) continue;
      if (lake && (!p.city || p.city.startsWith("杭州"))) {
        const g = lookup(p.name);
        if (g) {
          p.geo = g;
          p.city = "杭州";
          p.match_status = "auto_matched";
          p.match_source = "imported";
          p.sources = [
            {
              id: "source_" + p.id,
              platform: "website",
              title: "© OpenStreetMap 贡献者 · ODbL · 杭州",
              url: creditUrl
            }
          ];
          continue;
        }
      }
      if (!db) continue;
      const center = p.city ? (db.city(p.city) ?? db.context(p.city)) : region;
      const hit = db.resolve(p.name, center, p.city);
      if (hit) attach(p, hit);
      else pending.push(p);
    }
    const anchors = stops.flatMap((p) => (usable(p.geo) ? [p.geo] : []));
    if (anchors.length && anchors.every((p) => distance(anchors[0]!, p) < 100)) {
      for (const p of pending) {
        if (p.city && db?.city(p.city)) continue;
        const hit = db?.resolve(p.name, anchors[0]);
        if (hit && distance(hit.geo, anchors[0]!) < 75) attach(p, hit);
      }
    }
  }
  for (const day of doc.days)
    group(
      day.items.map((s) => s.place_id),
      day.title
    );
  group((doc.candidate_items ?? []).map((c) => c.place_id));
}
