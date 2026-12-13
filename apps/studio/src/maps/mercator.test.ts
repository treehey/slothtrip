import { it, expect } from "vitest";
import { mercator, coordinates, worldView, worldBounds, tileGrid, usable } from "./mercator.js";
it("keeps a cross-date-line itinerary local, north up, with bounded tile requests", () => {
  const a = mercator({ longitude: 179.7, latitude: 38.8 }),
    b = mercator({ longitude: -179.8, latitude: 39 });
  const camera = worldBounds([a, b], 380, 342);
  const view = worldView(camera, 380, 342);
  const p = view.project(a),
    q = view.project(b);
  expect(p.x).toBeGreaterThan(20);
  expect(q.x).toBeLessThan(340);
  expect(p.x).toBeLessThan(q.x);
  expect(p.y).toBeGreaterThan(q.y);
  const r = view.unproject(q);
  expect(coordinates(r.x, r.y)).toMatchObject({ longitude: -179.8, latitude: 39 });
  expect(tileGrid(camera, 380, 342).length).toBeLessThan(12);
  expect(usable({ latitude: 30, longitude: 120, crs: "GCJ02" })).toBe(false);
});
