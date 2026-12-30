import type { WorkspaceDocument, WorkspaceItineraryItem } from "@slothtrip/core";
import { selectOrderedDays, selectOrderedItemsForDay } from "@slothtrip/core";
import type { Expense, Geo, Place, Source, TripSpecDocument } from "@slothtrip/schema";
import { protections } from "./plan.js";

// A narrow, visible copy of the current outline. No source text, booking codes,
// financial records, private links or traveler details are serialized here.
export function itineraryForChat(
  domain: WorkspaceDocument,
  includeNotes: boolean,
  includeCoords: boolean
) {
  const missing = new Set<string>();
  const clean = (s: string) =>
    s
      .replace(/[\n\r]+/gu, " ")
      .replace(/→|->/gu, "至")
      .replaceAll("【", "（")
      .replaceAll("】", "）")
      .replaceAll("*", "")
      .trim();
  function point(s: { title: string; place_id?: string; notes?: string; priority?: string }) {
    const place = domain.placesById[s.place_id ?? ""];
    const geo: Geo | undefined = place?.geo;
    if (place && !geo) missing.add(clean(s.title));
    const coord =
      includeCoords && geo?.crs && geo.crs !== "UNKNOWN"
        ? ` @${geo.crs}(${geo.latitude},${geo.longitude})`
        : "";
    const note = includeNotes && s.notes?.trim() ? "【" + clean(s.notes) + "】" : "";
    return (s.priority === "must" ? "*" : "") + clean(s.title) + coord + note;
  }
  const rows = ["标题：" + clean(domain.trip.title)];
  let city = "";
  for (const [i, d] of selectOrderedDays(domain).entries()) {
    const items = selectOrderedItemsForDay(domain, d.id);
    const places = new Set(
      items.map((s) => domain.placesById[s.place_id ?? ""]?.city).filter(Boolean)
    );
    const next = places.size === 1 ? [...places][0] : undefined;
    if (next && city !== next) {
      city = next;
      rows.push("城市：" + clean(next));
    }
    rows.push(
      "第" +
        (i + 1) +
        "天" +
        (d.title ? "（" + clean(d.title).replace(/[()（）]/gu, "") + "）" : "") +
        "：" +
        (items.map(point).join(" → ") || "留白")
    );
  }
  const candidates = Object.values(domain.candidatesById).filter((c) => c.state === "available");
  if (candidates.length) rows.push("备选：" + candidates.map(point).join(" → "));
  return { material: rows.join("\n"), missing: [...missing] };
}

/** 从无代码围栏但夹杂了 AI 寒暄语的粘贴内容中提取候选路线行，仅供用户显式点击清理。 */
export function extractOutlineLines(raw: string): { text: string; dropped: number } | undefined {
  const kept: string[] = [];
  let dropped = 0;
  for (const row of raw.trim().split(/\r?\n/u)) {
    const trimmed = row.trim();
    if (!trimmed) continue;
    if (/^```/u.test(trimmed)) {
      dropped++;
      continue;
    }
    const cleaned = trimmed
      .replace(/\\$/u, "")
      .trim()
      .replace(/^(?:#{1,6}|[-+•*])\s+/u, "")
      .replace(/\*\*([^*]+)\*\*/gu, "$1")
      .trim();
    const isRoute =
      /^(?:标题|城市|备选)\s*[:：]/u.test(cleaned) ||
      /^(?:第\s*\d+\s*天|d(?:ay)?\s*\d+)\s*(?:[（(][^()（）]+[）)])?\s*[:：]/iu.test(cleaned) ||
      (/→|->/u.test(cleaned) && !/[:：]/u.test(cleaned));
    if (isRoute) kept.push(cleaned);
    else dropped++;
  }
  return kept.length > 0 && dropped > 0 ? { text: kept.join("\n"), dropped } : undefined;
}

const normText = (value: string) => value.trim().replace(/\s+/gu, " ").toLowerCase();
const normCity = (city?: string) =>
  city ? normText(city).replace(/(?:特别行政区|自治区|自治州|地区|市|县|区)$/u, "") : "";

function citiesCompatible(a?: string, b?: string): boolean {
  const ca = normCity(a);
  const cb = normCity(b);
  if (!ca || !cb) return true;
  return ca === cb || ca.startsWith(cb) || cb.startsWith(ca);
}

export interface CarryOverSummary {
  matchedStops: number;
  keptCoords: number;
  keptDetails: number;
  keptTripSettings: boolean;
}

/** 判断当前工作区是否包含值得在继续调整时继承的已有坐标、排期、预约或预算信息。 */
export function hasReusableDetails(current?: WorkspaceDocument): boolean {
  if (!current) return false;
  if (
    current.trip.budget_target !== undefined ||
    current.tripExpenseIds.length > 0 ||
    Object.keys(current.travelersById).length > 0
  )
    return true;
  if (Object.values(current.placesById).some((p) => p.geo !== undefined)) return true;
  return Object.values(current.itemsById).some(
    (item) =>
      item.time.precision !== "unscheduled" ||
      item.booking !== undefined ||
      (item.protection !== undefined && item.protection !== "normal") ||
      item.expenseIds.length > 0 ||
      (item.sources?.length ?? 0) > 0
  );
}

function takeUniqueId(preferred: string, used: Set<string>): string {
  if (!used.has(preferred)) {
    used.add(preferred);
    return preferred;
  }
  let suffix = 2;
  while (used.has(`${preferred}_${suffix}`)) suffix++;
  const next = `${preferred}_${suffix}`;
  used.add(next);
  return next;
}

function cloneSources(sources: Source[] | undefined, usedIds: Set<string>): Source[] | undefined {
  if (!sources?.length) return undefined;
  return sources.map((s) => ({
    ...structuredClone(s),
    id: takeUniqueId(s.id, usedIds)
  }));
}

function remapOwner(
  copy: { owner_traveler_id?: string },
  travelerIds: ReadonlyMap<string, string>
) {
  if (copy.owner_traveler_id === undefined) return;
  const owner = travelerIds.get(copy.owner_traveler_id);
  if (owner) copy.owner_traveler_id = owner;
  else delete copy.owner_traveler_id;
}

function cloneExpense(
  expense: Expense,
  usedIds: Set<string>,
  travelerIds: ReadonlyMap<string, string>
): Expense {
  const copy = structuredClone(expense);
  copy.id = takeUniqueId(copy.id, usedIds);
  remapOwner(copy, travelerIds);
  return copy;
}

/**
 * 在「继续调整」重编译轻文本路线时，按同名同城继承原行程中已核实的坐标、时间、预约、
 * 保护状态、费用、参考来源以及全程预算与同行人，避免局部调整路线后丢失已有细节。
 */
export function carryOverWorkspaceDetails(
  draft: TripSpecDocument,
  current: WorkspaceDocument
): CarryOverSummary {
  const usedIds = new Set<string>([
    draft.trip.id,
    ...draft.places.map((p) => p.id),
    ...draft.days.map((d) => d.id),
    ...draft.days.flatMap((d) => d.items.map((i) => i.id)),
    ...(draft.candidate_items ?? []).map((c) => c.id)
  ]);

  let keptTripSettings = false;
  if (current.trip.default_currency && current.trip.default_currency !== "CNY") {
    draft.trip.default_currency = current.trip.default_currency;
    keptTripSettings = true;
  }
  if (current.trip.timezone) draft.trip.timezone = current.trip.timezone;
  if (current.trip.summary) draft.trip.summary = current.trip.summary;
  if (current.trip.budget_target) {
    draft.trip.budget_target = structuredClone(current.trip.budget_target);
    keptTripSettings = true;
  }

  const travelerIds = new Map<string, string>();
  const travelers = Object.values(current.travelersById).map((t) => {
    const id = takeUniqueId(t.id, usedIds);
    travelerIds.set(t.id, id);
    return { ...structuredClone(t), id };
  });
  if (current.trip.traveler_count !== undefined) {
    draft.trip.traveler_count = current.trip.traveler_count;
    keptTripSettings = true;
  }
  if (travelers.length) {
    draft.travelers = travelers;
    keptTripSettings = true;
  }

  const tripExpenses = current.tripExpenseIds
    .map((id) => current.expensesById[id])
    .filter((e): e is Expense => e !== undefined)
    .map((e) => cloneExpense(e, usedIds, travelerIds));
  if (tripExpenses.length) {
    draft.trip_expenses = tripExpenses;
    keptTripSettings = true;
  }

  const origPlaces = Object.values(current.placesById);
  const draftPlacesById = new Map(draft.places.map((p) => [p.id, p]));
  const carriedPlaceIds = new Set<string>();
  let keptCoords = 0;

  function applyOrigPlace(target: Place, orig: Place) {
    if (carriedPlaceIds.has(target.id)) return;
    carriedPlaceIds.add(target.id);
    if (!target.city && orig.city) target.city = orig.city;
    if (!target.address && orig.address) target.address = orig.address;
    if (!target.category && orig.category) target.category = orig.category;
    if (!target.geo && orig.geo) {
      target.geo = structuredClone(orig.geo);
      keptCoords++;
      if (orig.match_status === "confirmed" && orig.match_source === "manual") {
        target.match_status = "confirmed";
        target.match_source = "manual";
      } else if (orig.match_status === "auto_matched") {
        target.match_status = "auto_matched";
        target.match_source = orig.match_source ?? "imported";
      }
    }
    if (!target.sources?.length && orig.sources?.length) {
      target.sources = cloneSources(orig.sources, usedIds);
    }
  }

  function findOrigPlace(name: string, city?: string): Place | undefined {
    const key = normText(name);
    const matches = origPlaces.filter(
      (p) => normText(p.name) === key && citiesCompatible(p.city, city)
    );
    if (!matches.length) return undefined;
    if (city) {
      const exactCity = matches.find((p) => p.city && citiesCompatible(p.city, city));
      if (exactCity) return exactCity;
    }
    const withGeo = matches.filter((p) => p.geo !== undefined);
    if (withGeo.length === 1) return withGeo[0];
    return matches.length === 1 ? matches[0] : withGeo[0];
  }

  for (const place of draft.places) {
    const orig = findOrigPlace(place.name, place.city);
    if (orig) applyOrigPlace(place, orig);
  }

  const orderedOrigItems: WorkspaceItineraryItem[] = selectOrderedDays(current).flatMap((d) =>
    selectOrderedItemsForDay(current, d.id)
  );
  const consumedItemIds = new Set<string>();
  let matchedStops = 0;
  let keptDetails = 0;

  for (const day of draft.days) {
    for (const item of day.items) {
      const draftPlace = item.place_id ? draftPlacesById.get(item.place_id) : undefined;
      const key = normText(item.title);
      const orig = orderedOrigItems.find((candidate) => {
        if (consumedItemIds.has(candidate.id)) return false;
        const origPlace = candidate.place_id ? current.placesById[candidate.place_id] : undefined;
        const sameName =
          normText(candidate.title) === key || (origPlace && normText(origPlace.name) === key);
        return Boolean(sameName && citiesCompatible(origPlace?.city, draftPlace?.city));
      });
      if (!orig) continue;
      consumedItemIds.add(orig.id);
      matchedStops++;
      const origPlace = orig.place_id ? current.placesById[orig.place_id] : undefined;
      if (draftPlace && origPlace) applyOrigPlace(draftPlace, origPlace);

      let carried = false;
      if (orig.type !== "other") item.type = orig.type;
      if (orig.time.precision !== "unscheduled") {
        item.time = structuredClone(orig.time);
        carried = true;
      }
      if (orig.booking) {
        item.booking = structuredClone(orig.booking);
        remapOwner(item.booking, travelerIds);
        carried = true;
      }
      if (orig.protection && orig.protection !== "normal") {
        item.protection = orig.protection;
        carried = true;
      }
      if (!item.notes && orig.notes) {
        item.notes = orig.notes;
      }
      if (!item.priority && orig.priority && orig.priority !== "want") {
        item.priority = orig.priority;
      }
      const itemExpenses = orig.expenseIds
        .map((id) => current.expensesById[id])
        .filter((e): e is Expense => e !== undefined)
        .map((e) => cloneExpense(e, usedIds, travelerIds));
      if (itemExpenses.length) {
        item.expenses = itemExpenses;
        carried = true;
      }
      const sources = cloneSources(orig.sources, usedIds);
      if (sources?.length) {
        item.sources = sources;
        carried = true;
      }
      if (carried) keptDetails++;
    }
  }

  const origCandidates = Object.values(current.candidatesById).filter(
    (c) => c.state === "available"
  );
  for (const cand of draft.candidate_items ?? []) {
    const draftPlace = cand.place_id ? draftPlacesById.get(cand.place_id) : undefined;
    const key = normText(cand.title);
    const origCand = origCandidates.find((c) => {
      const p = c.place_id ? current.placesById[c.place_id] : undefined;
      return normText(c.title) === key && citiesCompatible(p?.city, draftPlace?.city);
    });
    if (origCand) {
      const origPlace = origCand.place_id ? current.placesById[origCand.place_id] : undefined;
      if (draftPlace && origPlace) applyOrigPlace(draftPlace, origPlace);
      if (!cand.notes && origCand.notes) cand.notes = origCand.notes;
      if (origCand.recommended_duration_minutes)
        cand.recommended_duration_minutes = origCand.recommended_duration_minutes;
      const sources = cloneSources(origCand.sources, usedIds);
      if (sources?.length) cand.sources = sources;
      if (origCand.estimatedExpenseId && current.expensesById[origCand.estimatedExpenseId]) {
        cand.estimated_expense = cloneExpense(
          current.expensesById[origCand.estimatedExpenseId]!,
          usedIds,
          travelerIds
        );
      }
      continue;
    }
    // 若该站是从原正式日程被 AI 退回到备选池的，也保留原备注与参考来源
    const demoted = orderedOrigItems.find((i) => {
      if (consumedItemIds.has(i.id)) return false;
      const p = i.place_id ? current.placesById[i.place_id] : undefined;
      return normText(i.title) === key && citiesCompatible(p?.city, draftPlace?.city);
    });
    if (demoted) {
      const origPlace = demoted.place_id ? current.placesById[demoted.place_id] : undefined;
      if (draftPlace && origPlace) applyOrigPlace(draftPlace, origPlace);
      if (!cand.notes && demoted.notes) cand.notes = demoted.notes;
      const sources = cloneSources(demoted.sources, usedIds);
      if (sources?.length) cand.sources = sources;
    }
  }

  return { matchedStops, keptCoords, keptDetails, keptTripSettings };
}

export interface RemovedStopInfo {
  title: string;
  movedToCandidates: boolean;
  tags: string[];
}

export interface ItineraryDiff {
  fromDays: number;
  toDays: number;
  added: string[];
  removed: RemovedStopInfo[];
  reorderedOrMoved: boolean;
  keptScheduledCount: number;
}

/** 生成新旧行程的可读语义对比摘要，帮助用户在确认替换前一眼看清变化与重要站点去向。 */
export function diffItinerary(current: WorkspaceDocument, next: WorkspaceDocument): ItineraryDiff {
  const oldDays = selectOrderedDays(current);
  const newDays = selectOrderedDays(next);
  const oldDayLists = oldDays.map((d) =>
    selectOrderedItemsForDay(current, d.id).map((i) => normText(i.title))
  );
  const newDayLists = newDays.map((d) =>
    selectOrderedItemsForDay(next, d.id).map((i) => normText(i.title))
  );

  const oldItems = oldDays.flatMap((d) => selectOrderedItemsForDay(current, d.id));
  const newItems = newDays.flatMap((d) => selectOrderedItemsForDay(next, d.id));
  const oldKeySet = new Set(oldItems.map((i) => normText(i.title)));
  const newKeySet = new Set(newItems.map((i) => normText(i.title)));
  const nextCandidateKeys = new Set(
    Object.values(next.candidatesById)
      .filter((c) => c.state === "available")
      .map((c) => normText(c.title))
  );

  const added: string[] = [];
  const seenAdded = new Set<string>();
  for (const item of newItems) {
    const k = normText(item.title);
    if (!oldKeySet.has(k) && !seenAdded.has(k)) {
      seenAdded.add(k);
      added.push(item.title);
    }
  }

  const removed: RemovedStopInfo[] = [];
  const seenRemoved = new Set<string>();
  for (const item of oldItems) {
    const k = normText(item.title);
    if (!newKeySet.has(k) && !seenRemoved.has(k)) {
      seenRemoved.add(k);
      const tags: string[] = [];
      if (item.priority === "must") tags.push("必去");
      if (item.booking?.status === "booked" || item.protection === "booked") tags.push("已预约");
      if (item.protection === "confirmed" || item.protection === "prefer_keep")
        tags.push(protections[item.protection]);
      if (
        item.protection === "paid" ||
        item.expenseIds.some((id) => current.expensesById[id]?.booking_status === "paid")
      ) {
        tags.push("已付款");
      }
      removed.push({
        title: item.title,
        movedToCandidates: nextCandidateKeys.has(k),
        tags
      });
    }
  }

  const reorderedOrMoved =
    oldDays.length !== newDays.length ||
    oldDayLists.some(
      (list, idx) =>
        list.length !== newDayLists[idx]?.length ||
        list.some((key, pos) => key !== newDayLists[idx]?.[pos])
    );

  const keptScheduledCount = newItems.filter(
    (item) =>
      item.time.precision !== "unscheduled" ||
      item.booking !== undefined ||
      item.expenseIds.length > 0
  ).length;

  return {
    fromDays: oldDays.length,
    toDays: newDays.length,
    added,
    removed,
    reorderedOrMoved,
    keptScheduledCount
  };
}
