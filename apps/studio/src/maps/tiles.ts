import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

// Fetch only visible cells. The server receives tile numbers, never routes or place names.
const root = "https://tiles.openfreemap.org/planet";
let version: Promise<string> | undefined;
async function get(url: string) {
  const response = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("Map unavailable");
  return response;
}
function base() {
  if (!version)
    version = get(root)
      .then((r) => r.json())
      .then((data) => {
        const template = String(data?.tiles?.[0]);
        if (
          !/^https:\/\/tiles\.openfreemap\.org\/planet\/[a-zA-Z0-9_-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/u.test(
            template
          )
        )
          throw new Error("Unknown tile source");
        return template.split("{z}")[0]!;
      })
      .catch((err) => {
        version = undefined;
        throw err;
      });
  return version;
}

type Label = { text: string; x: number; y: number; weight: number };
type Shape = { path: Path2D; fill?: string; stroke?: string; size: number };
export type Cell = { shapes: Shape[]; labels: Label[] };
function decode(bytes: ArrayBuffer): Cell {
  const data = new VectorTile(new PbfReader(new Uint8Array(bytes)));
  const paths = new Map<number, Shape>();
  const labels: Label[] = [];
  for (const id of [
    "landcover",
    "landuse",
    "park",
    "water",
    "waterway",
    "building",
    "transportation",
    "place",
    "poi",
    "water_name",
    "transportation_name"
  ]) {
    const layer = data.layers[id];
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      const p = feature.properties;
      const kind = String(p.class ?? "");
      let key = 0,
        fill: string | undefined,
        stroke: string | undefined,
        size = 1;
      const scale = 512 / layer.extent;
      if (id === "place" || id === "poi" || id.endsWith("_name")) {
        const text = String(p["name:zh-Hans"] || p["name:zh"] || p.name || p["name:en"] || "");
        if (!text || text.length > 18 || Number(p.rank) > 18) continue;
        if (
          id === "poi" &&
          !/attraction|museum|park|railway|station|theatre|college|stadium|university|monument|castle|zoo|art_gallery/u.test(
            kind
          )
        )
          continue;
        const geometry = feature.loadGeometry()[0];
        const a = geometry?.[Math.floor(geometry.length / 2)];
        if (!a || a.x < 0 || a.y < 0 || a.x > layer.extent || a.y > layer.extent) continue;
        const weight =
          id === "place"
            ? /city|town|capital/u.test(kind)
              ? 5
              : 4
            : id === "water_name"
              ? 3
              : id === "poi"
                ? 2
                : 1;
        labels.push({ text, x: a.x * scale, y: a.y * scale, weight });
        continue;
      }
      if (id === "park" || id === "landuse" || id === "landcover") {
        if (
          id === "park" ||
          /park|grass|forest|wood|scrub|garden|cemetery|farmland|meadow|recreation|pitch|stadium|wetland|orchard/u.test(
            kind
          )
        ) {
          key = /forest|wood/u.test(kind) ? 3 : 4;
          fill = key === 3 ? "#cbe0c0" : "#dcebd0";
        } else if (/commercial|retail|hospital|school|university|industrial/u.test(kind)) {
          key = 2;
          fill = "#efe9df";
        } else continue;
      } else if (id === "water") {
        key = 6;
        fill = "#b7dee7";
      } else if (id === "waterway") {
        key = 7;
        stroke = "#aed7e1";
        size = kind === "river" ? 3 : 1.4;
      } else if (id === "building") {
        key = 8;
        fill = "#ebe5da";
      } else if (id === "transportation") {
        if (feature.type !== 2 || p.brunnel === "tunnel") continue;
        if (kind === "rail" || kind === "transit") {
          key = 10;
          stroke = "#cfc9be";
          size = 1.3;
        } else if (/motorway|trunk|primary/u.test(kind)) {
          key = 16;
          stroke = "#f4e1b8";
          size = 4.6;
        } else if (/secondary|tertiary/u.test(kind)) {
          key = 14;
          stroke = "#fdfbf5";
          size = 3.6;
        } else if (/minor|residential|unclassified|service/u.test(kind)) {
          key = 12;
          stroke = "#faf7f0";
          size = 2;
        } else if (/path|track|footway|pedestrian/u.test(kind)) {
          key = 11;
          stroke = "#f7f3ea";
          size = 1;
        } else continue;
      } else continue;
      if (fill && feature.type !== 3) continue;
      if (!paths.has(key)) paths.set(key, { path: new Path2D(), fill, stroke, size });
      const path = paths.get(key)!.path;
      for (const line of feature.loadGeometry()) {
        for (const [j, point] of line.entries()) {
          if (!j) path.moveTo(point.x * scale, point.y * scale);
          else path.lineTo(point.x * scale, point.y * scale);
        }
        if (fill) path.closePath();
      }
    }
  }
  return { shapes: [...paths].sort(([a], [b]) => a - b).map(([, s]) => s), labels };
}

const cache = new Map<string, Promise<Cell>>();
export async function tile(key: string) {
  const prefix = await base();
  if (cache.has(key)) return cache.get(key)!;
  if (cache.size >= 40) cache.delete(cache.keys().next().value!);
  const cell = get(prefix + key + ".pbf")
    .then((r) => r.arrayBuffer())
    .then(decode)
    .catch((e) => {
      cache.delete(key);
      version = undefined;
      throw e;
    });
  cache.set(key, cell);
  return cell;
}

export function paint(
  ctx: CanvasRenderingContext2D,
  cell: Cell,
  x: number,
  y: number,
  edge: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(Math.floor(x), Math.floor(y), Math.ceil(edge) + 1, Math.ceil(edge) + 1);
  ctx.clip();
  ctx.translate(x, y);
  const scale = edge / 512;
  ctx.scale(scale, scale);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const shape of cell.shapes) {
    if (shape.fill) {
      ctx.fillStyle = shape.fill;
      ctx.fill(shape.path);
    } else if (shape.stroke) {
      ctx.lineWidth = shape.size / Math.sqrt(scale);
      if (shape.size >= 3.5) {
        ctx.strokeStyle = "#e2d7c4";
        ctx.lineWidth += 1.4 / scale;
        ctx.stroke(shape.path);
        ctx.lineWidth -= 1.4 / scale;
      }
      ctx.strokeStyle = shape.stroke;
      ctx.stroke(shape.path);
    }
  }
  ctx.restore();
}
