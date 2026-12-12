import { useState, useSyncExternalStore } from "react";
import { useStudio } from "./app/useStudio.js";
import {
  money,
  perNames,
  protections,
  selectPlan,
  shortDate,
  sum,
  type Stop,
  type PlanData
} from "./app/plan.js";
import { issueTitle } from "./app/issues.js";
import { Budget, BudgetOverview, Details } from "./Details.js";
import { Brand, Icon } from "./ui/Icon.js";
import { Panel } from "./ui/Panel.js";
import { Landscape } from "./ui/Landscape.js";
import { Arrange, DayTarget, DragCard, HistoryButtons, MoveControls } from "./Arrange.js";
import "./plan.css";

function subscribeSize(listener: () => void) {
  window.addEventListener("resize", listener);
  return () => window.removeEventListener("resize", listener);
}
const compact = () => window.innerWidth < 1020;
function SaveStatus() {
  const { state, dispatch } = useStudio();
  const status = state.persistence.status;
  const label =
    state.session.phase === "degraded"
      ? "仅本次有效"
      : {
          saved: "已保存到本机",
          unsaved: "待保存",
          failed: "保存失败",
          saving: "保存中…",
          idle: ""
        }[status];
  return (
    <div role="status" className="save row">
      <Icon
        name={status === "saved" ? "check" : status === "failed" ? "alert" : "history"}
        size={15}
      />
      {label}
      {status === "failed" && (
        <button className="link" onClick={() => dispatch({ type: "flush" })}>
          重试
        </button>
      )}
    </div>
  );
}
function TimelineStop({ stop, selected }: { stop: Stop; selected: boolean }) {
  const { dispatch } = useStudio();
  const { item, transport, booking } = stop;
  const price = stop.costs.find((cost) => cost.id !== transport?.expenseId);
  return (
    <li>
      {transport && (
        <div className="ride">
          <Icon name="car" size={15} />
          {[
            transport.title,
            transport.durationMinutes != null ? transport.durationMinutes + " 分钟" : null,
            transport.distanceKm != null ? transport.distanceKm + " km" : null,
            transport.label,
            transport.status === "current" ? "" : "待核对"
          ]
            .filter(Boolean)
            .join(" · ")}
        </div>
      )}
      <div className="event">
        <div className="clock">
          {stop.time}
          <small>{stop.end ?? (stop.duration ? stop.duration + " 分钟" : "")}</small>
        </div>
        <span className={`symbol ${stop.icon}`}>
          <Icon name={stop.icon} size={20} />
        </span>
        <DragCard stop={stop} selected={selected}>
          <button
            className="stop-main"
            aria-pressed={selected}
            onClick={() => dispatch({ type: "select-item", itemId: item.id })}
          >
            <span className="stop-title">
              <strong>{item.title}</strong>
              {booking && <span className={"tag " + item.booking?.status}>{booking}</span>}
            </span>
            <small>
              {[
                stop.type,
                price
                  ? money(price.money.amount, price.money.currency) +
                    " / " +
                    perNames[price.money.per ?? "total"]
                  : null,
                item.protection && item.protection !== "normal"
                  ? protections[item.protection]
                  : null
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </button>
        </DragCard>
      </div>
    </li>
  );
}
function Places({ plan }: { plan: PlanData }) {
  const { state, dispatch } = useStudio();
  return (
    <section className="places" aria-label="当天地点">
      <p className="subtle">按日程顺序核对地点。地图和实时路线暂未接入。</p>
      {plan.items.map(({ item, place, placeLabel, time }, index) => {
        const pending =
          place && plan.issues.some((i) => i.placeId === place.id && i.severity === "error");
        return (
          <div key={item.id} className="place-row">
            <button
              aria-pressed={state.selection.selectedItemId === item.id}
              onClick={() => dispatch({ type: "select-item", itemId: item.id })}
            >
              <span className="day-number">{String(index + 1).padStart(2, "0")}</span>
              <span>
                <strong>{place?.name ?? item.title}</strong>
                <small>
                  {time} · {place ? item.title : "尚未指定地点"}
                </small>
                {place && (
                  <small>
                    {[
                      placeLabel,
                      place.address,
                      place.geo ? "坐标系 " + (place.geo.crs ?? "未知") : "缺少坐标"
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                )}
              </span>
            </button>
            {pending && (
              <button
                className="link"
                onClick={() => dispatch({ type: "confirm-place-match", placeId: place.id })}
              >
                确认地点
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

function Review({
  plan,
  close,
  exporting
}: {
  plan: PlanData;
  close: () => void;
  exporting: boolean;
}) {
  const { state, dispatch } = useStudio();
  const issues =
    state.export.phase === "failed" && state.export.issues?.length
      ? state.export.issues
      : plan.issues;
  const errors = issues.filter((i) => i.severity === "error" || i.severity === "fatal");
  const warnings = issues.filter((i) => !errors.includes(i));
  return (
    <>
      <div className={errors.length ? "callout warn" : "callout"}>
        {errors.length
          ? `还有 ${errors.length} 项会影响导出，请先核对。确认地点只代表你认可该名称，缺失的坐标仍会保留为空。`
          : "没有阻止导出的错误。其余提醒可稍后核对。"}
      </div>
      <ul className="issue-list">
        {[...errors, ...warnings].map((i) => (
          <li key={i.id}>
            <span>{issueTitle(i, state.workspace.record?.domain)}</span>
            {i.placeId &&
            ["PLACE_CONFIRMATION_REQUIRED", "PLACE_CONFIRMATION_SOURCE_INVALID"].includes(
              i.code
            ) ? (
              <button
                className="secondary"
                onClick={() => dispatch({ type: "confirm-place-match", placeId: i.placeId! })}
              >
                确认地点
              </button>
            ) : i.itemId ? (
              <button
                className="link"
                onClick={() => {
                  void dispatch({ type: "select-item", itemId: i.itemId });
                  close();
                }}
              >
                查看项目
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {exporting && state.export.phase === "failed" && !state.export.issues && (
        <p role="alert">无法启动下载，请检查浏览器权限后重试。</p>
      )}
      {exporting && errors.length === 0 && (
        <button
          className="primary"
          disabled={state.export.phase === "exporting"}
          onClick={async () => {
            const result = await dispatch({ type: "export-json" });
            if (result.status === "accepted") close();
          }}
        >
          <Icon name="export" />
          下载 JSON
        </button>
      )}
    </>
  );
}
function Versions({ close }: { close: () => void }) {
  const { state, dispatch } = useStudio();
  const [error, fail] = useState(false);
  return (
    <>
      <p>每次导入或恢复前，会自动保留上一份行程。最多保留最近 20 份。</p>
      {!state.persistence.snapshots.length && <small>还没有历史版本。</small>}
      {state.persistence.snapshots.map((s) => (
        <div className="row between" key={s.id}>
          <div>
            <b>{s.domain.trip.title}</b>
            <p className="subtle">{new Date(s.createdAt).toLocaleString("zh-CN")}</p>
          </div>
          <button
            className="secondary"
            onClick={async () => {
              if (
                (await dispatch({ type: "restore-snapshot", snapshotId: s.id })).status ===
                "accepted"
              )
                close();
              else fail(true);
            }}
          >
            恢复
          </button>
        </div>
      ))}
      {error && <p role="alert">恢复失败，当前内容已保留。</p>}
    </>
  );
}
export function Plan({ home, startImport }: { home: () => void; startImport: () => void }) {
  const { state, dispatch } = useStudio();
  const plan = selectPlan(state);
  const { day, days, items, trip } = plan;
  const [panel, open] = useState<"budget" | "issues" | "versions" | "export" | null>(null);
  const selected = items.find((s) => s.item.id === state.selection.selectedItemId);
  const isCompact = useSyncExternalStore(subscribeSize, compact);
  const dismiss = () => open(null);
  const closeDetails = () => void dispatch({ type: "select-item" });
  const index = day ? days.indexOf(day) : 0;
  const errors = plan.issues.filter((i) => i.severity === "error" || i.severity === "fatal").length;
  const inspector = selected ? (
    <Details key={selected.item.id} stop={selected} plan={plan}>
      <MoveControls stop={selected} plan={plan} />
    </Details>
  ) : null;
  return (
    <div className="studio">
      <header className="toolbar">
        <button className="back-home" aria-label="回到首页" onClick={home}>
          <Brand />
        </button>
        <SaveStatus />
        <div className="modes" role="group" aria-label="切换视图">
          <button
            aria-pressed={state.selection.mode === "plan"}
            onClick={() => dispatch({ type: "set-mode", mode: "plan" })}
          >
            <Icon name="list" size={16} />
            日程
          </button>
          <button
            aria-pressed={state.selection.mode === "map"}
            onClick={() => dispatch({ type: "set-mode", mode: "map" })}
          >
            <Icon name="pin" size={16} />
            地点
          </button>
        </div>
        <div className="row controls">
          <HistoryButtons />
          <button
            className="plain"
            onClick={() => open("versions")}
            title="历史版本"
            aria-label="历史版本"
          >
            <Icon name="history" />
          </button>
          <button className="secondary" onClick={startImport}>
            <Icon name="import" />
            导入
          </button>
          <button className="primary" onClick={() => open("export")}>
            <Icon name="export" />
            导出 JSON
          </button>
        </div>
      </header>
      <Arrange plan={plan}>
        <main className="workspace">
          <aside className="rail">
            <div className="rail-cover">
              <Landscape />
            </div>
            <h1>{trip.title}</h1>
            <p className="subtle row">
              <Icon name="date" size={15} />
              {days.length} 天
              {plan.count && (
                <>
                  {" "}
                  · <Icon name="people" size={16} />
                  {plan.count} 人
                </>
              )}
            </p>
            <nav aria-label="行程日期">
              {days.map((d, i) => (
                <DayTarget key={d.id} id={d.id} active={d.id === day?.id}>
                  <span className="day-number">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <b>第 {i + 1} 天</b>
                    <small>{shortDate(d.date)}</small>
                  </span>
                  <span className="day-count">{plan.dayCounts[i]} 项</span>
                </DayTarget>
              ))}
            </nav>
            <button className="review-link row" onClick={() => open("issues")}>
              <Icon name="alert" />
              行程检查<span>{errors ? errors + " 项待确认" : plan.issues.length + " 条提醒"}</span>
            </button>
          </aside>
          <section className="schedule" aria-label="日程">
            <div className="row between day-heading">
              <span className="eyebrow">
                DAY {String(index + 1).padStart(2, "0")} / {day?.date}
              </span>
              <span className="subtle">{items.length} 项安排</span>
            </div>
            <h2>{day?.title ?? "当日日程"}</h2>
            {day?.notes && <p className="subtle">{day.notes}</p>}
            {state.selection.mode === "map" ? (
              <Places plan={plan} />
            ) : (
              <ol className="timeline">
                {items.map((stop) => (
                  <TimelineStop key={stop.item.id} stop={stop} selected={selected === stop} />
                ))}
              </ol>
            )}
            {!items.length && <p className="empty">这一天还没有安排。</p>}
            <div className="row between subtotal">
              <span className="row">
                <Icon name="coin" />
                当天费用
              </span>
              <b>{sum(plan.daily)}</b>
            </div>
          </section>
          <aside className="dock">
            {selected && !isCompact ? (
              <section className="inspector" key={selected.item.id}>
                <div className="row between">
                  <h3>项目详情</h3>
                  <button className="plain" aria-label="收起详情" onClick={closeDetails}>
                    <Icon name="close" />
                  </button>
                </div>
                {inspector}
              </section>
            ) : (
              <>
                <BudgetOverview plan={plan} open={() => open("budget")} />
                <section className="pool">
                  <div className="row between">
                    <h3>备选行程</h3>
                    <small>{plan.candidates.length} 项</small>
                  </div>
                  {!plan.candidates.length && <p className="subtle">暂时没有备选项目。</p>}
                  {plan.candidates.map((c) => (
                    <article key={c.id}>
                      <div className="row">
                        <Icon name="flag" />
                        <strong>{c.title}</strong>
                      </div>
                      <p>{c.notes ?? c.group}</p>
                      {c.recommended_duration_minutes && (
                        <small>建议停留 {c.recommended_duration_minutes} 分钟</small>
                      )}
                      {day && (
                        <button
                          className="link"
                          onClick={() =>
                            dispatch({
                              type: "schedule-candidate",
                              candidateId: c.id,
                              targetDayId: day.id,
                              targetIndex: items.length
                            })
                          }
                        >
                          <Icon name="plus" size={16} />
                          加入第 {index + 1} 天
                        </button>
                      )}
                    </article>
                  ))}
                </section>
                {trip.summary && (
                  <section className="about">
                    <h3>旅行概况</h3>
                    <p>{trip.summary}</p>
                  </section>
                )}
              </>
            )}
          </aside>
        </main>
      </Arrange>
      {selected && isCompact && !panel && (
        <Panel title="项目详情" onClose={closeDetails}>
          {inspector}
        </Panel>
      )}
      {(panel === "issues" || panel === "export") && (
        <Panel
          title={panel === "export" ? "导出行程" : "行程检查"}
          onClose={dismiss}
          locked={state.export.phase === "exporting"}
        >
          <Review plan={plan} close={dismiss} exporting={panel === "export"} />
        </Panel>
      )}
      {panel === "budget" && (
        <Panel title="旅行预算" onClose={dismiss}>
          <Budget plan={plan} close={dismiss} />
        </Panel>
      )}
      {panel === "versions" && (
        <Panel title="历史版本" onClose={dismiss}>
          <Versions close={dismiss} />
        </Panel>
      )}
    </div>
  );
}
