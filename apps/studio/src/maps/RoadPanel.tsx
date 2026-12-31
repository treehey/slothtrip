import { canSaveRoad, type RoadUpdate } from "@slothtrip/core";
import { useState } from "react";
import { useStudio } from "../app/useStudio.js";
import { profiles, roadGroups, type Profile, type RoadDay } from "./roads.js";
import type { Roads } from "./useRoads.js";
import "./roads.css";

const length = (meters: number) =>
  meters < 1000 ? Math.round(meters) + " m" : (meters / 1000).toFixed(1) + " km";
function elapsed(seconds: number) {
  const mins = seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0;
  return mins < 60
    ? mins + " 分钟"
    : Math.floor(mins / 60) + " 小时" + (mins % 60 ? " " + (mins % 60) + " 分钟" : "");
}

export function RoadPanel({ roads, day, number }: { roads: Roads; day: RoadDay; number: number }) {
  const { state, dispatch } = useStudio();
  const [failed, fail] = useState(false);
  const domain = state.workspace.record!.domain;
  const travel = roads.active.get(day.id);
  const legs = Array.from(travel?.legs ?? []);
  const partial = legs.length < day.route.length - 1;
  const distance = legs.reduce((n, [, l]) => n + l.meters, 0);
  const duration = legs.reduce((n, [, l]) => n + l.seconds, 0);
  const gap = legs.reduce((n, [, l]) => Math.max(n, l.gap), 0);
  const changes: RoadUpdate[] = [];
  let protectedCount = 0;
  if (travel)
    for (const [i, leg] of legs) {
      const from = day.route[i - 1]!,
        to = day.route[i]!;
      const existing = domain.transportSegmentsById["segment_before:" + to.id];
      if (!canSaveRoad(existing)) {
        protectedCount++;
        continue;
      }
      const suggestion = {
        mode: travel.profile,
        distanceKm: Math.round(leg.meters) / 1000,
        durationMinutes: leg.seconds > 0 ? Math.max(1, Math.round(leg.seconds / 60)) : 0,
        providerId: "osrm-fossgis",
        calculatedAt: travel.calculatedAt
      };
      if (
        existing?.providerId === suggestion.providerId &&
        existing.status === "current" &&
        existing.mode === suggestion.mode &&
        existing.distanceKm === suggestion.distanceKm &&
        existing.durationMinutes === suggestion.durationMinutes
      )
        continue;
      changes.push({
        fromItemId: from.id,
        toItemId: to.id,
        from: from.geo!,
        to: to.geo!,
        suggestion
      });
    }
  if (day.route.length < 2) return null;
  if (!roadGroups(day).length)
    return (
      <p className="road-empty">第 {number} 天需要至少两个相邻且已定位的站点，才能按路网计算。</p>
    );
  return (
    <section className="roads" aria-label="路网路线">
      <div className="road-controls">
        <b>第 {number} 天路网</b>
        <div role="group" aria-label="按路网计算">
          <button aria-pressed={!travel && !roads.loading} onClick={() => void roads.select()}>
            仅连点
          </button>
          {(Object.keys(profiles) as Profile[]).map((mode) => (
            <button
              key={mode}
              aria-pressed={(roads.loading ?? travel?.profile) === mode}
              aria-describedby="road-notice"
              onClick={() => {
                fail(false);
                void roads.select(mode);
              }}
            >
              {profiles[mode]}
            </button>
          ))}
        </div>
      </div>
      {roads.loading && <p role="status">正在计算{profiles[roads.loading]}路线…</p>}
      {roads.error && <p role="alert">{roads.error}</p>}
      {roads.stale && <p role="status">站点或顺序已变，已隐藏旧路线。请选择出行方式重新计算。</p>}
      {travel && (
        <>
          <details key={travel.profile}>
            <summary>
              <strong>
                {partial ? "已算 " + legs.length + " 段" : profiles[travel.profile] + "约"}{" "}
                {length(distance)} · {elapsed(duration)}
              </strong>
              <span>分段详情</span>
            </summary>
            <ol>
              {day.route.slice(1).map((s, index) => {
                const part = travel.legs.get(index + 1);
                return (
                  <li key={s.id}>
                    <span>
                      {index + 1}. {day.route[index]!.title} → {s.title}
                    </span>
                    <b>{part ? length(part.meters) + " · " + elapsed(part.seconds) : "未计算"}</b>
                  </li>
                );
              })}
            </ol>
            <small>
              按附近路网估算，不含游玩、接驳和实时路况。
              {protectedCount > 0 && "保留 " + protectedCount + " 段已有交通。"}
              {gap > 50 && "最近道路与站点相距最远约 " + length(gap) + "，请核对出入口。"}
            </small>
            {changes.length > 0 ? (
              <button
                className="secondary"
                onClick={async () => {
                  const result = await dispatch({
                    type: "apply-road-legs",
                    dayId: day.id,
                    legs: changes
                  });
                  fail(result.status !== "accepted");
                }}
              >
                写入行程 · {changes.length} 段{profiles[travel.profile]}
              </button>
            ) : (
              legs.length > protectedCount && (
                <small role="status">已写入行程，可撤销并随 TripSpec 导出。</small>
              )
            )}
            {failed && <p role="alert">未写入，请检查站点顺序后重新计算。</p>}
          </details>
          {partial && <small>仅统计有路网数据的路段，缺少坐标或未找到道路的路段不计入总数。</small>}
        </>
      )}
      <small id="road-notice">
        {travel?.sample ? "示例步行路线已预存。" : ""}联网算路时，当天相关站点坐标会发送给{" "}
        <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">
          OSRM · FOSSGIS
        </a>{" "}
        并记录在服务日志里。
        <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">
          纠正地图
        </a>
      </small>
    </section>
  );
}
