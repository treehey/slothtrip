import type { Geo } from "@slothtrip/schema";
import type { PlanData } from "../app/plan.js";
import { mercator, usable } from "./mercator.js";
import { distance } from "./gazetteer.js";
import demoWalks from "./demoWalks.json";

export type RoadDay = PlanData["overview"][number];
export const profiles = { walk: "步行", bike: "骑行", car: "驾车" } as const;
export type Profile = keyof typeof profiles;
export interface RoadLeg {
  meters: number;
  seconds: number;
  path: ReturnType<typeof mercator>[];
  gap: number;
}
export type Travel = {
  profile: Profile;
  legs: Map<number, RoadLeg>;
  sample?: boolean;
  calculatedAt?: string;
};
const coord = (p: Geo) => p.longitude.toFixed(5) + "," + p.latitude.toFixed(5);
export const daySignature = (day: RoadDay) =>
  JSON.stringify(day.route.map((s) => [s.id, s.geo?.crs, s.geo?.latitude, s.geo?.longitude]));

// An unlocated stop breaks the route. Never silently leap across it.
export function roadGroups(day: RoadDay) {
  const groups: { start: number; points: Geo[] }[] = [];
  let points: Geo[] = [];
  for (const [i, stop] of day.route.entries()) {
    if (!usable(stop.geo)) {
      points = [];
      continue;
    }
    if (points.length === 24) points = [points.at(-1)!];
    points.push(stop.geo);
    if (points.length === 2) groups.push({ start: i - 1, points });
  }
  return groups;
}
function leg(meters: number, seconds: number, coords: number[][], a: Geo, b: Geo): RoadLeg {
  if (
    !Number.isFinite(meters) ||
    meters < 0 ||
    !Number.isFinite(seconds) ||
    seconds < 0 ||
    coords.length < 2 ||
    coords.length > 50000
  )
    throw new Error("geometry");
  const geo = coords.map((pair) => {
    const [longitude, latitude] = pair;
    const pt: Geo = { latitude: latitude!, longitude: longitude!, crs: "WGS84" };
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !usable(pt))
      throw new Error("geometry");
    return pt;
  });
  const gap = Math.max(distance(a, geo[0]!), distance(b, geo.at(-1)!)) * 1000;
  if (gap > 405) throw new Error("snap");
  return { meters, seconds, gap, path: geo.map(mercator) };
}

// Only the four public demo days have bundled OSRM walking data. Exact stops and order required.
export function sampleWalk(day: RoadDay): Travel | undefined {
  const key = day.route.map((s) => (usable(s.geo) ? coord(s.geo) : "")).join(";");
  const data = demoWalks[key as keyof typeof demoWalks];
  if (!Array.isArray(data)) return;
  const legs = new Map<number, RoadLeg>();
  for (const [index, row] of data.entries()) {
    const points = row.shape.split(" ").map((p) => p.split(",").map(Number));
    legs.set(
      index + 1,
      leg(row.meters, row.seconds, points, day.route[index]!.geo!, day.route[index + 1]!.geo!)
    );
  }
  return { legs, profile: "walk", sample: true };
}
interface Result {
  code: string;
  routes?: {
    legs: {
      distance: number;
      duration: number;
      steps: { geometry: { coordinates: number[][] } }[];
    }[];
  }[];
}
export function parseRoad(result: Result, points: Geo[]) {
  const parts = result.routes?.[0]?.legs;
  if (result.code !== "Ok" || !Array.isArray(parts) || parts.length !== points.length - 1)
    throw new Error("route");
  return parts.map((part, i) => {
    const coords = part.steps.flatMap((s) => s.geometry.coordinates);
    return leg(part.distance, part.duration, coords, points[i]!, points[i + 1]!);
  });
}
export function roadUrl(profile: Profile, points: Geo[]) {
  const mode = profile === "walk" ? "foot" : profile;
  return (
    "https://routing.openstreetmap.de/routed-" +
    mode +
    "/route/v1/" +
    mode +
    "/" +
    points.map(coord).join(";") +
    "?overview=false&geometries=geojson&steps=true&radiuses=" +
    points.map(() => "400").join(";")
  );
}

// Public FOSSGIS instance: at most one request per second even when changing mode.
let lastRequest = 0;
async function throttle(signal: AbortSignal) {
  while (Date.now() - lastRequest < 1100) {
    signal.throwIfAborted();
    await new Promise((resolve) => setTimeout(resolve, 1100 - (Date.now() - lastRequest)));
  }
  signal.throwIfAborted();
  lastRequest = Date.now();
}
export async function getRoads(
  day: RoadDay,
  profile: Profile,
  signal: AbortSignal
): Promise<Travel> {
  const legs = new Map<number, RoadLeg>();
  for (const { start, points } of roadGroups(day)) {
    await throttle(signal);
    const controller = new AbortController();
    const stop = () => controller.abort();
    signal.addEventListener("abort", stop, { once: true });
    const timer = setTimeout(stop, 16000);
    try {
      const response = await fetch(roadUrl(profile, points), {
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "origin"
      });
      if (response.status === 429) throw new Error("busy");
      if (response.ok) {
        const parts = parseRoad(await response.json(), points);
        parts.forEach((part, i) => legs.set(start + i + 1, part));
      }
    } catch (error) {
      if (
        signal.aborted ||
        controller.signal.aborted ||
        !(error instanceof Error) ||
        error.message === "busy" ||
        error instanceof TypeError
      )
        throw error;
      // An unroutable group must not prevent a separate group from being shown.
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
  }
  if (!legs.size) throw new Error("route");
  return { legs, profile, calculatedAt: new Date().toISOString() };
}
