import { useRef, useState, useLayoutEffect, useEffect } from "react";
import type { Geo } from "@slothtrip/schema";
import { fetchAtlas, fitsAtlas, type Atlas } from "./maps/atlas.js";
import { InteractiveMap } from "./maps/WestLake.js";
import type { Roads } from "./maps/useRoads.js";
import { usable } from "./maps/mercator.js";
import { loadPlaces } from "./maps/gazetteer.js";
import { PlaceSearch } from "./maps/PlaceSearch.js";
import { useWorldEnabled, setWorldEnabled } from "./maps/preference.js";
import { useDraggable, useDroppable } from "@dnd-kit/react";
import type { PlanData, Stop } from "./app/plan.js";
import { orderLayout, projectRoute, labelPositions, type Point } from "./app/route.js";
import { useStudio } from "./app/useStudio.js";
import { Icon } from "./ui/Icon.js";

function Connector({ a, b, geo }: { a: Point; b: Point; geo: boolean }) {
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  const turn = a.x === b.x && !geo;
  const bend = turn ? (a.x > 100 ? 54 : -54) : 0;
  const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return (
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth={2.3}>
      <path
        d={
          turn
            ? `M ${a.x} ${a.y} C ${a.x + bend} ${a.y} ${b.x + bend} ${b.y} ${b.x} ${b.y}`
            : `M ${a.x} ${a.y} L ${b.x} ${b.y}`
        }
      />
      {Math.hypot(a.x - b.x, a.y - b.y) > 46 && (
        <path
          d="M-4 -5 2 0 -4 5"
          transform={`translate(${x + 0.75 * bend} ${y}) rotate(${angle})`}
          strokeLinejoin="round"
        />
      )}
    </g>
  );
}

function OrderNode({
  stop,
  index,
  point,
  stride
}: {
  stop: Stop;
  index: number;
  point: Point;
  stride: number;
}) {
  const { state, dispatch } = useStudio();
  const { item } = stop;
  const { ref, isDragging } = useDraggable({ id: "node/" + item.id });
  const { ref: dropRef, isDropTarget } = useDroppable({ id: "route/" + item.id });
  const selected = item.id === state.selection.selectedItemId;
  return (
    <div
      ref={dropRef}
      className={"route-station" + (isDropTarget ? " hovered" : "")}
      style={{ left: point.x, top: point.y, width: stride - 4 }}
    >
      <button
        ref={ref}
        type="button"
        aria-label={`第 ${index + 1} 站 ${item.title}`}
        title={item.title}
        aria-current={selected ? "step" : undefined}
        className={"route-node" + (isDragging ? " lifting" : "")}
        onClick={() => dispatch({ type: "select-item", itemId: item.id })}
      >
        <span className={"route-dot" + (item.priority === "must" ? " favorite" : "")}>
          {index + 1}
        </span>
        <span className="route-name">{item.title}</span>
      </button>
    </div>
  );
}

export function Route({
  roads,
  plan,
  preferGeo = false,
  all,
  setOverview,
  pick
}: {
  plan: PlanData;
  roads: Roads;
  preferGeo?: boolean;
  all: boolean;
  setOverview: (value: boolean) => void;
  pick: (point: Geo) => void;
}) {
  const { state, dispatch } = useStudio();
  const selected = state.selection.selectedItemId;
  const large = state.selection.mode === "map";
  const [detail, setDetail] = useState<"order" | "geo" | "auto">("auto");
  const mode = all ? "all" : detail;
  function show(value: typeof mode) {
    setOverview(value === "all");
    setDetail(value === "all" ? "auto" : value);
  }
  const [atlas, setAtlas] = useState<Atlas | null>();
  const [width, setWidth] = useState(400);
  const container = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = container.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const { items } = plan;
  const layout = orderLayout(items.length, width);
  const locations = items.map((s) => s.place?.geo);
  const local = fitsAtlas(locations);
  const overview =
    mode === "all" && fitsAtlas(plan.overview.flatMap((d) => d.route.map((s) => s.geo)));
  const eligible = mode === "all" ? overview : local;
  const globalAllowed = useWorldEnabled(plan.trip.id);
  const [center, centerOn] = useState<Geo>();
  const [term, search] = useState("");
  // A city can center the map when none of today's stops matched. It must
  // never stand in for a stop, become an exported coordinate or create a leg.
  const cities = new Set(items.map((s) => s.place?.city).filter(Boolean));
  const city = cities.size === 1 && !locations.some(Boolean) ? [...cities][0] : undefined;
  useEffect(() => {
    if (!globalAllowed || center || !city || all) return;
    let live = true;
    void loadPlaces().then(
      (db) => {
        const where = db.city(city) ?? db.context(city);
        if (live && where) centerOn(where);
      },
      () => {
        /* manual entry remains available */
      }
    );
    return () => {
      live = false;
    };
  }, [globalAllowed, city, center, all]);
  const canShowWorld =
    !eligible &&
    (!!center ||
      (all
        ? plan.overview.some((d) => d.route.some((s) => usable(s.geo)))
        : locations.some(usable)));
  const world = globalAllowed && canShowWorld && mode !== "order" && mode !== "geo";
  useEffect(() => {
    if (!eligible || atlas !== undefined) return;
    let mounted = true;
    void fetchAtlas().then(
      (data) => {
        if (mounted) setAtlas(data);
      },
      () => {
        if (mounted) setAtlas(null);
      }
    );
    return () => {
      mounted = false;
    };
  }, [eligible, atlas]);
  const loading = eligible && mode !== "order" && atlas === undefined;
  const map = world || !!(eligible && mode !== "order" && atlas);
  const compactChart = projectRoute(locations, width, 250);
  const expand = compactChart && compactChart.groups.length < compactChart.count;
  const chartHeight = expand ? 310 : 250;
  const projection = expand ? projectRoute(locations, width, chartHeight) : compactChart;
  const geo =
    !map && !loading && (mode === "geo" || (mode === "auto" && (preferGeo || large || local)))
      ? projection
      : undefined;
  const points = geo?.points ?? layout.points;
  const height = geo ? chartHeight : layout.height;
  const current = mode === "all" ? "all" : loading || map || geo ? "geo" : "order";
  const labels =
    geo && geo.groups.length === items.length
      ? labelPositions(
          points,
          items.map((s) => s.item.title),
          width,
          chartHeight
        )
      : [];
  const needsKey = labels.length !== items.length || labels.some((p) => !p);
  return (
    <section className={"route" + (map ? " mapped" : "")} aria-label="路线图" ref={container}>
      <div className="route-bar row between">
        <div className="row" role="group" aria-label="路线范围">
          {local && atlas !== null && (
            <button aria-pressed={current === "geo"} onClick={() => show("geo")}>
              路线地图
            </button>
          )}
          {!local && (center || locations.some(usable)) && globalAllowed && (
            <button aria-pressed={world && !all} onClick={() => show("auto")}>
              全球地图
            </button>
          )}
          <button aria-pressed={current === "order"} onClick={() => show("order")}>
            游览顺序
          </button>
          {projection && (!local || atlas === null) && (
            <button aria-pressed={!world && current === "geo"} onClick={() => show("geo")}>
              相对方位
            </button>
          )}
          {plan.days.length > 1 && (
            <button aria-pressed={current === "all"} onClick={() => show("all")}>
              全程一览
            </button>
          )}
        </div>
        {map ? (
          <span className="compass">↑ 北</span>
        ) : geo?.km !== undefined ? (
          <span className="direct-km">
            直线合计约 <b>{geo.km.toFixed(1)} km</b>
          </span>
        ) : (
          <Icon name="route" size={20} />
        )}
      </div>
      {canShowWorld && !globalAllowed && (
        <div className="enable-world">
          <button
            className="secondary"
            onClick={() => {
              setWorldEnabled(plan.trip.id, true);
              if (!all) show("auto");
            }}
          >
            打开全球地图
          </button>
          <span>OpenFreeMap 会收到当前区域的图块请求，不含攻略或行程。</span>
        </div>
      )}
      {(large || globalAllowed) && !canShowWorld && !eligible && !all && (
        <div className="map-center-search">
          <label>
            在地图上找位置
            <input
              placeholder="输入城市或地标，例如京都"
              value={term}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <small>
            选择地图中心后，点「待定位」下的站点补位置。OpenFreeMap 会收到该区域的图块请求。
          </small>
          <PlaceSearch
            term={term}
            select={(hit) => {
              centerOn(hit.geo);
              setWorldEnabled(plan.trip.id, true);
              show("auto");
            }}
          />
        </div>
      )}
      {loading && (
        <div
          className="atlas-loader"
          style={{ minHeight: large ? (width < 450 ? 450 : 552) : width < 450 ? 390 : 424 }}
          role="status"
        >
          正在打开西湖地图…
        </div>
      )}
      {eligible && atlas === null && (
        <p className="route-help" role="status">
          底图加载失败，仍可调整路线。 <button onClick={() => setAtlas(undefined)}>重试底图</button>
        </p>
      )}
      {map && (
        <InteractiveMap
          roads={roads}
          key={(world ? "world" : "local") + (mode === "all" ? "all" : "day")}
          atlas={world ? undefined : (atlas ?? undefined)}
          center={center}
          plan={plan}
          width={width}
          large={large}
          all={mode === "all"}
          pick={pick}
          focus={() => setOverview(false)}
        />
      )}
      {mode === "all" ? (
        <div className="route-overview">
          {plan.overview.map((day, i) => (
            <button
              key={day.id}
              aria-current={day.id === plan.day?.id ? "date" : undefined}
              onClick={() => {
                void dispatch({ type: "select-day", dayId: day.id });
                show("auto");
              }}
            >
              <b>第 {i + 1} 天</b>
              <span>{day.titles.join(" → ") || "留白"}</span>
              <Icon name="right" size={16} />
            </button>
          ))}
        </div>
      ) : map || loading ? null : (
        <>
          <div className={"route-sheet" + (geo ? " geographic" : "")}>
            <div className="route-track" style={{ height }}>
              <svg aria-hidden="true" width="100%" height={height} className="route-trace">
                {points.map((p, i) => {
                  const previous = points[i - 1];
                  return p && previous ? (
                    <Connector key={i} a={previous} b={p} geo={!!geo} />
                  ) : null;
                })}
              </svg>
              {geo ? (
                <>
                  <span className="north">↑ 北</span>
                  {geo.groups.map(({ point, indices }) => {
                    const focused = indices.find((i) => items[i]?.item.id === selected);
                    const index = focused ?? indices[0]!;
                    const namePosition = labels[index];
                    const next =
                      focused === undefined
                        ? index
                        : indices[(indices.indexOf(focused) + 1) % indices.length]!;
                    const label = indices
                      .map((i) => `${i + 1} · ${items[i]!.item.title}`)
                      .join(" / ");
                    return (
                      <button
                        key={indices[0]}
                        className={
                          "route-dot geo-node" +
                          (items[index]?.item.priority === "must" ? " favorite" : "")
                        }
                        title={label}
                        aria-label={label}
                        aria-pressed={focused !== undefined}
                        style={{ left: point.x, top: point.y }}
                        onClick={() =>
                          dispatch({ type: "select-item", itemId: items[next]!.item.id })
                        }
                      >
                        {index + 1}
                        {namePosition && (
                          <span
                            aria-hidden="true"
                            className="geo-label"
                            style={{
                              left: 14 + namePosition.x - point.x,
                              top: 14 + namePosition.y - point.y
                            }}
                          >
                            {items[index]!.item.title}
                          </span>
                        )}
                        {indices.length > 1 && <sup>+{indices.length - 1}</sup>}
                      </button>
                    );
                  })}
                </>
              ) : (
                items.map((stop, i) => (
                  <OrderNode
                    key={stop.item.id}
                    stop={stop}
                    point={layout.points[i]!}
                    stride={layout.stride}
                    index={i}
                  />
                ))
              )}
            </div>
          </div>
          {geo && needsKey && (
            <div className="geo-key">
              {items.map((s, i) => (
                <button
                  key={s.item.id}
                  aria-pressed={s.item.id === selected}
                  onClick={() => dispatch({ type: "select-item", itemId: s.item.id })}
                >
                  {i + 1} · {s.item.title}
                  {points[i] ? "" : "（未绘制）"}
                </button>
              ))}
            </div>
          )}
          <p className="route-help">
            {geo
              ? geo.count === items.length
                ? "按坐标直线连点，不代表道路。拖动下方日程可调整路线。"
                : `${geo.crs} · ${geo.count}/${items.length} 站有可比坐标，仅连相邻站的直线，实际道路请另行核对。`
              : items.length
                ? "拖动站号排序，点站名编辑。示意线不代表距离。"
                : "先加一个想去的地方，或从备选中挑选。"}
          </p>
        </>
      )}
    </section>
  );
}
