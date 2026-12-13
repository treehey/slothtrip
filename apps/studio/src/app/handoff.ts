import type { WorkspaceDocument } from "@slothtrip/core";
import { selectOrderedDays, selectOrderedItemsForDay } from "@slothtrip/core";
import type { Geo } from "@slothtrip/schema";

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
