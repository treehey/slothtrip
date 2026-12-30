import { useId, useState, useLayoutEffect, useRef } from "react";
import {
  selectOrderedDays,
  selectOrderedItemsForDay,
  type WorkspaceDocument
} from "@slothtrip/core";
import { fitsAtlas } from "./atlas.js";
import { mercator, worldBounds, worldView, usable } from "./mercator.js";
import { WorldSurface, WorldCredit } from "./WorldSurface.js";
import { atlasSource } from "./gazetteer.js";
import { lookupNotice, osmCreditUrl } from "./onlineGeocode.js";
import "./world.css";

export function PreviewMap({
  draft,
  enabled,
  onOnlineLookup,
  onlineBusy = false,
  onlineNote = ""
}: {
  draft: WorkspaceDocument;
  enabled: boolean;
  onOnlineLookup?: () => void;
  onlineBusy?: boolean;
  onlineNote?: string;
}) {
  const days = selectOrderedDays(draft);
  const lookupHint = useId();
  const [which, select] = useState(0);
  const viewport = useRef<HTMLDivElement>(null);
  const [w, resize] = useState(462);
  const items = days.flatMap((d, i) =>
    selectOrderedItemsForDay(draft, d.id).map((item, index) => ({
      i,
      index,
      title: item.title,
      geo: draft.placesById[item.place_id ?? ""]?.geo
    }))
  );
  const missing = items.filter((s) => !s.geo);
  const used = items.filter((s) => s.i === which);
  const height = 196;
  const pts = used.map((s) => (usable(s.geo) ? mercator(s.geo) : undefined));
  const bounds = pts.flatMap((p) => (p ? [p] : []));
  const draw = enabled && bounds.length > 0 && !fitsAtlas(items.map((s) => s.geo));
  const camera = worldBounds(bounds, w, height);
  const view = worldView(camera, w, height);
  const pins = pts.map((p) => (p ? view.project(p) : undefined));
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || !draw || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([e]) => {
      if (e && e.contentRect.width) resize(Math.round(e.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [draw]);
  const canMap = enabled && items.some((s) => usable(s.geo)) && !fitsAtlas(items.map((s) => s.geo));
  const allUnlocated = Object.values(draft.placesById).filter((p) => !p.geo);
  const usedOsm = Object.values(draft.placesById).some((p) =>
    p.sources?.some((s) => s.title?.startsWith("OpenStreetMap · Photon"))
  );
  return (
    <div className="geo-review">
      {canMap && (
        <>
          <div className="preview-date">
            {days.map((d, i) => (
              <button key={d.id} aria-pressed={i === which} onClick={() => select(i)}>
                第 {i + 1} 天
              </button>
            ))}
          </div>
          {draw ? (
            <div className="atlas-view preview-globe" ref={viewport} aria-label="路线位置预览">
              <WorldSurface
                camera={camera}
                width={w}
                height={height}
                avoid={pins.flatMap((p) => (p ? [p] : []))}
              />
              <svg width="100%" height={height} aria-hidden="true">
                {pins.map((p, i) => {
                  const a = pins[i - 1];
                  return a && p ? (
                    <line
                      key={i}
                      x1={a.x}
                      y1={a.y}
                      x2={p.x}
                      y2={p.y}
                      stroke="#166450"
                      strokeWidth="2.6"
                      strokeDasharray="6 4"
                    />
                  ) : null;
                })}
              </svg>
              {pins.map(
                (p, i) =>
                  p && (
                    <span
                      className="preview-pin"
                      title={used[i]!.title}
                      key={i}
                      style={{ left: p.x, top: p.y }}
                    >
                      {i + 1}
                    </span>
                  )
              )}
              <WorldCredit />
            </div>
          ) : (
            <small>这一天还没有可绘制的 WGS84 坐标。</small>
          )}
          {draw && <small>编号对应当天的路线顺序，虚线仅连接相邻地点。</small>}
        </>
      )}
      {(missing.length > 0 || (onOnlineLookup && allUnlocated.length > 0)) && (
        <div className="unlocated-note">
          {missing.length > 0 ? (
            <div>
              待定位 {missing.length} 站 ·{" "}
              {missing
                .slice(0, 4)
                .map((p) => p.title)
                .join("、")}
              {missing.length > 4 ? "等" : ""}。导入后可以查地名或选点。
            </div>
          ) : (
            <div>备选中有 {allUnlocated.length} 处待定位地点。</div>
          )}
          {onOnlineLookup && allUnlocated.length > 0 && (
            <>
              <small id={lookupHint}>{lookupNotice}</small>
              <button
                type="button"
                className="secondary"
                aria-describedby={lookupHint}
                disabled={onlineBusy}
                onClick={onOnlineLookup}
              >
                {onlineBusy
                  ? onlineNote || "正在联网补全地名…"
                  : missing.length
                    ? "联网补全待定位地点（OpenStreetMap）"
                    : "联网补全备选地点（OpenStreetMap）"}
              </button>
            </>
          )}
        </div>
      )}
      {!onlineBusy && onlineNote && (
        <small className="geo-source" role="status">
          {onlineNote}
        </small>
      )}
      {Object.values(draft.placesById).some(
        (p) => p.match_status === "auto_matched" && !fitsAtlas([p.geo])
      ) && (
        <small className="geo-source">
          地名取自{" "}
          <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer">
            Wikidata
          </a>{" "}
          与{" "}
          <a href={atlasSource} target="_blank" rel="noreferrer">
            Atlas of China
          </a>
          （CC BY 4.0）
          {usedOsm && (
            <>
              ，在线补全取自{" "}
              <a href={osmCreditUrl} target="_blank" rel="noreferrer">
                OpenStreetMap
              </a>
              （Photon）
            </>
          )}
          。
        </small>
      )}
    </div>
  );
}
