import { memo, useRef, useState, useMemo } from "react";
import type { Geo } from "@slothtrip/schema";
import type { PlanData } from "../app/plan.js";
import { labelPositions, type Point } from "../app/route.js";
import { useStudio } from "../app/useStudio.js";
import { Icon } from "../ui/Icon.js";
import { atlasUrl, covered, creditUrl, locationAt, position, type Atlas } from "./atlas.js";
import { arrow, fit, contextLabels, limit, routeLines, viewport, type Camera } from "./layout.js";
import { WorldSurface, WorldCredit } from "./WorldSurface.js";
import { usable, mercator, worldBounds, clampWorld, worldView, coordinates } from "./mercator.js";
import { setWorldEnabled } from "./preference.js";
import type { Roads } from "./useRoads.js";
import { RoadPanel } from "./RoadPanel.js";
import "./map.css";

const Surface = memo(function Surface({ atlas }: { atlas: Atlas }) {
  const { woods, parks, water, trails, streets, avenues } = atlas.layers;
  return (
    <>
      <rect x="7500" y="1000" width="11500" height="10000" fill="#f3efe4" />
      <g fillRule="evenodd">
        <path d={parks} fill="#d5e8c8" />
        <path d={woods} fill="#b9d9b6" />
        <path d={water} fill="#abdce5" stroke="#88c7d4" vectorEffect="non-scaling-stroke" />
      </g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={trails} stroke="#fffdf1" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <path d={streets} stroke="#fff" strokeWidth="2.8" vectorEffect="non-scaling-stroke" />
        <path d={avenues} stroke="#d6c8a8" strokeWidth="5.6" vectorEffect="non-scaling-stroke" />
        <path d={avenues} stroke="#fff8dd" strokeWidth="4.1" vectorEffect="non-scaling-stroke" />
      </g>
    </>
  );
});

type Props = {
  roads: Roads;
  atlas?: Atlas;
  center?: Geo;
  plan: PlanData;
  width: number;
  large: boolean;
  all: boolean;
  pick: (point: Geo) => void;
  focus: () => void;
};

export function InteractiveMap({
  roads,
  atlas,
  center,
  plan,
  width,
  large,
  all,
  pick,
  focus
}: Props) {
  const valid = atlas ? covered : usable;
  const locate = atlas ? position : mercator;
  const view = atlas ? viewport : worldView;
  const coordinate = atlas ? locationAt : coordinates;
  const { state, dispatch } = useStudio();
  const selected = state.selection.selectedItemId;
  const [candidates, toggle] = useState(false);
  const [choosing, choose] = useState(false);
  const [correcting, correct] = useState<string>();
  const [error, fail] = useState(false);
  const [highlight, preview] = useState<string>();
  const [move, setMove] = useState<{ camera: Camera; selected?: string }>();
  const drag = useRef<{ x: number; y: number; camera: Camera; pointer: number }>(undefined);
  const current = plan.overview.find((d) => d.id === plan.day?.id)!;
  const extras = plan.candidates.flatMap((c) => {
    const geo = plan.places[c.place_id ?? ""]?.geo;
    return valid(geo) ? [{ id: c.id, name: c.title, point: locate(geo) }] : [];
  });
  const possible = candidates ? extras : [];
  const days = useMemo(() => (all ? plan.overview : [current]), [all, plan.overview, current]);
  const lines = useMemo(
    () =>
      days
        .flatMap((d) =>
          routeLines(atlas, d, atlas ? undefined : roads.active.get(d.id)).map((l) => ({
            ...l,
            active: d === current
          }))
        )
        .sort((a, b) => Number(a.active) - Number(b.active)),
    [atlas, days, current, roads.active]
  );
  const pins = days
    .flatMap((d) =>
      d.route.flatMap((s, i) =>
        valid(s.geo) ? [{ ...s, index: i, day: d, point: locate(s.geo) }] : []
      )
    )
    .sort((a, b) => Number(b.day === current) - Number(a.day === current));
  const bounds = [
    ...pins.map((p) => p.point),
    ...lines.flatMap((l) => l.leg?.path ?? []),
    ...possible.map((c) => c.point)
  ];
  const h = large ? (width < 450 ? 374 : 478) : width < 450 ? 314 : 350;
  const initial = atlas
    ? fit(bounds, width, h)
    : !bounds.length && center
      ? { center: mercator(center), scale: 2 ** 21 }
      : worldBounds(bounds, width, h);
  const active = pins.find((p) => p.id === selected);
  const camera =
    move && move.selected === selected
      ? move.camera
      : move && active
        ? { center: active.point, scale: move.camera.scale }
        : initial;
  const change = (next: Camera) =>
    setMove({ camera: atlas ? limit(next) : clampWorld(next), selected });
  const { project, unproject, transform, scaleWidth, meters } = view(camera, width, h);
  const candidatesOnMap = possible.map((c) => ({ ...c, ...project(c.point) }));
  const points = pins.map((p) => project(p.point));
  const titles = pins.map((p) => p.title);
  const labels = labelPositions(points, titles, width, h, [
    { x: width - 28, y: 76, w: 54, h: 150 },
    { x: 54, y: h - 18, w: 110, h: 34 },
    // 避让右下角地图归属条，避免窄屏下南侧站点标签被遮挡。
    { x: width - (atlas ? 116 : 150), y: h - 16, w: atlas ? 232 : 300, h: 34 },
    ...candidatesOnMap.map((p) => ({ ...p, w: 32, h: 32 }))
  ]);
  const groups: number[][] = [];
  points.forEach((point, i) => {
    const group = groups.find(
      ([j]) => Math.hypot(points[j!]!.x - point.x, points[j!]!.y - point.y) < 32
    );
    if (group) group.push(i);
    else groups.push([i]);
  });
  const labelsOnMap = atlas
    ? contextLabels(
        project,
        width,
        h,
        [...points, ...candidatesOnMap, ...labels.flatMap((l) => (l ? [l] : []))],
        titles
      )
    : [];
  const ready =
    !!atlas &&
    lines.length > 0 &&
    lines.every((l) => l.leg) &&
    days.every((d) => d.route.every((s) => covered(s.geo)));
  const total = lines.reduce((n, l) => n + (l.leg?.meters ?? 0), 0);
  const missing = days.reduce((n, d) => n + d.route.length, 0) - pins.length;
  const mappable = valid(coordinate(camera.center.x, camera.center.y));
  const unplaced = current.route.flatMap((s, i) => {
    const p = plan.items[i]?.place;
    return p && !s.geo ? [{ id: p.id, title: s.title }] : [];
  });
  const editable = plan.items.find((s) => s.item.id === selected)?.place;
  const target = plan.items.find((s) => s.place?.id === correcting);
  const correction = target?.place ? { id: target.place.id, title: target.item.title } : undefined;
  async function finishPick() {
    const geo = coordinate(camera.center.x, camera.center.y);
    if (correction) {
      const result = await dispatch({ type: "confirm-place-match", placeId: correction.id, geo });
      if (result.status !== "accepted") {
        fail(true);
        return;
      }
      correct(undefined);
    } else pick(geo);
    choose(false);
    focus();
    setMove(undefined);
  }
  const alt = possible.find((c) => c.id === highlight);
  const outline = (path: Point[]) => path.map((p) => p.x + "," + p.y).join(" ");
  const zoom = (factor: number) => change({ ...camera, scale: camera.scale * factor });
  function shift(dx: number, dy: number, start: Camera = camera) {
    change({
      ...start,
      center: view(start, width, h).unproject({ x: width / 2 - dx, y: h / 2 - dy })
    });
  }
  return (
    <div className={"local-map" + (atlas ? "" : " world-map")}>
      <div className="atlas-view" style={{ height: h }}>
        {!atlas && (
          <WorldSurface
            camera={camera}
            width={width}
            height={h}
            avoid={[...points, ...labels.flatMap((l) => (l ? [l] : []))]}
          />
        )}
        <div
          className="map-pan"
          aria-label={atlas ? "西湖离线地图" : "全球路线地图"}
          role="group"
          tabIndex={0}
          style={{ touchAction: move || choosing ? "none" : "pan-y" }}
          onKeyDown={(e) => {
            const step = 65;
            switch (e.key) {
              case "ArrowDown":
                shift(0, -step);
                break;
              case "ArrowUp":
                shift(0, step);
                break;
              case "ArrowLeft":
                shift(step, 0);
                break;
              case "ArrowRight":
                shift(-step, 0);
                break;
              case "+":
                zoom(1.45);
                break;
              case "-":
                zoom(1 / 1.45);
                break;
              default:
                return;
            }
            e.preventDefault();
          }}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            drag.current = { camera, x: e.clientX, y: e.clientY, pointer: e.pointerId };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const origin = drag.current;
            if (!origin || origin.pointer !== e.pointerId) return;
            const x = e.clientX - origin.x,
              y = e.clientY - origin.y;
            if (Math.hypot(x, y) > 3) shift(x, y, origin.camera);
          }}
          onPointerUp={(e) => {
            const origin = drag.current;
            if (!origin || origin.pointer !== e.pointerId) return;
            drag.current = undefined;
            if (!choosing || Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 3) return;
            const r = e.currentTarget.getBoundingClientRect();
            change({
              ...camera,
              center: unproject({ x: e.clientX - r.left, y: e.clientY - r.top })
            });
          }}
          onLostPointerCapture={() => {
            drag.current = undefined;
          }}
        >
          <svg aria-hidden="true" width="100%" height={h}>
            {atlas && (
              <g transform={transform}>
                <Surface atlas={atlas} />
              </g>
            )}
            {labelsOnMap.map((l) => (
              <text key={l.name} x={l.x} y={l.y} className={l.water ? "water-name" : ""}>
                {l.name}
              </text>
            ))}
            <g transform={transform} fill="none" strokeLinecap="round" strokeLinejoin="round">
              {lines.map(({ from, to, leg, id, active }) => {
                const path = leg?.path ?? [from, to];
                const coords = atlas ? path : path.map(project);
                const start = atlas ? from : project(from);
                const end = atlas ? to : project(to);
                const d = outline(coords);
                const tint = active ? "#106451" : "#7751a4";
                return (
                  <g
                    key={id}
                    className={leg ? (atlas ? "walking-leg" : "road-leg") : "straight-leg"}
                  >
                    <polyline
                      points={d}
                      stroke="#fffc"
                      vectorEffect="non-scaling-stroke"
                      strokeWidth={7}
                    />
                    <polyline
                      points={d}
                      stroke={tint}
                      vectorEffect="non-scaling-stroke"
                      strokeWidth={leg ? 4 : 2.7}
                      strokeDasharray={leg ? undefined : "5 6"}
                    />
                    {leg && (
                      <path
                        d={`M${start.x} ${start.y}L${coords[0]!.x} ${coords[0]!.y} M${end.x} ${end.y}L${coords.at(-1)!.x} ${coords.at(-1)!.y}`}
                        stroke={tint}
                        strokeDasharray="3 5"
                        vectorEffect="non-scaling-stroke"
                        strokeWidth={2.4}
                      />
                    )}
                  </g>
                );
              })}
            </g>
            {lines.map(({ id, leg, active, from, to }) => {
              const point = arrow(leg?.path ?? [from, to], project);
              if (!point) return null;
              return (
                <path
                  key={id}
                  d="M-4 -5 3 0 -4 5"
                  transform={point}
                  fill="none"
                  stroke={active ? "#106451" : "#7751a4"}
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}
          </svg>
        </div>
        {groups.map((indices) => {
          const i = indices.find((k) => pins[k]!.id === selected) ?? indices[0]!;
          const pin = pins[i]!;
          const point = points[i]!,
            label = labels[i] ?? indices.map((k) => labels[k]).find(Boolean);
          const groupTitle = indices.length > 1 ? `${pin.title} 等${indices.length}站` : pin.title;
          const primary = pin.day === current;
          const focused = selected === pin.id;
          const next = focused ? indices[(indices.indexOf(i) + 1) % indices.length]! : i;
          const name =
            (primary ? "" : "第 " + (plan.overview.indexOf(pin.day) + 1) + " 天 · ") +
            (pin.index + 1) +
            " · " +
            pin.title;
          return (
            <button
              key={pin.id}
              className={
                "route-dot geo-node" +
                (!primary
                  ? " other-day"
                  : plan.items[pin.index]?.item.priority === "must"
                    ? " favorite"
                    : "")
              }
              title={name}
              aria-label={name}
              aria-pressed={focused}
              style={{ left: point.x, top: point.y }}
              onClick={() => {
                focus();
                void dispatch({ type: "select-item", itemId: pins[next]!.id });
              }}
            >
              {pin.index + 1}
              {indices.length > 1 && <sup>+{indices.length - 1}</sup>}
              {label && (
                <span
                  aria-hidden="true"
                  className="geo-label"
                  style={{ left: 14 + label.x - point.x, top: 14 + label.y - point.y }}
                >
                  {groupTitle}
                </span>
              )}
            </button>
          );
        })}
        {candidatesOnMap.map((c) => (
          <button
            key={c.id}
            className="candidate-pin"
            title={c.name}
            aria-label={"备选 · " + c.name}
            aria-pressed={highlight === c.id}
            style={{ left: c.x, top: c.y }}
            onClick={() => preview(c.id)}
          >
            <Icon name="flag" size={16} />
          </button>
        ))}
        {choosing && (
          <span className="crosshair" aria-hidden="true">
            +
          </span>
        )}
        <span className="map-scale" style={{ width: scaleWidth }}>
          {meters >= 1000 ? `${Number((meters / 1000).toFixed(1))} km` : `${meters} m`}
        </span>
        <div className="map-tools">
          <button
            aria-label="放大地图"
            title="放大"
            disabled={camera.scale >= (atlas ? 1.85 : 2 ** 26)}
            onClick={() => zoom(1.5)}
          >
            <Icon name="plus" />
          </button>
          <button
            aria-label="缩小地图"
            title="缩小"
            disabled={camera.scale <= (atlas ? 0.012 : 220)}
            onClick={() => zoom(1 / 1.5)}
          >
            −
          </button>
          <button aria-label="回到路线范围" title="回到路线范围" onClick={() => setMove(undefined)}>
            <Icon name="focus" />
          </button>
        </div>
        {!atlas ? (
          <WorldCredit />
        ) : (
          <span className="map-attribution">
            <a href={creditUrl} target="_blank" rel="noreferrer">
              © OpenStreetMap 贡献者
            </a>{" "}
            ·{" "}
            <a href={atlasUrl} download="west-lake.json">
              ODbL 数据
            </a>
          </span>
        )}
      </div>
      <div className="map-actions row between">
        {choosing ? (
          <>
            <small>
              {correction ? "标记「" + correction.title + "」的位置。" : ""}
              轻点或拖动地图，把十字移到目标位置
            </small>
            {error && <small role="alert">无法更新坐标，请重试。</small>}
            <div className="row">
              <button
                className="link"
                onClick={() => {
                  choose(false);
                  correct(undefined);
                  fail(false);
                }}
              >
                取消
              </button>
              <button className="primary" disabled={!mappable} onClick={finishPick}>
                {correction ? "确认位置" : "在这里添加"}
              </button>
            </div>
          </>
        ) : alt ? (
          <>
            <strong>{alt.name}</strong>
            <div className="row">
              <button className="link" onClick={() => preview(undefined)}>
                取消
              </button>
              <button
                className="primary"
                onClick={() => {
                  preview(undefined);
                  focus();
                  void dispatch({
                    type: "schedule-candidate",
                    candidateId: alt.id,
                    targetDayId: current.id,
                    targetIndex: current.route.length
                  });
                }}
              >
                加入当天
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="direct-km">
              {ready ? (
                <>
                  步行参考约 <b>{(total / 1000).toFixed(1)} km</b>
                </>
              ) : (
                <>
                  已定位 {pins.length}/{pins.length + missing} 站
                </>
              )}
            </span>
            <div className="row">
              {!!extras.length && (
                <button
                  className="link"
                  aria-pressed={candidates}
                  onClick={() => {
                    toggle(!candidates);
                    setMove(undefined);
                  }}
                >
                  <Icon name="flag" size={15} />
                  {candidates ? "隐藏备选" : "显示备选"}
                </button>
              )}
              <button className="link" onClick={() => choose(true)}>
                <Icon name="pin" size={15} />
                地图选点
              </button>
              {editable?.geo && !editable.geo.locked && valid(editable.geo) && (
                <button
                  className="link"
                  onClick={() => {
                    correct(editable.id);
                    choose(true);
                    change({ center: locate(editable.geo!), scale: camera.scale });
                  }}
                >
                  校正位置
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {!atlas && !choosing && (
        <RoadPanel roads={roads} day={current} number={plan.overview.indexOf(current) + 1} />
      )}
      {!choosing && unplaced.length > 0 && (
        <div className="unplaced">
          <span>待定位</span>
          {unplaced.map((p, i) => (
            <button
              key={i}
              onClick={() => {
                correct(p.id);
                choose(true);
                preview(undefined);
              }}
            >
              <Icon name="pin" size={14} />
              {p.title}
            </button>
          ))}
        </div>
      )}
      <p className="route-help">
        {atlas ? "杭州西湖" : "全球地图"} ·{" "}
        {all ? "绿色为第 " + (plan.overview.indexOf(current) + 1) + " 天，紫色为其他日期。" : ""}
        {atlas
          ? "实线为步行参考，虚线仅连点。"
          : lines.some((l) => l.leg)
            ? "实线为路网参考，虚线仅连点。"
            : "虚线表示游览顺序，不代表道路。"}
        {missing > 0 && `${missing} 站未绘制。`}
        {groups.length < pins.length && "重复点按叠放的站号可切换地点。"}
        {!atlas && (
          <button className="toggle-tiles" onClick={() => setWorldEnabled(plan.trip.id, false)}>
            关闭在线底图
          </button>
        )}
      </p>
    </div>
  );
}
