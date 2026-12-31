import type { PlanData } from "../app/plan.js";
import type { Point } from "../app/route.js";
import { covered, position, walk, type Atlas } from "./atlas.js";
import { usable, mercator } from "./mercator.js";
import type { Travel } from "./roads.js";

type Day = PlanData["overview"][number];
export function routeLines(atlas: Atlas | undefined, day: Day, travel?: Travel) {
  return day.route.flatMap<{
    id: string;
    from: Point;
    to: Point;
    leg?: { meters: number; path: Point[] };
  }>((stop, i) => {
    const a = day.route[i - 1]?.geo,
      b = stop.geo;
    if (!atlas)
      return usable(a) && usable(b)
        ? [
            {
              id: stop.id,
              from: mercator(a),
              to: mercator(b),
              leg: travel?.legs.get(i)
            }
          ]
        : [];
    if (!covered(a) || !covered(b)) return [];
    const leg = !stop.mode || stop.mode === "walk" ? walk(atlas, a, b) : undefined;
    return [{ id: stop.id, from: position(a), to: position(b), leg }];
  });
}

export type Camera = { center: Point; scale: number };
// Geometry is in 1e-5 degrees. Width is corrected for the local latitude.
const ratio = Math.cos((30.24 * Math.PI) / 180);
export function fit(points: Point[], width: number, height: number): Camera {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const scale = Math.min(
    0.62,
    (width - 114) / (Math.max(1, right - left) * ratio),
    (height - 108) / Math.max(1, bottom - top)
  );
  return {
    // Reserve a 34px zoom rail without covering the northeastern stop.
    center: {
      x: (left + right) / 2 + 17 / (ratio * Math.max(0.002, scale)),
      y: (top + bottom) / 2
    },
    scale: Math.max(0.002, scale)
  };
}

export function viewport({ center, scale }: Camera, width: number, height: number) {
  const sx = scale * ratio,
    sy = scale;
  const x0 = width / 2 - center.x * sx,
    y0 = height / 2 - center.y * sy;
  const project = ({ x, y }: Point) => ({ x: x0 + x * sx, y: y0 + y * sy });
  const unproject = ({ x, y }: Point) => ({ x: (x - x0) / sx, y: (y - y0) / sy });
  const meters = [1000, 500, 200, 100, 50, 20, 10, 5].find((n) => (n * scale) / 1.112 <= 82) ?? 5;
  return {
    project,
    unproject,
    meters,
    scaleWidth: (meters * scale) / 1.112,
    transform: `translate(${x0} ${y0}) scale(${sx} ${sy})`
  };
}

export function limit(c: Camera): Camera {
  return {
    center: {
      x: Math.max(7500, Math.min(19000, c.center.x)),
      y: Math.max(1000, Math.min(11000, c.center.y))
    },
    scale: Math.max(0.012, Math.min(1.85, c.scale))
  };
}

export function arrow(path: Point[], project: (p: Point) => Point) {
  const points = path.map(project);
  const lengths = points.map((b, i) => {
    const a = points[i - 1];
    return a ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  });
  let offset = lengths.reduce((n, l) => n + l, 0) / 2;
  if (offset < 38) return;
  for (const [i, len] of lengths.entries()) {
    if (offset > len) {
      offset -= len;
      continue;
    }
    if (!len) continue;
    const a = points[i - 1]!,
      b = points[i]!,
      dx = b.x - a.x,
      dy = b.y - a.y;
    return `translate(${a.x + (dx * offset) / len} ${a.y + (dy * offset) / len}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`;
  }
}

// Suppress context labels underneath pins, controls and itinerary names.
const captions = [
  ["西 湖", 120.14295, 30.2462],
  ["北里湖", 120.1414, 30.2579],
  ["白堤", 120.14545, 30.2569],
  ["孤山", 120.13778, 30.25419],
  ["宝石山", 120.14141, 30.26242],
  ["苏堤", 120.1344, 30.2428],
  ["小瀛洲", 120.13918, 30.24126],
  ["西里湖", 120.1318, 30.2447],
  ["北山街", 120.1362, 30.2571],
  ["南山路", 120.1484, 30.232],
  ["杨公堤", 120.1264, 30.2461],
  ["太子湾公园", 120.13736, 30.22887],
  ["吴山广场", 120.15962, 30.24214],
  ["夕照山", 120.145, 30.23388],
  ["湖滨", 120.158, 30.254],
  ["杭州植物园", 120.11552, 30.25426],
  ["玉皇山", 120.1405, 30.22],
  ["飞来峰", 120.09642, 30.23888],
  ["北高峰", 120.09209, 30.24793],
  ["九溪烟树", 120.10854, 30.20462],
  ["龙翔桥", 120.16, 30.255],
  ["武林广场", 120.16, 30.274]
] as const;
export function contextLabels(
  project: (p: Point) => Point,
  width: number,
  height: number,
  occupied: Point[],
  titles: string[]
) {
  const used = [...occupied];
  return captions.flatMap(([name, longitude, latitude]) => {
    const p = project(position({ longitude, latitude, crs: "WGS84" }));
    if (
      titles.includes(name) ||
      p.x < 40 ||
      p.x > width - 42 ||
      p.y < 18 ||
      p.y > height - 22 ||
      (p.x > width - 82 && p.y < 163) ||
      used.some(
        (q) =>
          Math.abs(q.x - p.x) < (name === "西 湖" ? 59 : 86) &&
          Math.abs(q.y - p.y) < (name === "西 湖" ? 28 : 39)
      )
    )
      return [];
    used.push(p);
    return [{ ...p, name, water: name.endsWith("湖") }];
  });
}
