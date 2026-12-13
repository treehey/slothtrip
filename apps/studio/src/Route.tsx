import { useRef, useState, useLayoutEffect } from "react";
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

export function Route({ plan, preferGeo = false }: { plan: PlanData; preferGeo?: boolean }) {
  const { state, dispatch } = useStudio();
  const selected = state.selection.selectedItemId;
  const [mode, show] = useState<"order" | "geo" | "all">(preferGeo ? "geo" : "order");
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
  const compactChart = projectRoute(locations, width, 250);
  const expand = compactChart && compactChart.groups.length < compactChart.count;
  const chartHeight = expand ? 310 : 250;
  const projection = expand ? projectRoute(locations, width, chartHeight) : compactChart;
  const geo = mode === "geo" ? projection : undefined;
  const points = geo?.points ?? layout.points;
  const height = geo ? chartHeight : layout.height;
  const current = mode === "all" ? "all" : geo ? "geo" : "order";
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
    <section className="route" aria-label="路线图" ref={container}>
      <div className="route-bar row between">
        <div className="row" role="group" aria-label="路线范围">
          <button aria-pressed={current === "order"} onClick={() => show("order")}>
            游览顺序
          </button>
          {projection && (
            <button aria-pressed={current === "geo"} onClick={() => show("geo")}>
              相对方位
            </button>
          )}
          {plan.days.length > 1 && (
            <button aria-pressed={current === "all"} onClick={() => show("all")}>
              全程一览
            </button>
          )}
        </div>
        {geo?.km !== undefined ? (
          <span className="direct-km">
            直线合计约 <b>{geo.km.toFixed(1)} km</b>
          </span>
        ) : (
          <Icon name="route" size={20} />
        )}
      </div>
      {mode === "all" ? (
        <div className="route-overview">
          {plan.overview.map((day, i) => (
            <button
              key={day.id}
              aria-current={day.id === plan.day?.id ? "date" : undefined}
              onClick={() => {
                void dispatch({ type: "select-day", dayId: day.id });
                show("order");
              }}
            >
              <b>第 {i + 1} 天</b>
              <span>{day.titles.join(" → ") || "留白"}</span>
              <Icon name="right" size={16} />
            </button>
          ))}
        </div>
      ) : (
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
