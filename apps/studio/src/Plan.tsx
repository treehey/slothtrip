import { useState, useSyncExternalStore, useEffect, useRef } from "react";
import type { Geo } from "@slothtrip/schema";
import { covered, fitsAtlas } from "./maps/atlas.js";
import { usable } from "./maps/mercator.js";
import { IMPORT_LIMITS } from "@slothtrip/importer";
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
import { Route } from "./Route.js";
import { useRoads } from "./maps/useRoads.js";
import { ContinueChat } from "./ContinueChat.js";
import { studioLink } from "./app/links.js";
import { collectedNotes } from "./app/demo.js";
import { notesByCity, sampleReplies } from "./app/cityDemo.js";
import { AddPlace } from "./PlaceEditor.js";
import "./route.css";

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
    <div
      role="status"
      className={
        "save row" + (status === "failed" ? " is-failed" : status === "saved" ? " is-saved" : "")
      }
    >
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
function TimelineStop({
  stop,
  selected,
  position
}: {
  stop: Stop;
  selected: boolean;
  position: number;
}) {
  const { dispatch } = useStudio();
  const { item, transport, booking } = stop;
  const price = stop.costs.find((cost) => cost.id !== transport?.expenseId);
  const mappedPin = covered(stop.place?.geo) || usable(stop.place?.geo);
  return (
    <li>
      {transport && (
        <div className="ride">
          <Icon name="car" size={15} />
          <span>
            {[
              transport.title,
              transport.durationMinutes != null ? transport.durationMinutes + " 分钟" : null,
              transport.distanceKm != null
                ? transport.distanceKm < 1
                  ? Math.round(transport.distanceKm * 1000) + " m"
                  : Number(transport.distanceKm.toFixed(1)) + " km"
                : null,
              transport.label
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {transport.status !== "current" && <span className="ride-stale">待核对</span>}
        </div>
      )}
      <div className="event">
        <div className="clock">
          {item.time.precision === "unscheduled" ? "第 " + position + " 站" : stop.time}
          <small>{stop.end ?? (stop.duration ? stop.duration + " 分钟" : "")}</small>
        </div>
        <span
          className={
            `symbol ${stop.icon}` +
            (mappedPin ? " mapped-pin" : "") +
            (item.priority === "must" ? " must-pin" : "") +
            (selected ? " active-pin" : "")
          }
        >
          {mappedPin ? position : <Icon name={stop.icon} size={20} />}
        </span>
        <DragCard stop={stop} selected={selected}>
          <button
            className="stop-main"
            aria-pressed={selected}
            onClick={() => dispatch({ type: "select-item", itemId: item.id })}
          >
            <span className="stop-title">
              <strong>{item.title}</strong>
              {item.priority === "must" && <span className="tag must">★ 必去</span>}
              {booking && <span className={"tag " + item.booking?.status}>{booking}</span>}
            </span>
            <small>
              {[
                item.type === "other" && stop.place ? item.notes || "地点" : stop.type,
                item.type !== "other" && !price && item.notes?.length && item.notes.length < 50
                  ? item.notes
                  : null,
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
      <p className="subtle">
        {fitsAtlas(plan.items.map((s) => s.place?.geo))
          ? "点编号或下方站点查看详情，拖动右侧手柄调整路线。"
          : "点下方站点查看详情或补全位置，拖动右侧手柄即可调整游览顺序。"}
      </p>
      {plan.items.map(({ item, place, time }, index) => {
        const pending =
          place && plan.issues.some((i) => i.placeId === place.id && i.severity === "error");
        const extra = [
          !place ? "尚未指定地点" : item.title !== place.name ? item.title : null,
          time !== "待定" ? time : null,
          item.notes && item.notes.length < 48 ? item.notes : null,
          place?.address,
          place?.geo && place.geo.crs && place.geo.crs !== "WGS84" ? `${place.geo.crs} 坐标` : null
        ].filter(Boolean);
        return (
          <div key={item.id} className="place-row">
            <DragCard
              stop={plan.items[index]!}
              selected={state.selection.selectedItemId === item.id}
            >
              <button
                className="place-main"
                aria-pressed={state.selection.selectedItemId === item.id}
                onClick={() => dispatch({ type: "select-item", itemId: item.id })}
              >
                <span className={"day-number" + (item.priority === "must" ? " must-pin" : "")}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span>
                  <span className="stop-title">
                    <strong>{place?.name ?? item.title}</strong>
                    {item.priority === "must" && <span className="tag must">★ 必去</span>}
                    {place && !place.geo && <span className="tag unlocated">待定位</span>}
                  </span>
                  {extra.length > 0 && <small>{extra.join(" · ")}</small>}
                </span>
              </button>
            </DragCard>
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
      <p>每次导入或恢复前，都会自动备份当前行程，可随时换回。最多保留最近 20 份。</p>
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
export function Plan({
  home,
  startImport,
  startGuidebook
}: {
  home: () => void;
  startImport: () => void;
  startGuidebook: (reply?: boolean) => void;
}) {
  const { state, dispatch } = useStudio();
  const plan = selectPlan(state);
  const { day, days, items, trip } = plan;
  const demo = state.session.phase === "demo";
  const roads = useRoads(plan, demo);
  const example =
    demo && trip.id === "trip_demo_tokyo"
      ? "tokyo"
      : demo && trip.id === "trip_demo_chengdu"
        ? "chengdu"
        : undefined;
  const [panel, open] = useState<
    "budget" | "issues" | "versions" | "export" | "add" | "notes" | "chat" | null
  >(null);
  const selected = items.find((s) => s.item.id === state.selection.selectedItemId);
  const isCompact = useSyncExternalStore(subscribeSize, compact);
  const [extendFailed, showExtendError] = useState(false);
  const [picked, pick] = useState<Geo>();
  const schedule = useRef<HTMLElement>(null);
  const focused = selected?.item.id;
  const mapMode = state.selection.mode === "map";
  const [overview, setOverview] = useState(demo && mapMode);
  const all = overview && days.length > 1;
  useEffect(() => {
    const root = schedule.current;
    if (!root || !focused || isCompact || !root.querySelector(".local-map")) return;
    const row = root.querySelector<HTMLElement>(".chosen");
    if (!row) return;
    if (mapMode) {
      const list = root.querySelector(".places");
      if (list)
        list.scrollTop = Math.max(
          0,
          row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop - 15
        );
      root.querySelector(".route")?.scrollIntoView?.({ block: "nearest" });
    } else if (root.querySelector(".geo-node[aria-pressed=true]") === document.activeElement)
      row.scrollIntoView?.({ block: "nearest" });
    else root.querySelector(".route")?.scrollIntoView?.({ block: "nearest" });
  }, [focused, mapMode, isCompact]);
  const dismiss = () => {
    open(null);
    pick(undefined);
  };
  const closeDetails = () => void dispatch({ type: "select-item" });
  useEffect(() => {
    if (!focused || isCompact || panel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input,textarea,select,[contenteditable=true],[role=dialog]")
      )
        return;
      dispatch({ type: "select-item" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused, isCompact, panel, dispatch]);
  const index = day ? days.indexOf(day) : 0;
  const selectedIndex = selected ? items.indexOf(selected) : -1;
  const errors = plan.issues.filter((i) => i.severity === "error" || i.severity === "fatal").length;
  const inspector = selected ? (
    <Details key={selected.item.id} stop={selected} plan={plan}>
      <MoveControls stop={selected} plan={plan} />
    </Details>
  ) : null;
  return (
    <div
      className={
        "studio" +
        (demo ? " demo" : "") +
        (!Object.keys(plan.total.byCurrency).length && !trip.budget_target ? " outline-plan" : "")
      }
    >
      <header className="toolbar">
        {demo ? (
          <a className="back-home" href={studioLink("home")} aria-label="回到首页">
            <Brand />
          </a>
        ) : (
          <button className="back-home" aria-label="回到首页" onClick={home}>
            <Brand />
          </button>
        )}
        {demo ? (
          <span className="demo-flag">
            <b>互动演示</b> 刷新重置
          </span>
        ) : (
          <SaveStatus />
        )}
        <div
          className="modes"
          role="group"
          aria-label="切换视图"
          onClickCapture={() => setOverview(false)}
        >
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
            地图
          </button>
        </div>
        <div className="row controls">
          <HistoryButtons />
          {demo ? (
            <button
              className="plain"
              title="重置演示"
              aria-label="重置演示"
              onClick={() => window.location.reload()}
            >
              <Icon name="reset" />
            </button>
          ) : (
            <>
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
            </>
          )}
          <button className={demo ? "secondary" : "primary"} onClick={() => open("export")}>
            <Icon name="export" />
            {demo ? "导出" : "导出 JSON"}
          </button>
          {demo && (
            <a className="primary" href={studioLink("guide")}>
              开始规划 <Icon name="arrow" size={16} />
            </a>
          )}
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
            {demo && (
              <div className="city-examples">
                <a href={studioLink("demo")} aria-current={!example ? "page" : undefined}>
                  杭州
                </a>
                <a
                  href={studioLink("chengdu")}
                  aria-current={example === "chengdu" ? "page" : undefined}
                >
                  成都
                </a>
                <a
                  href={studioLink("tokyo")}
                  aria-current={example === "tokyo" ? "page" : undefined}
                >
                  东京
                </a>
              </div>
            )}
            <nav aria-label="行程日期" onClickCapture={() => setOverview(false)}>
              {days.map((d, i) => (
                <DayTarget key={d.id} id={d.id} active={d.id === day?.id}>
                  <span className="day-number">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <b>第 {i + 1} 天</b>
                    <small>{shortDate(d.date)}</small>
                    {d.title && (
                      <span className="day-theme" title={d.title}>
                        {d.title}
                      </span>
                    )}
                  </span>
                  <span className="day-count">{plan.dayCounts[i]} 项</span>
                </DayTarget>
              ))}
              {days.length < IMPORT_LIMITS.days && (
                <button
                  className="extend-day"
                  aria-label="加一天"
                  title="加一天"
                  onClick={async () =>
                    showExtendError((await dispatch({ type: "append-day" })).status !== "accepted")
                  }
                >
                  <Icon name="plus" size={16} />
                  <span>加一天</span>
                </button>
              )}
            </nav>
            {extendFailed && (
              <p role="alert">无法添加一天，请检查行程结束日期与最后一天是否一致。</p>
            )}
            <div className="rail-utility">
              <button
                className={"review-link row" + (errors ? " has-errors" : "")}
                onClick={() => open("issues")}
              >
                <Icon name="alert" />
                行程检查
                <span>{errors ? errors + " 项待确认" : plan.issues.length + " 条提醒"}</span>
              </button>
              <div className="rail-actions">
                {demo ? (
                  <button className="link more-guides" onClick={() => open("notes")}>
                    <Icon name="book" size={16} />
                    看攻略原文
                  </button>
                ) : (
                  <button className="link more-guides" onClick={() => startGuidebook()}>
                    <Icon name="ai" size={16} />
                    整理新攻略
                  </button>
                )}
                <button className="link more-guides chat-again" onClick={() => open("chat")}>
                  <Icon name="copy" size={16} />
                  交给 AI 继续改
                </button>
              </div>
            </div>
          </aside>
          <section
            className={"schedule" + (mapMode ? " map-mode" : "")}
            aria-label="日程"
            ref={schedule}
          >
            <div className="row between day-heading">
              <span className="eyebrow">
                {all
                  ? trip.start_date + " — " + trip.end_date
                  : "DAY " + String(index + 1).padStart(2, "0") + " / " + day?.date}
              </span>
              <span className="subtle">
                {all
                  ? days.length + " 天 · " + plan.dayCounts.reduce((a, b) => a + b, 0)
                  : items.length}{" "}
                项安排
              </span>
            </div>
            <div className="row between route-heading">
              <h2>{all ? "全程路线" : (day?.title ?? "当日路线")}</h2>
              {all ? (
                <button className="secondary" onClick={() => setOverview(false)}>
                  查看第 {index + 1} 天 <Icon name="right" size={15} />
                </button>
              ) : (
                day && (
                  <div className="row heading-actions">
                    <button className="secondary" onClick={() => open("chat")}>
                      <Icon name="ai" size={16} />
                      AI 调整路线
                    </button>
                    <button className="secondary" onClick={() => open("add")}>
                      <Icon name="plus" size={16} />
                      添加地点
                    </button>
                  </div>
                )
              )}
            </div>
            {!all && day?.notes && <p className="subtle">{day.notes}</p>}
            <Route
              roads={roads}
              key={trip.id + "/" + day?.id + "/" + state.selection.mode}
              all={all}
              setOverview={setOverview}
              plan={plan}
              preferGeo={demo}
              pick={(point) => {
                pick(point);
                open("add");
              }}
            />
            {all && (
              <h3 className="current-label">
                第 {index + 1} 天 · {day?.title ?? "当日路线"}
              </h3>
            )}
            {state.selection.mode === "map" ? (
              <Places plan={plan} />
            ) : (
              items.length > 0 && (
                <ol className="timeline" aria-label="当天安排">
                  {items.map((stop, i) => (
                    <TimelineStop
                      key={stop.item.id}
                      position={i + 1}
                      stop={stop}
                      selected={selected === stop}
                    />
                  ))}
                </ol>
              )
            )}
            {!items.length && !all && (
              <div className="empty-day">
                <p>这一天还没有安排，可以留白慢逛，也可以先加一个想去的地方。</p>
                {day && (
                  <div className="actions">
                    <button className="secondary" onClick={() => open("add")}>
                      <Icon name="plus" size={16} />
                      添加第一个地点
                    </button>
                    {plan.candidates.length > 0 && (
                      <span className="subtle">或从备选行程中挑选加入</span>
                    )}
                  </div>
                )}
              </div>
            )}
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
                <div className="row between inspector-head">
                  <div>
                    <h3>项目详情</h3>
                    <small className="inspector-pos">
                      第 {index + 1} 天 · 第 {selectedIndex + 1} / {items.length} 站
                    </small>
                  </div>
                  <div className="row inspector-nav">
                    {items.length > 1 && (
                      <>
                        <button
                          className="plain"
                          aria-label="上一站"
                          title="上一站"
                          disabled={selectedIndex <= 0}
                          onClick={() =>
                            dispatch({
                              type: "select-item",
                              itemId: items[selectedIndex - 1]!.item.id
                            })
                          }
                        >
                          <Icon name="up" size={16} />
                        </button>
                        <button
                          className="plain"
                          aria-label="下一站"
                          title="下一站"
                          disabled={selectedIndex >= items.length - 1}
                          onClick={() =>
                            dispatch({
                              type: "select-item",
                              itemId: items[selectedIndex + 1]!.item.id
                            })
                          }
                        >
                          <Icon name="down" size={16} />
                        </button>
                      </>
                    )}
                    <button
                      className="plain"
                      aria-label="收起详情"
                      title="收起详情，查看备选与预算 (Esc)"
                      onClick={closeDetails}
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                </div>
                {inspector}
              </section>
            ) : (
              <>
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
                        <strong>
                          {c.priority === "must" ? "★ " : ""}
                          {c.title}
                        </strong>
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
                {demo && (
                  <section className="demo-tip">
                    <div className="row">
                      <Icon name="book" size={19} />
                      <h3>从攻略到路线</h3>
                    </div>
                    <p>
                      {example
                        ? "这是按外部 AI 回复格式手工整理的示例。点地图编号换一站，或者把改好的行程带回 AI 对话。"
                        : "这份草图把两天分给了北岸和南岸。点一站，试试用备选替换，看看路线会怎么变。"}
                    </p>
                    <button className="link" onClick={() => open("notes")}>
                      查看整理过程 <Icon name="arrow" size={15} />
                    </button>
                  </section>
                )}
                <BudgetOverview plan={plan} open={() => open("budget")} />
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
      {panel === "chat" && <ContinueChat demo={demo} close={dismiss} currentDayIndex={index} />}
      {panel === "notes" && (
        <Panel title="从攻略到路线" onClose={dismiss}>
          <p className="subtle">这是手工整理的演示。你的攻略可以由常用的 AI 按同样的方式整理。</p>
          <div className="demo-clips">
            {(example ? notesByCity[example] : collectedNotes).map((note, i) => (
              <p key={note}>
                <b>{["收藏一", "收藏二", "我的偏好"][i]}</b>
                {note}
              </p>
            ))}
          </div>
          {example ? (
            <div className="callout sample-reply">
              <b>可以贴回来的回复示例</b>
              <p>{sampleReplies[example]}</p>
            </div>
          ) : (
            <div className="callout">
              <b>先按片区分天</b>
              <p>
                第一天逛北岸，第二天逛南岸。西泠印社标为必去，两座博物馆留作备选。示例日期和时段只用于演示。
              </p>
            </div>
          )}
          <div className="actions">
            <button className="primary" onClick={dismiss}>
              回到路线
            </button>
            <a className="secondary" href={studioLink("guide")}>
              整理我的攻略
            </a>
          </div>
          <small>演示里的修改只留在当前页面。想保留这次调整，可以先导出 JSON，再回首页导入。</small>
        </Panel>
      )}
      {panel === "add" && <AddPlace plan={plan} close={dismiss} picked={picked} />}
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
