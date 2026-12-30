import {
  TRIPSPEC_SCHEMA_VERSION,
  isTripSpecGeo,
  type Geo,
  type TripSpecDocument,
  type Day,
  type CandidateItem,
  type Place
} from "@slothtrip/schema";
import { IMPORT_LIMITS } from "./limits.js";

type OutlineResult = { ok: true; document: TripSpecDocument } | { ok: false; error: string };
const invalid = (error: string) => ({ ok: false, error }) as const;

const openFence = /^```(?:text|txt|plain(?:text)?|markdown|md)?\s*$/iu;
const closeFence = /^```\s*$/u;
const looksLikeRouteRow = (line: string) =>
  /^(?:标题|城市|备选)\s*[:：]/u.test(line) ||
  /^(?:第\s*\d+\s*天|d(?:ay)?\s*\d+)\s*(?:[（(][^()（）]+[）)])?\s*[:：]/iu.test(line) ||
  (/→|->/u.test(line) && !/[:：]/u.test(line));

function unwrapSingleFence(rows: string[]): string[] {
  let open = -1;
  let block: [number, number] | undefined;
  for (const [i, raw] of rows.entries()) {
    const trimmed = raw.trim();
    if (open === -1) {
      if (openFence.test(trimmed)) {
        if (block) return rows;
        open = i;
      } else if (trimmed.startsWith("```")) {
        return rows;
      }
    } else if (closeFence.test(trimmed)) {
      block = [open, i];
      open = -1;
    } else if (trimmed.startsWith("```")) {
      return rows;
    }
  }
  if (open !== -1 || !block) return rows;
  const [start, end] = block;
  const outside = [...rows.slice(0, start), ...rows.slice(end + 1)];
  if (outside.some((r) => looksLikeRouteRow(r.trim()))) return rows;
  return rows.slice(start + 1, end);
}

// Compile a short, explicitly delimited itinerary. The output must still go through
// runStructuredImport, including the isolated preview and user confirmation.
export function compileOutline(source: string, startDate: string): OutlineResult {
  const start = new Date(startDate + "T00:00:00Z");
  if (
    !/^\d{4}-\d{2}-\d{2}$/u.test(startDate) ||
    !Number.isFinite(start.getTime()) ||
    start.toISOString().slice(0, 10) !== startDate
  )
    return invalid("请选择有效的出发日期。");
  if (source.length > IMPORT_LIMITS.stringCharacters)
    return invalid("路线文字过长，请仅保留按天列出的地点。");
  const dateFor = (index: number) =>
    new Date(start.getTime() + index * 86400000).toISOString().split("T")[0]!;
  const days: Day[] = [];
  const places: Place[] = [];
  const candidates: CandidateItem[] = [];
  let title = "";
  let city = "";
  const rows = unwrapSingleFence(source.trim().split(/\r?\n/u));
  for (const [line, row] of rows.entries()) {
    // 兼容外部 AI 常见的 Markdown 标题、列表前缀、加粗及行尾硬换行反斜杠，保留单 * 必去标记。
    const text = row
      .trim()
      .replace(/\\$/u, "")
      .trim()
      .replace(/^(?:#{1,6}|[-+•*])\s+/u, "")
      .replace(/\*\*([^*]+)\*\*/gu, "$1")
      .trim();
    if (!text) continue;
    const error = (detail: string) => invalid(`第 ${line + 1} 行，${detail}`);
    const heading = /^标题\s*[:：]\s*(.*)$/u.exec(text);
    if (heading) {
      if (title || !heading[1]) return error("请只写一个非空的行程标题。");
      title = heading[1];
      continue;
    }
    const destination = /^城市\s*[:：]\s*(.*)$/u.exec(text);
    if (destination) {
      city = destination[1]?.trim() ?? "";
      if (!city || city.length > 80 || /[→【】]/u.test(city))
        return error("一次写一个城市，例如「城市：成都」。");
      continue;
    }
    const day =
      /^(?:第\s*(\d+)\s*天|d(?:ay)?\s*(\d+))\s*(?:[（(]([^()（）]+)[）)])?\s*[:：]\s*(.*)$/iu.exec(
        text
      );
    const pool = /^备选\s*[:：]\s*(.*)$/u.exec(text);
    if (!day && !pool && (!/→|->/u.test(text) || /[:：]/u.test(text)))
      return error("每天写一行，例如「第1天：西湖 → 断桥」。请删去额外的说明。");
    const number = days.length + 1;
    if (day && Number(day[1] ?? day[2]) !== number)
      return error(`应从第 1 天起连续排列，这里应为第 ${number} 天。`);
    const current: Day = { id: "day_" + number, date: dateFor(days.length), items: [] };
    if (day?.[3]?.trim()) current.title = day[3].trim();
    if (!pool) {
      if (number > IMPORT_LIMITS.days || current.date.length !== 10)
        return error("行程超出支持的天数或日期范围。");
      days.push(current);
    }
    const content = day?.[4] ?? pool?.[1] ?? text;
    if (!pool && content === "留白") continue;
    for (const segment of content.split(/→|->/u)) {
      const part = /^(\*?)\s*([^【】*]+?)(?:【([^【】]+)】)?$/u.exec(
        segment.trim().replace(/^\\\*/u, "*")
      );
      const value = part?.[2]?.trim() ?? "";
      const position =
        /@(WGS84|GCJ02|BD09)\s*[(（]\s*(-?\d+(?:\.\d+)?)\s*[,，]\s*(-?\d+(?:\.\d+)?)\s*[)）]$/u.exec(
          value
        );
      const name = position ? value.slice(0, position.index).trim() : value;
      if (!name || !part || name === "留白")
        return error("请检查地点、箭头和备注。一个地点可以写成「*断桥【傍晚去】」。");
      const geo: Geo | undefined = position
        ? {
            crs: position[1] as Geo["crs"],
            latitude: Number(position[2]),
            longitude: Number(position[3]),
            source: "imported"
          }
        : undefined;
      if (/@\s*(WGS|GCJ|BD0)/iu.test(name) || (geo && !isTripSpecGeo(geo)))
        return error("坐标格式应为 @坐标系(纬度,经度)，不确定时请删去坐标。");
      if (places.length >= IMPORT_LIMITS.places) return error("地点过多，请拆成多次旅行。");
      // Names alone are not unique: keep independent places until the user verifies them.
      const id = "place_" + (places.length + 1);
      places.push({ id, name, ...(city ? { city } : {}), ...(geo ? { geo } : {}) });
      const notes = part[3]?.trim();
      const fields = {
        title: name,
        place_id: id,
        ...(notes ? { notes } : {}),
        ...(part[1] ? { priority: "must" as const } : {})
      };
      if (pool)
        candidates.push({
          id: "candidate_" + (candidates.length + 1),
          priority: "backup",
          ...fields
        });
      else
        current.items.push({
          id: "item_" + places.length,
          type: "other",
          time: { precision: "unscheduled" },
          ...fields
        });
    }
  }
  if (!days.length) return invalid("请至少列出一天的行程。还没安排的一天可以写「第1天：留白」。");
  return {
    ok: true,
    document: {
      schema_version: TRIPSPEC_SCHEMA_VERSION,
      trip: {
        id: "trip_outline",
        title: title || "我的旅行",
        start_date: startDate,
        end_date: days.at(-1)!.date,
        default_currency: "CNY"
      },
      places,
      days,
      travelers: [],
      alternative_groups: [],
      trip_expenses: [],
      candidate_items: candidates
    }
  };
}
