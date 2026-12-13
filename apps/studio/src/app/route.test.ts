import { it, expect } from "vitest";
import { projectRoute, orderLayout, labelPositions } from "./route.js";
const geo = (latitude: number, longitude: number) => ({
  latitude,
  longitude,
  crs: "WGS84" as const
});
it("retains gaps and only projects comparable coordinates north up", () => {
  const route = projectRoute(
    [geo(30, 120), { ...geo(32, 121), crs: "GCJ02" }, undefined, geo(31, 121), geo(30, 120)],
    400,
    240
  )!;
  expect(route.count).toBe(3);
  expect(route.km).toBeUndefined();
  expect(route.points[1]).toBeUndefined();
  expect(route.points[2]).toBeUndefined();
  expect(route.points[3]!.y).toBeLessThan(route.points[0]!.y);
  expect(route.points[3]!.x).toBeGreaterThan(route.points[0]!.x);
  expect(route.groups[0]?.indices).toEqual([0, 4]);
  expect(projectRoute([geo(1, 1), { latitude: 2, longitude: 2 }], 380, 240)).toBeUndefined();
  expect(projectRoute([geo(1, 1), geo(1, 1)], 380, 240)).toBeUndefined();
  expect(
    projectRoute(
      [
        geo(1, 1),
        geo(1, 1),
        geo(1, 1),
        { ...geo(0, 0), crs: "BD09" },
        { ...geo(1, 1), crs: "BD09" }
      ],
      380,
      240
    )?.crs
  ).toBe("BD09");
});
it("keeps the nearest longitude interval across the date line", () => {
  const r = projectRoute([geo(2, 179), geo(2, -179)], 400, 240)!;
  expect(r.points[0]!.x).toBeLessThan(r.points[1]!.x);
  expect(r.points[0]!.y).toBe(120);
  expect(r.km).toBeCloseTo(222.3, 0);
});
it("keeps labels within the panel, hiding duplicates or long titles without moving their pins", () => {
  const points = [{ x: 46, y: 145 }, { x: 52, y: 145 }, undefined, { x: 190, y: 62 }];
  const result = labelPositions(points, ["起点", "第二次", "无坐标", "长".repeat(28)], 285, 230);
  expect(result[0]?.x).toBe(46);
  expect(result[2]).toBeUndefined();
  expect(result[3]).toBeUndefined();
  expect(points[1]).toEqual({ x: 52, y: 145 });
});
it("wraps long routes within the mobile canvas in either direction", () => {
  for (const width of [280, 480, 640]) {
    const { height, points } = orderLayout(23, width);
    expect(points).toHaveLength(23);
    expect(points.every((p) => p.x > 30 && p.x < width - 30 && p.y > 0 && p.y < height - 40)).toBe(
      true
    );
    expect(points.some((p, i) => i > 0 && p.x < points[i - 1]!.x)).toBe(true);
  }
});
