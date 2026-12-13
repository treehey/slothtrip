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
  // Straight lines only. A missing point makes a whole-day total misleading.
  let km = 0;
  for (let i = 1; i < matched.length; i++) {
    const a = matched[i - 1]!,
      b = matched[i]!,
      rad = Math.PI / 180;
    const h =
      Math.sin(((a.latitude - b.latitude) * rad) / 2) ** 2 +
      Math.cos(a.latitude * rad) *
        Math.cos(b.latitude * rad) *
        Math.sin(((a.longitude - b.longitude) * rad) / 2) ** 2;
    km += 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
  }
  return { crs, count, points, groups, km: matched.length === locations.length ? km : undefined };
}

// Try to place short names beside their real positions, leaving the points fixed.
// For dense clusters or partial data the numbered key remains available.
export function labelPositions(
  points: readonly (Point | undefined)[],
  names: string[],
  width: number,
  height: number,
  avoid: (Point & { w: number; h: number })[] = []
) {
  if (points.length > 10) return [];
  const boxes = points.flatMap((p) => (p ? [{ ...p, w: 40, h: 40 }] : []));
  boxes.push({ x: width - 23, y: 15, w: 46, h: 30 }, ...avoid);
  return points.map((point, i) => {
    if (!point || !names[i] || names[i]!.length > 10) return undefined;
    const w = names[i]!.length * 14 + 16;
    const h = 25;
    const { x, y } = point;
    const options = [
      { x, y: y - 37 },
      { x, y: y + 37 },
      { x: x + 26 + w / 2, y },
      { x: x - 26 - w / 2, y }
    ];
    for (const pos of options) {
      if (
        pos.x < w / 2 + 3 ||
        pos.x + w / 2 + 3 > width ||
        pos.y < h / 2 + 2 ||
        pos.y + h / 2 + 2 > height
      )
        continue;
      if (
        boxes.some(
          (b) =>
            Math.abs(pos.x - b.x) < (b.w + w) / 2 + 2 && Math.abs(pos.y - b.y) < (b.h + h) / 2 + 2
        )
      )
        continue;
      // Don't cover the lines between neighboring stops.
      const crosses = points.some((end, j) => {
        const start = points[j - 1];
        if (!start || !end) return false;
        // Work in the aspect ratio of the label so wide labels don't cross short legs.
        const dx = (end.x - start.x) / w,
          dy = (end.y - start.y) / h;
        const px = (pos.x - start.x) / w,
          py = (pos.y - start.y) / h;
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
        return Math.abs(px - t * dx) < 0.57 && Math.abs(py - t * dy) < 0.57;
      });
      if (crosses) continue;
      boxes.push({ ...pos, w, h });
      return pos;
    }
  });
}
