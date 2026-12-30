import { useEffect, useRef, useState } from "react";
import type { Camera } from "./layout.js";
import { tileGrid } from "./mercator.js";
import type { Cell } from "./tiles.js";
import type { Point } from "../app/route.js";

export function WorldSurface({
  camera,
  width,
  height,
  avoid
}: {
  camera: Camera;
  width: number;
  height: number;
  avoid: Point[];
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [retry, again] = useState(0);
  // Repaint already fetched cells during panning. Only issue new requests after motion settles.
  const recent = useRef(new Map<string, Cell>());
  const painter = useRef<typeof import("./tiles.js").paint | undefined>(undefined);
  const [status, report] = useState("正在载入底图…");
  const {
    center: { x, y },
    scale
  } = camera;
  const obstacles = JSON.stringify(avoid.map((p) => [Math.round(p.x), Math.round(p.y)]));
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    ctx.canvas.width = Math.round(width * ratio);
    ctx.canvas.height = Math.round(height * ratio);
    ctx.scale(ratio, ratio);
    const grid = tileGrid({ center: { x, y }, scale }, width, height);
    const cells = new Map<string, Cell>();
    let stopped = false;
    let frame = 0;
    const draw = (paint: typeof import("./tiles.js").paint) => {
      if (stopped) return;
      ctx.fillStyle = "#f4f1e8";
      ctx.fillRect(0, 0, width, height);
      const labels = grid.flatMap((c) => {
        const cell = cells.get(c.key);
        if (!cell) return [];
        paint(ctx, cell, c.x, c.y, c.edge);
        return cell.labels.map((l) => ({
          ...l,
          x: c.x + (l.x * c.edge) / 512,
          y: c.y + (l.y * c.edge) / 512
        }));
      });
      const used: [number, number, number][] = JSON.parse(obstacles).map(([a, b]: number[]) => [
        a,
        b,
        40
      ]);
      const seen = new Set<string>();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      for (const l of labels.sort((a, b) => b.weight - a.weight)) {
        if (
          seen.has(l.text) ||
          l.x < 20 ||
          l.x > width - 22 ||
          l.y < 14 ||
          l.y > height - 26 ||
          (l.y < 135 && l.x > width - 70)
        )
          continue;
        const size = l.weight === 5 ? 14 : l.weight >= 3 ? 12 : 11;
        ctx.font = `${l.weight >= 3 ? 600 : 500} ${size}px "PingFang SC","Microsoft YaHei UI",system-ui,sans-serif`;
        const half = ctx.measureText(l.text).width / 2;
        if (
          half > 82 ||
          l.x < half + 6 ||
          l.x + half + 4 > width ||
          used.some(([a, b, w]) => Math.abs(a - l.x) < w + half + 16 && Math.abs(b - l.y) < 32)
        )
          continue;
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = "#f4f1e8ee";
        ctx.strokeText(l.text, l.x, l.y);
        ctx.fillStyle = l.weight === 3 ? "#35728c" : l.weight >= 4 ? "#4a6258" : "#787d71";
        ctx.fillText(l.text, l.x, l.y);
        seen.add(l.text);
        used.push([l.x, l.y, half]);
      }
    };
    if (painter.current && recent.current.size) {
      for (const cell of grid) {
        const old = recent.current.get(cell.key);
        if (old) cells.set(cell.key, old);
      }
      if (cells.size) draw(painter.current);
    }
    const timer = setTimeout(async () => {
      if (stopped) return;
      try {
        const { paint, tile } = await import("./tiles.js");
        if (stopped) return;
        painter.current = paint;
        const requests = [...new Set(grid.map((c) => c.key))].filter((k) => !cells.has(k));
        if (requests.length) report("正在载入底图…");
        recent.current = cells;
        let failed = false;
        await Promise.all(
          Array.from({ length: Math.min(4, requests.length) }, async () => {
            while (requests.length && !stopped) {
              const key = requests.shift()!;
              try {
                const c = await tile(key);
                if (stopped) return;
                cells.set(key, c);
                cancelAnimationFrame(frame);
                frame = requestAnimationFrame(() => draw(paint));
              } catch {
                failed = true;
                break;
              }
            }
          })
        );
        if (!stopped)
          report(failed ? (cells.size ? "部分底图未载入" : "底图未载入，仍可编辑") : "");
      } catch {
        if (!stopped) report("底图未载入，仍可编辑");
      }
    }, 75);
    return () => {
      stopped = true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [x, y, scale, width, height, retry, obstacles]);
  return (
    <>
      <canvas
        ref={canvas}
        className="world-canvas"
        data-loaded={status === ""}
        aria-hidden="true"
      />
      {status && (
        <div className="tile-status" role="status">
          {status}{" "}
          {!status.startsWith("正在") && (
            <button
              onClick={() => {
                report("正在载入底图…");
                again(retry + 1);
              }}
            >
              重试
            </button>
          )}
        </div>
      )}
    </>
  );
}
export function WorldCredit() {
  return (
    <span className="map-attribution world-credit">
      <a href="https://openfreemap.org/" rel="noreferrer" target="_blank">
        OpenFreeMap
      </a>{" "}
      ·{" "}
      <a href="https://openmaptiles.org/" rel="noreferrer" target="_blank">
        © OpenMapTiles
      </a>{" "}
      ·{" "}
      <a href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">
        © OpenStreetMap
      </a>{" "}
      ·{" "}
      <a href={new URL("./credits.txt", import.meta.url).href} target="_blank" rel="noreferrer">
        数据来源
      </a>
    </span>
  );
}
