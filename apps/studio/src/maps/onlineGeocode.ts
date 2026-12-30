import type { Geo, Place, TripSpecDocument } from "@slothtrip/schema";
import { distance, normalize, stripPlaceSuffixes, type Catalog } from "./gazetteer.js";
import { usable } from "./mercator.js";

// 批量补全逐个查询未命中的地名，手动查询也会使用可用的定位参考点。
export const photonEndpoint = "https://photon.komoot.io/api/";
export const osmCreditUrl = "https://www.openstreetmap.org/copyright";
export const lookupNotice = "联网查询会向 Photon 发送地名，可能附带城市名、参考点坐标和搜索范围。";

export interface OnlineHit {
  name: string;
  area?: string;
  geo: Geo;
}

export interface OnlineSearchOptions {
  center?: Geo;
  city?: string;
  limit?: number;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
}

export interface OnlineLocateOptions {
  maxLookups?: number;
  delayMs?: number;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

export interface OnlineLocateSummary {
  matched: number;
  attempted: number;
  failed: number;
  skipped: number;
}

interface PhotonFeature {
  geometry?: { coordinates?: unknown };
  properties?: {
    name?: string;
    street?: string;
    locality?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
  };
}

const cache = new Map<string, OnlineHit[]>();
const branchSuffixPattern = /(?:馆区|分馆|分院|分店|新馆|旧馆|东区|西区|南区|北区)$/u;

export function clearOnlineCache() {
  cache.clear();
}

function cacheKey(query: string, center?: Geo, city?: string) {
  const loc = center ? `${center.latitude.toFixed(2)},${center.longitude.toFixed(2)}` : "";
  return `${normalize(query)}|${normalize(city ?? "")}|${loc}`;
}

function longestCommonSubstring(a: string, b: string) {
  let best = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      let k = 0;
      while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k]) k++;
      if (k > best) best = k;
    }
  }
  return best;
}

function charOverlapRatio(shorter: string, longer: string) {
  if (!shorter.length) return 0;
  const set = new Set(longer);
  let shared = 0;
  for (const ch of shorter) {
    if (set.has(ch)) shared++;
  }
  return shared / shorter.length;
}

// 批量自动补全时的相关性守卫：过滤城市中心误返回、无关路口以及分馆降级到主馆的情况。
export function isPlausibleOnlineMatch(query: string, hitName: string, city?: string): boolean {
  const qNorm = normalize(query);
  const hNorm = normalize(hitName);
  if (qNorm.length < 2 || hNorm.length < 2) return false;
  const cityNorm = normalize(city ?? "");
  const cityShort = cityNorm.replace(/市$/u, "");
  if (cityNorm && (hNorm === cityNorm || (cityShort.length >= 2 && hNorm === cityShort))) {
    return false;
  }
  const qCore =
    cityShort.length >= 2 && qNorm.startsWith(cityShort) && qNorm.length > cityShort.length + 1
      ? qNorm.slice(cityShort.length).replace(/^市/u, "")
      : qNorm;
  // 若查询与候选均包含数字编号（如 1912 vs 1960、798 vs 751），必须存在一致数字才允许匹配。
  const qNums = qCore.match(/\d+/gu);
  const hNums = hNorm.match(/\d+/gu);
  if (qNums && hNums && !qNums.some((n) => hNums.includes(n))) return false;
  if (branchSuffixPattern.test(qCore)) {
    const stem = qCore.replace(/区$/u, "");
    return hNorm.includes(stem) || (qCore.includes(hNorm) && hNorm.length >= qCore.length - 1);
  }
  const variants = [qCore, ...stripPlaceSuffixes(qCore).map(normalize)].filter(
    (s, i, list) => s.length >= 2 && list.indexOf(s) === i
  );
  for (const v of variants) {
    if (hNorm.includes(v)) return true;
    if (v.includes(hNorm) && hNorm.length >= Math.max(2, Math.ceil(v.length * 0.6))) return true;
  }
  const shorter = qCore.length <= hNorm.length ? qCore : hNorm;
  const longer = qCore.length <= hNorm.length ? hNorm : qCore;
  return longestCommonSubstring(shorter, longer) >= 2 && charOverlapRatio(shorter, longer) >= 0.65;
}

function parseFeatures(raw: unknown): OnlineHit[] {
  const features = (raw as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  const hits: OnlineHit[] = [];
  for (const item of features as PhotonFeature[]) {
    const coords = item.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const lon = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
      continue;
    const props = item.properties ?? {};
    const name = (props.name ?? props.street ?? props.locality ?? "").trim();
    if (!name) continue;
    const parts = [props.district, props.city ?? props.county, props.state, props.country]
      .map((s) => s?.trim() ?? "")
      .filter((s, i, list) => s && s !== name && list.indexOf(s) === i)
      .slice(0, 2);
    hits.push({
      name,
      ...(parts.length ? { area: parts.join(" · ") } : {}),
      geo: {
        latitude: Number(lat.toFixed(5)),
        longitude: Number(lon.toFixed(5)),
        crs: "WGS84",
        source: "imported"
      }
    });
  }
  return hits;
}

async function fetchPhoton(
  text: string,
  center: Geo | undefined,
  useBbox: boolean,
  limit: number,
  fetcher: typeof fetch,
  signal?: AbortSignal
): Promise<OnlineHit[]> {
  const params = new URLSearchParams({
    q: text,
    limit: String(Math.min(10, Math.max(5, limit)))
  });
  if (center) {
    params.set("lat", center.latitude.toFixed(4));
    params.set("lon", center.longitude.toFixed(4));
    if (useBbox) {
      const minLon = Math.max(-180, center.longitude - 0.55).toFixed(4);
      const minLat = Math.max(-85, center.latitude - 0.45).toFixed(4);
      const maxLon = Math.min(180, center.longitude + 0.55).toFixed(4);
      const maxLat = Math.min(85, center.latitude + 0.45).toFixed(4);
      params.set("bbox", `${minLon},${minLat},${maxLon},${maxLat}`);
    }
  }
  const timeoutSignal = signal ?? AbortSignal.timeout(8000);
  const response = await fetcher(`${photonEndpoint}?${params.toString()}`, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: timeoutSignal
  });
  if (!response.ok) throw new Error(`Photon HTTP ${response.status}`);
  return parseFeatures(await response.json());
}

function dedupeAndSort(hits: OnlineHit[], center?: Geo, limit = 6) {
  const sorted = center
    ? [...hits].sort((a, b) => distance(center, a.geo) - distance(center, b.geo))
    : [...hits];
  const unique: OnlineHit[] = [];
  for (const hit of sorted) {
    if (
      unique.every(
        (seen) => distance(seen.geo, hit.geo) > 0.15 || normalize(seen.name) !== normalize(hit.name)
      )
    ) {
      unique.push(hit);
    }
    if (unique.length >= limit) break;
  }
  return unique;
}

export async function searchOnlinePlaces(
  query: string,
  options: OnlineSearchOptions = {}
): Promise<OnlineHit[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  const { center, city, limit = 6, fetcher = fetch, signal } = options;
  const useCache = fetcher === fetch;
  const key = cacheKey(clean, center, city);
  if (useCache && cache.has(key)) return cache.get(key)!.slice(0, limit);

  const cityPrefix = city?.trim() ?? "";
  const cityShort = cityPrefix.replace(/市$/u, "");
  const withoutCity =
    cityShort.length >= 2 && clean.startsWith(cityShort) && clean.length > cityShort.length + 1
      ? clean.slice(cityShort.length).replace(/^市/u, "").trim()
      : "";
  const fallbackTerms = [
    ...(withoutCity ? [...stripPlaceSuffixes(withoutCity), withoutCity] : []),
    ...stripPlaceSuffixes(clean)
  ].filter((t, i, list) => t.length >= 2 && t !== clean && list.indexOf(t) === i);

  let hits: OnlineHit[] = [];
  if (center) {
    hits = await fetchPhoton(clean, center, true, limit, fetcher, signal);
    for (const term of fallbackTerms.slice(0, 2)) {
      if (hits.length) break;
      hits = await fetchPhoton(term, center, true, limit, fetcher, signal);
    }
    if (!hits.length && cityPrefix) {
      hits = await fetchPhoton(`${cityPrefix} ${clean}`, center, false, limit, fetcher, signal);
    }
  } else {
    const primary = cityPrefix ? `${cityPrefix} ${clean}` : clean;
    hits = await fetchPhoton(primary, undefined, false, limit, fetcher, signal);
    for (const term of fallbackTerms.slice(0, 2)) {
      if (hits.length) break;
      const fallback = cityPrefix ? `${cityPrefix} ${term}` : term;
      hits = await fetchPhoton(fallback, undefined, false, limit, fetcher, signal);
    }
  }
  const finalHits = dedupeAndSort(hits, center, limit);
  if (useCache) cache.set(key, finalHits);
  return finalHits;
}

function groupAnchor(stops: Place[]): Geo | undefined {
  const geos = stops.flatMap((p) => (usable(p.geo) ? [p.geo] : []));
  const first = geos[0];
  if (!first || !geos.every((g) => distance(first, g) < 80)) return undefined;
  const lat = geos.reduce((sum, g) => sum + g.latitude, 0) / geos.length;
  const lon = geos.reduce((sum, g) => sum + g.longitude, 0) / geos.length;
  return { latitude: lat, longitude: lon, crs: "WGS84", source: "imported" };
}

function pause(ms: number) {
  return ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

export async function locateOnline(
  doc: TripSpecDocument,
  db: Catalog | undefined,
  options: OnlineLocateOptions = {}
): Promise<OnlineLocateSummary> {
  const { maxLookups = 15, delayMs = 320, fetcher = fetch, signal, onProgress } = options;
  const placesById = new Map(doc.places.map((p) => [p.id, p]));
  const tripCenter = db?.context(doc.trip.title);
  const tasks: Array<{
    place: Place;
    anchor: Geo;
    maxKm: number;
  }> = [];
  const queued = new Set<string>();

  const collect = (ids: (string | undefined)[], theme?: string) => {
    const stops = ids.flatMap((id) => (id && placesById.has(id) ? [placesById.get(id)!] : []));
    const dayAnchor = groupAnchor(stops);
    const region = (theme && db?.context(theme)) || tripCenter;
    for (const place of stops) {
      if (place.geo || queued.has(place.id) || place.name.trim().length < 2) continue;
      const cityCenter = place.city ? (db?.city(place.city) ?? db?.context(place.city)) : region;
      const anchor = dayAnchor ?? cityCenter;
      if (!anchor) continue;
      queued.add(place.id);
      tasks.push({ place, anchor, maxKm: dayAnchor ? 35 : 60 });
    }
  };

  for (const day of doc.days) {
    collect(
      day.items.map((item) => item.place_id),
      day.title
    );
  }
  collect((doc.candidate_items ?? []).map((item) => item.place_id));

  const limited = tasks.slice(0, maxLookups);
  const summary: OnlineLocateSummary = {
    matched: 0,
    attempted: 0,
    failed: 0,
    skipped: Math.max(0, tasks.length - limited.length)
  };
  let consecutiveFailures = 0;

  for (const [index, task] of limited.entries()) {
    if (signal?.aborted) break;
    if (index > 0) await pause(delayMs);
    summary.attempted++;
    onProgress?.(summary.attempted, limited.length);
    try {
      const candidates = await searchOnlinePlaces(task.place.name, {
        center: task.anchor,
        city: task.place.city,
        limit: 6,
        fetcher,
        signal
      });
      consecutiveFailures = 0;
      const best = candidates
        .filter(
          (hit) =>
            distance(task.anchor, hit.geo) <= task.maxKm &&
            isPlausibleOnlineMatch(task.place.name, hit.name, task.place.city)
        )
        .sort((a, b) => distance(task.anchor, a.geo) - distance(task.anchor, b.geo))[0];
      if (best) {
        task.place.geo = { ...best.geo };
        task.place.match_status = "auto_matched";
        task.place.match_source = "imported";
        task.place.sources = [
          {
            id: "source_" + task.place.id,
            platform: "website",
            title: "OpenStreetMap · Photon · " + best.name,
            url: osmCreditUrl
          }
        ];
        summary.matched++;
      }
    } catch {
      summary.failed++;
      consecutiveFailures++;
      if (consecutiveFailures >= 3) break;
    }
  }
  return summary;
}
