import { createSelector } from "@reduxjs/toolkit";
import {
  selectOrderedDays,
  selectOrderedItemsForDay,
  selectDailyBudget,
  selectPerPersonBudget,
  selectTotalBudget,
  selectCandidateGroups,
  selectMissingBudgetItems,
  mapWorkspaceToTripSpec,
  validateTripSpecSemantics,
  selectGeoReliability,
  selectTransportReliability,
  selectBookingReliability,
  selectMoneyReliability,
  type WorkspaceDocument,
  type WorkspaceItineraryItem,
  type BudgetSummary
} from "@slothtrip/core";
import type { TimeSpec, Expense } from "@slothtrip/schema";
import type { StudioState } from "./contracts.js";
export const labels = {
  confirmed: "已确认",
  reference: "参考",
  estimated: "估算",
  pending: "待确认"
};
export const bookingNames = {
  unhandled: "未处理",
  to_book: "待预约",
  booked: "已预约",
  cancelled: "已取消",
  not_required: "无需预约"
};
export const protections = {
  normal: "普通",
  prefer_keep: "尽量保留",
  confirmed: "已确认",
  booked: "已预订",
  paid: "已付款"
};
export const periods = {
  early_morning: "清晨",
  morning: "上午",
  noon: "中午",
  afternoon: "下午",
  evening: "傍晚",
  night: "晚上"
};
export const timeNames = {
  unscheduled: "待安排",
  period: "时段",
  approximate: "大约",
  range: "起止时间",
  exact: "准确时间"
};
export const perNames = { total: "合计", person: "每人", room: "每间", item: "每项" };
const types = {
  attraction: "景点",
  meal: "餐饮",
  accommodation: "住宿",
  intercity_transport: "城际交通",
  local_transport: "市内交通",
  rest: "休息",
  free_time: "自由活动",
  note: "备忘",
  other: "其他"
};
const icons = {
  attraction: "peak",
  meal: "meal",
  accommodation: "bed",
  intercity_transport: "train",
  local_transport: "car",
  rest: "cup",
  free_time: "cup",
  note: "flag",
  other: "pin"
} as const;
const modes = {
  walk: "步行",
  public_transit: "公交",
  taxi: "打车",
  car: "驾车",
  bike: "骑行",
  train: "火车",
  flight: "飞机",
  ferry: "轮渡",
  shuttle: "接驳",
  custom: "交通"
};
export function money(amount: number, currency: string) {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  }).format(amount);
}
export function sum(summary: BudgetSummary) {
  return (
    Object.entries(summary.byCurrency)
      .map(([unit, value]) => money(value, unit))
      .join(" + ") || "暂无费用"
  );
}
export function shortDate(value: string) {
  const d = new Date(value + "T12:00:00");
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString("zh-CN", { month: "short", day: "numeric", weekday: "short" })
    : value;
}
export function timeText(time: TimeSpec) {
  switch (time.precision) {
    case "exact":
    case "range":
      return time.start;
    case "period":
      return periods[time.period];
    case "approximate":
      return "约 " + time.approximate_start;
    case "unscheduled":
      return "待定";
  }
}
export function expenseInfo(expense: Expense) {
  return { ...expense, reliability: labels[selectMoneyReliability(expense).label ?? "pending"] };
}
function selectStop(domain: WorkspaceDocument, item: WorkspaceItineraryItem) {
  const segment = domain.transportSegmentsById["segment_before:" + item.id];
  const place = domain.placesById[item.place_id ?? ""];
  const origin = domain.candidatesById[item.origin_candidate_id ?? ""];
  const costs = [
    ...item.expenseIds,
    item.expenseIds.length ? undefined : origin?.estimatedExpenseId,
    segment?.expenseId
  ].flatMap((id) => (id && domain.expensesById[id] ? [expenseInfo(domain.expensesById[id]!)] : []));
  const booking = selectBookingReliability(item.booking);
  const duration = "duration_minutes" in item.time ? item.time.duration_minutes : undefined;
  return {
    item,
    place,
    costs,
    icon: icons[item.type],
    type: types[item.type],
    time: timeText(item.time),
    end: item.time.precision === "range" ? item.time.end : undefined,
    duration,
    booking: booking.bookingStatus ? bookingNames[booking.bookingStatus] : undefined,
    bookingLabel: booking.label ? labels[booking.label] : undefined,
    placeLabel: place ? labels[selectGeoReliability(place).label ?? "pending"] : undefined,
    transport: segment
      ? {
          ...segment,
          title: modes[segment.mode],
          label: labels[selectTransportReliability(segment).label ?? "pending"]
        }
      : undefined
  };
}
export type Stop = ReturnType<typeof selectStop>;
const selectDomain = (s: StudioState) => s.workspace.record!.domain;
export const selectPlan = createSelector(
  [selectDomain, (s: StudioState) => s.selection.currentDayId],
  (domain, id) => {
    const days = selectOrderedDays(domain);
    const day = days.find((day) => day.id === id) ?? days[0];
    const items = day
      ? selectOrderedItemsForDay(domain, day.id).map((item) => selectStop(domain, item))
      : [];
    const mapped = mapWorkspaceToTripSpec(domain);
    const issues = mapped.document ? validateTripSpecSemantics(mapped.document) : mapped.issues;
    const groups = selectCandidateGroups(domain);
    const candidates = groups.flatMap((g) =>
      g.candidates
        .filter((c) => c.state === "available")
        .map((c) => ({ ...c, group: g.alternativeGroup?.title }))
    );
    return {
      trip: domain.trip,
      days,
      day,
      overview: days.map((d) => {
        const entries = selectOrderedItemsForDay(domain, d.id);
        return {
          id: d.id,
          route: entries.map((item) => {
            const ride = domain.transportSegmentsById["segment_before:" + item.id];
            // Scheduling a candidate adds an empty, stale transport placeholder.
            // Keep it stale in the workspace. A walk on the map is only a reference.
            const empty =
              ride?.mode === "custom" &&
              ride.status === "stale" &&
              ride.origin === "imported_unknown" &&
              !ride.locked &&
              !ride.fileSource &&
              ride.distanceKm == null &&
              ride.durationMinutes == null;
            return {
              id: item.id,
              title: item.title,
              geo: domain.placesById[item.place_id ?? ""]?.geo,
              mode: empty ? undefined : ride?.mode
            };
          }),
          titles: entries.map((s) => (s.priority === "must" ? "★ " : "") + s.title)
        };
      }),
      items,
      issues,
      candidates,
      places: domain.placesById,
      count: Object.keys(domain.travelersById).length || domain.trip.traveler_count,
      daily: selectDailyBudget(domain, day?.id ?? ""),
      total: selectTotalBudget(domain),
      perPerson: selectPerPersonBudget(domain),
      missing: selectMissingBudgetItems(domain).length,
      tripCosts: domain.tripExpenseIds.flatMap((id) =>
        domain.expensesById[id] ? [expenseInfo(domain.expensesById[id]!)] : []
      ),
      dayCounts: days.map((d) => domain.itemOrderByDayId[d.id]?.length ?? 0)
    };
  }
);
export type PlanData = ReturnType<typeof selectPlan>;
