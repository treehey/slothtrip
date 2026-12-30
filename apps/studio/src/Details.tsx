import { useState, type ReactNode } from "react";
import { Coordinates } from "./PlaceEditor.js";
import type { Booking, Expense, Money, TimeSpec } from "@slothtrip/schema";
import type { StudioIntent } from "./app/contracts.js";
import { useStudio } from "./app/useStudio.js";
import {
  bookingNames,
  money,
  perNames,
  periods,
  protections,
  sum,
  timeNames,
  type Stop,
  type PlanData
} from "./app/plan.js";
import { Icon } from "./ui/Icon.js";
import { issueTitle } from "./app/issues.js";

function options(names: Record<string, string>) {
  return Object.entries(names).map(([key, name]) => (
    <option key={key} value={key}>
      {name}
    </option>
  ));
}
function Cost({ cost }: { cost: Stop["costs"][number] }) {
  const { dispatch } = useStudio();
  return (
    <div className="cost">
      <div className="row between">
        <b>{cost.description ?? category[cost.category]}</b>
        <small>
          {cost.reliability} · {perNames[cost.money.per ?? "total"]}
        </small>
      </div>
      <div className="pair">
        <label>
          金额 / {cost.money.currency}
          <input
            type="number"
            min={0}
            step="0.01"
            defaultValue={cost.money.amount}
            key={cost.money.amount}
            onBlur={(e) => {
              const amount = e.target.valueAsNumber;
              if (!Number.isFinite(amount) || amount < 0) {
                e.target.value = String(cost.money.amount);
                return;
              }
              if (amount !== cost.money.amount)
                void dispatch({
                  type: "update-expense",
                  expenseId: cost.id,
                  changes: { money: { ...cost.money, amount } }
                });
            }}
          />
        </label>
        <label>
          付款状态
          <select
            value={cost.booking_status ?? "none"}
            onChange={(e) =>
              dispatch({
                type: "update-expense",
                expenseId: cost.id,
                changes: { booking_status: e.target.value as Expense["booking_status"] }
              })
            }
          >
            {options({ none: "未标记", to_pay: "待付款", paid: "已付款", refunded: "已退款" })}
          </select>
        </label>
      </div>
    </div>
  );
}
const category = {
  intercity_transport: "城际交通",
  local_transport: "当地交通",
  accommodation: "住宿",
  food: "餐饮",
  ticket_activity: "门票活动",
  shopping: "购物",
  other: "其他"
};
export function Budget({ plan, close }: { plan: PlanData; close: () => void }) {
  const { dispatch } = useStudio();
  const budget = plan.trip.budget_target;
  const [error, fail] = useState(false);
  const [per, setPer] = useState<Money["per"]>(budget?.per ?? "total");
  return (
    <>
      <div className="callout">
        <p>
          全程合计 <b>{sum(plan.total)}</b>
        </p>
        <p>
          人均 <b>{sum(plan.perPerson)}</b>
        </p>
        <small>
          {plan.missing} 项未填费用。按房间或按件计费的 {plan.total.unresolvedExpenseIds.length}{" "}
          笔金额未计入，币种分开统计。
        </small>
      </div>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const amount = Number(form.get("target"));
          const value = {
            ...budget,
            amount,
            per,
            currency: budget?.currency ?? plan.trip.default_currency
          };
          if (amount === budget?.amount && per === (budget.per ?? "total")) {
            close();
            return;
          }
          const outcome = await dispatch({ type: "update-trip-budget-target", value });
          if (outcome.status === "accepted") close();
          else fail(true);
        }}
      >
        <div className="pair">
          <label>
            目标预算 / {budget?.currency ?? plan.trip.default_currency}
            <input
              name="target"
              type="number"
              min={0}
              step=".01"
              required
              defaultValue={budget?.amount}
            />
          </label>
          <label>
            计费方式
            <select value={per} onChange={(e) => setPer(e.target.value as Money["per"])}>
              {options(perNames)}
            </select>
          </label>
        </div>
        {error && <p role="alert">请检查金额和币种。</p>}
        <div className="actions">
          <button className="primary">更新预算</button>
          {budget && (
            <button
              type="button"
              className="link"
              onClick={async () => {
                await dispatch({ type: "update-trip-budget-target" });
                close();
              }}
            >
              移除目标
            </button>
          )}
        </div>
      </form>
      {plan.tripCosts.length > 0 && (
        <>
          <h3>全程公共费用</h3>
          {plan.tripCosts.map((cost) => (
            <Cost key={cost.id} cost={cost} />
          ))}
        </>
      )}
    </>
  );
}
function TimeFields({ time, change }: { time: TimeSpec; change: (value: TimeSpec) => void }) {
  const start =
    "start" in time ? time.start : time.precision === "approximate" ? time.approximate_start : "";
  function switchTo(precision: TimeSpec["precision"]) {
    const note = time.note === undefined ? {} : { note: time.note };
    const base =
      "duration_minutes" in time ? { ...note, duration_minutes: time.duration_minutes } : note;
    const clock = start || "09:00";
    switch (precision) {
      case "unscheduled":
        return change({ ...note, precision });
      case "exact":
        return change({ ...base, precision, start: clock });
      case "range":
        return change({ ...base, precision, start: clock, end: clock });
      case "period":
        return change({ ...base, precision, period: "morning" });
      case "approximate":
        return change({ ...base, precision, approximate_start: clock });
    }
  }
  return (
    <div className="pair">
      <label>
        时间精度
        <select
          value={time.precision}
          onChange={(e) => switchTo(e.target.value as TimeSpec["precision"])}
        >
          {options(timeNames)}
        </select>
      </label>
      {time.precision === "period" && (
        <label>
          时段
          <select
            value={time.period}
            onChange={(e) => change({ ...time, period: e.target.value as typeof time.period })}
          >
            {options(periods)}
          </select>
        </label>
      )}
      {start && (
        <label>
          开始时间
          <input
            type="time"
            value={start}
            onChange={(e) => {
              if (!e.target.value) return;
              if (time.precision === "approximate")
                change({ ...time, approximate_start: e.target.value });
              else if ("start" in time) change({ ...time, start: e.target.value });
            }}
          />
        </label>
      )}
      {time.precision === "range" && (
        <>
          <label>
            结束时间
            <input
              type="time"
              value={time.end}
              onChange={(e) => {
                if (e.target.value) change({ ...time, end: e.target.value });
              }}
            />
          </label>
          <label>
            结束日期
            <select
              value={time.end_day_offset ?? 0}
              onChange={(e) => change({ ...time, end_day_offset: Number(e.target.value) })}
            >
              <option value={0}>当天</option>
              <option value={1}>次日</option>
            </select>
          </label>
        </>
      )}
      {time.precision !== "unscheduled" && (
        <label>
          时长 / 分钟
          <input
            type="number"
            min={1}
            value={time.duration_minutes ?? ""}
            onChange={(e) => {
              if (!e.target.value) {
                const v = { ...time };
                delete v.duration_minutes;
                change(v);
              } else if (e.target.validity.valid)
                change({ ...time, duration_minutes: e.target.valueAsNumber });
            }}
          />
        </label>
      )}
    </div>
  );
}

export function Details({
  stop,
  plan,
  children
}: {
  stop: Stop;
  plan: PlanData;
  children?: ReactNode;
}) {
  const { dispatch } = useStudio();
  const { item, place, costs } = stop;
  const [failure, fail] = useState(false);
  const [emptyTitle, setEmptyTitle] = useState(false);
  const [adding, setAdding] = useState(false);
  const issues = plan.issues.filter(
    (i) => i.itemId === item.id || (place && i.placeId === place.id)
  );
  async function save(intent: StudioIntent) {
    fail((await dispatch(intent)).status !== "accepted");
  }
  const sources = [...(item.sources ?? []), ...(place?.sources ?? [])];
  const hasBookingOrProtection = Boolean(
    item.booking?.status || (item.protection && item.protection !== "normal") || costs.length > 0
  );
  return (
    <div className="stack details">
      <div className="detail-card stack">
        <label>
          项目名称
          <input
            value={emptyTitle ? "" : item.title}
            onFocus={(e) => {
              e.currentTarget.dataset.edit = crypto.randomUUID();
            }}
            onBlur={() => setEmptyTitle(false)}
            required
            onChange={(e) => {
              setEmptyTitle(!e.target.value.trim());
              if (e.target.value.trim())
                void save({
                  type: "update-item-field",
                  itemId: item.id,
                  field: "title",
                  editId: e.currentTarget.dataset.edit,
                  value: e.target.value
                });
            }}
          />
          {emptyTitle && <small role="alert">名称不能为空，离开输入框后会恢复原名称。</small>}
        </label>
        <div className="row between detail-meta">
          {place && (
            <span className="row subtle">
              <Icon name="pin" size={15} />
              {place.name}
              {place.geo ? "" : " · 待定位"}
            </span>
          )}
          <button
            className="link must-toggle"
            aria-pressed={item.priority === "must"}
            onClick={() =>
              save({
                type: "update-item-field",
                field: "priority",
                itemId: item.id,
                value: item.priority === "must" ? "want" : "must"
              })
            }
          >
            <Icon name="star" size={16} />
            {item.priority === "must" ? "已标为必去" : "标为必去"}
          </button>
        </div>
        {children}
      </div>
      <div className="detail-card stack">
        <b className="detail-heading">时间与备注</b>
        <TimeFields
          time={item.time}
          change={(value) => void save({ type: "update-item-time", itemId: item.id, value })}
        />
        <label>
          备注
          <textarea
            rows={2}
            value={item.notes ?? ""}
            onFocus={(e) => {
              e.currentTarget.dataset.edit = crypto.randomUUID();
            }}
            placeholder="补充集合地点、注意事项…"
            onChange={(e) =>
              save({
                type: "update-item-field",
                itemId: item.id,
                field: "notes",
                editId: e.currentTarget.dataset.edit,
                value: e.target.value || undefined
              })
            }
          />
        </label>
      </div>
      <details className="detail-group" open={hasBookingOrProtection}>
        <summary>
          预约与防误改
          {item.booking?.status ? " · " + stop.booking : ""}
        </summary>
        <div className="stack detail-group-body">
          <div className="pair">
            <label>
              预约状态
              <select
                aria-label="预约状态"
                value={item.booking?.status ?? ""}
                onChange={(e) => {
                  const status = e.target.value as Booking["status"];
                  void save({
                    type: "update-item-booking",
                    itemId: item.id,
                    value: {
                      ...item.booking,
                      status,
                      required:
                        status === "not_required"
                          ? false
                          : status === "to_book" || status === "booked"
                            ? true
                            : item.booking?.required
                    }
                  });
                }}
              >
                {!item.booking?.status && (
                  <option disabled value="">
                    未设置
                  </option>
                )}
                {options(bookingNames)}
              </select>
            </label>
            <label>
              保护状态
              <select
                value={item.protection ?? "normal"}
                onChange={(e) =>
                  save({
                    type: "update-item-field",
                    itemId: item.id,
                    field: "protection",
                    value: e.target.value
                  })
                }
              >
                {options(protections)}
              </select>
            </label>
          </div>
          {item.booking ? (
            <small>
              {[
                stop.booking,
                stop.bookingLabel,
                item.booking.deadline && "截止 " + item.booking.deadline,
                item.booking.note
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          ) : (
            <small>设为「优先保留」或「锁定」，提醒自己在调整路线时不轻易改动这一站。</small>
          )}
        </div>
      </details>
      {place && <Coordinates key={JSON.stringify(place.geo)} place={place} />}
      {failure && <p role="alert">修改未能保存，请检查必填项或数值格式后重试。</p>}
      {costs.map((cost) => (
        <Cost key={cost.id} cost={cost} />
      ))}
      {!!sources.length && (
        <details>
          <summary>参考来源 · {sources.length}</summary>
          {sources.map((s) => (
            <p key={s.id}>
              {s.url && /^https?:\/\//i.test(s.url) ? (
                <a className="link" href={s.url} target="_blank" rel="noreferrer">
                  {s.title ?? s.platform} ↗
                </a>
              ) : (
                (s.title ?? s.platform)
              )}
              <small>{s.summary ?? s.note}</small>
              {item.sources?.some((source) => source.id === s.id) && (
                <button
                  className="link"
                  onClick={() =>
                    save({
                      type: "update-item-sources",
                      itemId: item.id,
                      value: (item.sources ?? []).filter((source) => source.id !== s.id)
                    })
                  }
                >
                  移除来源
                </button>
              )}
            </p>
          ))}
        </details>
      )}
      {adding ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const title = String(form.get("name")).trim(),
              url = String(form.get("url")).trim();
            if (!title) return;
            const result = await dispatch({
              type: "update-item-sources",
              itemId: item.id,
              value: [
                ...(item.sources ?? []),
                {
                  id: "source_" + crypto.randomUUID(),
                  platform: url ? "website" : "other",
                  title,
                  ...(url ? { url } : {})
                }
              ]
            });
            fail(result.status !== "accepted");
            if (result.status === "accepted") setAdding(false);
          }}
        >
          <label>
            来源名称
            <input required name="name" maxLength={160} />
          </label>
          <label>
            网址（可选）
            <input name="url" type="url" pattern="https?://.+" placeholder="https://" />
          </label>
          <div className="row">
            <button className="secondary">保存来源</button>
            <button type="button" className="link" onClick={() => setAdding(false)}>
              取消
            </button>
          </div>
        </form>
      ) : (
        <button className="link" onClick={() => setAdding(true)}>
          添加项目来源
        </button>
      )}
      {!!issues.length && (
        <details>
          <summary>待核对 · {issues.length}</summary>
          {issues.map((i) => (
            <p key={i.id}>
              {issueTitle(i, { placesById: plan.places, itemsById: { [item.id]: item } })}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}
export function BudgetOverview({ plan, open }: { plan: PlanData; open: () => void }) {
  const goal = plan.trip.budget_target;
  const per = goal?.per ?? "total";
  const currency = goal?.currency ?? plan.total.currency;
  const value =
    per === "room" || per === "item"
      ? undefined
      : (per === "person" ? plan.perPerson : plan.total).byCurrency[currency];
  return (
    <section className="budget-block">
      <div className="row between">
        <h3>旅行预算</h3>
        <button className="link" onClick={open}>
          编辑预算 <Icon name="edit" size={15} />
        </button>
      </div>
      {goal || Object.keys(plan.total.byCurrency).length > 0 ? (
        <>
          <p>
            <strong>{value === undefined ? "—" : money(value, currency)}</strong>
            {goal ? " / " + money(goal.amount, currency) : ""} · {perNames[per]}
          </p>
          {goal && value !== undefined && goal.amount > 0 && (
            <progress aria-label="预算使用比例" max={goal.amount} value={value} />
          )}
          <small>
            全程合计 {sum(plan.total)} · {plan.missing} 项未填
          </small>
        </>
      ) : (
        <p>还没设置预算，可以等路线定了再补。</p>
      )}
    </section>
  );
}
