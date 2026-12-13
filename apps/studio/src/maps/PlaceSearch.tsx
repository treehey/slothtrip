import { useEffect, useState } from "react";
import type { Geo } from "@slothtrip/schema";
import { loadPlaces, atlasSource, distance, type Hit } from "./gazetteer.js";

// The search string never leaves the browser. Nearby results come first when
// a day already has positions. No server sees a user's search or the text.
export function PlaceSearch({
  term,
  center,
  city,
  select
}: {
  term: string;
  center?: Geo;
  city?: string;
  select: (hit: Hit) => void;
}) {
  const [last, show] = useState<{ term: string; results?: Hit[]; origin?: Geo }>();
  const query = term.trim();
  useEffect(() => {
    if (query.length < 2) return;
    let live = true;
    const id = setTimeout(() => {
      void loadPlaces().then(
        (db) => {
          const origin = city ? (db.city(city) ?? center) : center;
          if (live) show({ term: query, results: db.options(query, origin, city), origin });
        },
        () => {
          if (live) show({ term: query });
        }
      );
    }, 180);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [query, center, city]);
  if (query.length < 2) return null;
  if (last?.term !== query) return <small role="status">正在查本机地名库…</small>;
  if (!last.results) return <small>暂时无法载入地名库。可以手动补充坐标。</small>;
  if (!last.results.length)
    return <small>未找到这个名称。试试更短的关键词、正式名称，或在地图上选点。</small>;
  return (
    <div className="places-found">
      <small>
        选择参考位置 ·{" "}
        <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer">
          Wikidata
        </a>{" "}
        /{" "}
        <a href={atlasSource} target="_blank" rel="noreferrer">
          Atlas of China
        </a>
      </small>
      <div>
        {last.results.map((hit, i) => (
          <button type="button" key={i} onClick={() => select(hit)}>
            <strong>{hit.name}</strong>
            <small>
              {last.origin
                ? (city ? "距城市参考点 " : "距附近站点 ") +
                  distance(last.origin, hit.geo).toFixed(1) +
                  " km · "
                : ""}
              {hit.geo.latitude}, {hit.geo.longitude}
            </small>
          </button>
        ))}
      </div>
    </div>
  );
}
