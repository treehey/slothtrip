import { describe, it, expect } from "vitest";
import type { Geo } from "@slothtrip/schema";
import { parseRoad, roadGroups, roadUrl, type RoadDay } from "./roads.js";
const point = (longitude: number): Geo => ({ latitude: 30, longitude, crs: "WGS84" });
function day(points: (Geo | undefined)[]): RoadDay {
  return {
    id: "day",
    titles: [],
    route: points.map((geo, index) => ({
      id: "stop_" + index,
      title: "地点",
      geo,
      mode: undefined
    }))
  };
}
describe("on-demand road geometry", () => {
  it("splits at missing and non-WGS84 stops, with one shared endpoint across long batches", () => {
    const a = point(104),
      b = point(104.01);
    const chunks = roadGroups(day([a, b, undefined, a, { ...a, crs: "GCJ02" }, b, a]));
    expect(chunks).toEqual([
      { start: 0, points: [a, b] },
      { start: 5, points: [b, a] }
    ]);
    expect(
      roadGroups(day(Array.from({ length: 26 }, (_, i) => point(104 + i / 100)))).map((c) => [
        c.start,
        c.points.length
      ])
    ).toEqual([
      [0, 24],
      [23, 3]
    ]);
    expect(roadUrl("car", [a, b])).toContain(
      "routed-car/route/v1/car/104.00000,30.00000;104.01000,30.00000"
    );
  });
  it("rejects missing legs, distant snap points, negative time or invalid coordinates", () => {
    const geo = [point(104), point(104.01)];
    const sample = (x: number, duration: number) => ({
      code: "Ok",
      routes: [
        {
          legs: [
            {
              distance: 1300,
              duration,
              steps: [
                {
                  geometry: {
                    coordinates: [
                      [x, 30],
                      [104.01, 30]
                    ]
                  }
                }
              ]
            }
          ]
        }
      ]
    });
    expect(parseRoad(sample(104, 200), geo)[0]?.meters).toBe(1300);
    expect(() => parseRoad(sample(105, 200), geo)).toThrow();
    expect(() => parseRoad(sample(104, -1), geo)).toThrow();
    expect(() => parseRoad(sample(NaN, 200), geo)).toThrow();
    expect(() => parseRoad(sample(104, 200), geo.concat(point(105)))).toThrow();
  });
});
