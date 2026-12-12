import type { Geo } from "@slothtrip/schema";

export type Point = { x: number; y: number };

export function orderLayout(count: number, width: number) {
  const columns = Math.max(2, Math.min(6, Math.floor((width - 20) / 86)));
  const rows = Math.ceil(count / columns);
  const across = Math.ceil(count / rows) || 1;
  const stride = (width - 24) / across;
  const points = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / across);
    const col = row % 2 ? across - 1 - (i % across) : i % across;
    return {
      x: 12 + (col + 0.5) * stride,
      y: 32 + row * 107 + (rows === 1 && count > 1 && i % 2 === 0 ? 24 : 0)
    };
  });
  return { height: rows * 107 + (rows === 1 && count > 1 ? 24 : 0), stride, points };
}

// A local equirectangular sketch. Only compare coordinates in the same known
// reference system. No inferred points, CRS conversion or transport values.
export function projectRoute(
  locations: readonly (Geo | undefined)[],
  width: number,
  height: number
) {
  const counts = new Map<string, number>();
  for (const loc of locations) {
    if (loc?.crs && loc.crs !== "UNKNOWN") counts.set(loc.crs, (counts.get(loc.crs) ?? 0) + 1);
  }
  const [crs, count] =
    [...counts]
      .sort((a, b) => b[1] - a[1])
      .find(([system, n]) => {
        if (n < 2) return false;
        const first = locations.find((g) => g?.crs === system)!;
        return locations.some(
          (g) =>
            g?.crs === system && (g.latitude !== first.latitude || g.longitude !== first.longitude)
        );
      }) ?? [];
  if (!crs || !count || count < 2) return undefined;
  const matched = locations.filter((g): g is Geo => g?.crs === crs);
  const lat = matched.map((g) => g.latitude);
  const north = Math.max(...lat),
    south = Math.min(...lat);
  const lon = matched.map((g) => g.longitude).sort((a, b) => a - b);
  // Cut at the largest gap so a crossing of the antimeridian stays local.
  let start = lon[0]!,
    gap = start + 360 - lon.at(-1)!;
  for (let i = 1; i < lon.length; i++) {
    const size = lon[i]! - lon[i - 1]!;
    if (size > gap) {
      gap = size;
      start = lon[i]!;
    }
  }
  const factor = Math.cos(((north + south) * Math.PI) / 360);
  const spanX = (360 - gap) * factor;
  const spanY = north - south;
  if (spanX === 0 && spanY === 0) return undefined;
  const scale = Math.min((width - 86) / spanX, (height - 76) / spanY);
  const points = locations.map((g) => {
    if (g?.crs !== crs) return undefined;
    const offset = g.longitude - start + (g.longitude < start ? 360 : 0);
    return {
      x: width / 2 + (offset * factor - spanX / 2) * scale,
      y: height / 2 + ((north + south) / 2 - g.latitude) * scale
    };
  });
  const groups: { point: Point; indices: number[] }[] = [];
  points.forEach((point, index) => {
    if (!point) return;
    const same = groups.find((g) => Math.hypot(g.point.x - point.x, g.point.y - point.y) < 38);
    if (same) same.indices.push(index);
    else groups.push({ point, indices: [index] });
  });
  return { crs, count, points, groups };
}
