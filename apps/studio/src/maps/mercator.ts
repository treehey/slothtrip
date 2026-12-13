import type { Geo } from "@slothtrip/schema";
import type { Point } from "../app/route.js";
import type { Camera } from "./layout.js";

export function usable(g?: Geo): g is Geo {
  return (
    !!g && g.crs === "WGS84" && Math.abs(g.latitude) <= 85.05112878 && Math.abs(g.longitude) <= 180
  );
}
export function mercator(g: Geo): Point {
  return {
    x: (g.longitude + 180) / 360,
    y: (1 - Math.asinh(Math.tan((g.latitude * Math.PI) / 180)) / Math.PI) / 2
  };
}
export function coordinates(x: number, y: number): Geo {
  return {
    latitude: +((Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI).toFixed(6),
    longitude: +((((x % 1) + 1) % 1) * 360 - 180).toFixed(6),
    crs: "WGS84",
    source: "manual"
  };
}
export function worldBounds(points: Point[], width: number, height: number): Camera {
  if (!points.length) return { center: { x: 0.5, y: 0.5 }, scale: 512 };
  const xs = points.map((p) => p.x).sort((a, b) => a - b);
  let gap = 0,
    left = xs[0]!;
  xs.forEach((x, i) => {
    const next = xs[i + 1] ?? xs[0]! + 1;
    if (next - x > gap) {
      gap = next - x;
      left = next % 1;
    }
  });
  const ys = points.map((p) => p.y),
    north = Math.min(...ys),
    south = Math.max(...ys);
  const scale = Math.min(
    2 ** 23,
    Math.max(1, width - 126) / Math.max(1e-9, 1 - gap),
    Math.max(1, height - 118) / Math.max(1e-9, south - north)
  );
  return { center: { x: left + (1 - gap) / 2 + 18 / scale, y: (north + south) / 2 }, scale };
}
export function clampWorld(c: Camera): Camera {
  return {
    center: { x: c.center.x, y: Math.max(0, Math.min(1, c.center.y)) },
    scale: Math.max(220, Math.min(2 ** 26, c.scale))
  };
}
export function worldView({ center, scale }: Camera, width: number, height: number) {
  const x0 = width / 2 - center.x * scale,
    y0 = height / 2 - center.y * scale;
  const project = ({ x, y }: Point) => ({
    x: x0 + (x + Math.round(center.x - x)) * scale,
    y: y0 + y * scale
  });
  const unproject = ({ x, y }: Point) => ({ x: (x - x0) / scale, y: (y - y0) / scale });
  const resolution =
    (40075016.686 * Math.cos((coordinates(center.x, center.y).latitude * Math.PI) / 180)) / scale;
  const order = 10 ** Math.floor(Math.log10(74 * resolution));
  const meters = ([5, 2, 1].find((v) => (v * order) / resolution <= 74) ?? 1) * order;
  return { project, unproject, meters, scaleWidth: meters / resolution, transform: "" };
}

// Only request the exact visible cells. Wrap longitude at the antimeridian.
export function tileGrid(camera: Camera, width: number, height: number) {
  const z = Math.max(0, Math.min(14, Math.floor(Math.log2(camera.scale / 298))));
  const count = 2 ** z,
    edge = camera.scale / count;
  const x = camera.center.x * count - width / 2 / edge,
    y = camera.center.y * count - height / 2 / edge;
  const cells = [];
  for (let j = Math.max(0, Math.floor(y)); j < Math.min(count, y + height / edge); j++) {
    for (let i = Math.floor(x); i < x + width / edge; i++) {
      cells.push({
        key: `${z}/${((i % count) + count) % count}/${j}`,
        x: (i - x) * edge,
        y: (j - y) * edge,
        edge
      });
    }
  }
  return cells;
}
