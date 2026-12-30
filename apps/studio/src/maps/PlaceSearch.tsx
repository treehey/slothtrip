import { useEffect, useId, useState } from "react";
import type { Geo } from "@slothtrip/schema";
import { loadPlaces, atlasSource, distance, type Hit } from "./gazetteer.js";
import { lookupNotice, osmCreditUrl, searchOnlinePlaces, type OnlineHit } from "./onlineGeocode.js";

// 输入时只查本机词库，点击联网查找后才向 Photon 发送查询。
export function PlaceSearch({
  term,
  center,
  city,
  select
}: {
  term: string;
  center?: Geo;
  city?: string;
  select: (hit: Pick<Hit, "name" | "geo">) => void;
}) {
  const [last, show] = useState<{ term: string; results?: Hit[]; origin?: Geo }>();
  const [online, setOnline] = useState<{
    key: string;
    status: "loading" | "done" | "error";
    results: OnlineHit[];
  }>();
  const query = term.trim();
  const lookupHint = useId();
  const onlineKey = `${query}|${city ?? ""}`;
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
  const origin = last?.term === query ? (last.origin ?? center) : center;
  const onlineForQuery = online?.key === onlineKey ? online : undefined;
  async function lookupOnline() {
    setOnline({ key: onlineKey, status: "loading", results: [] });
    try {
      const results = await searchOnlinePlaces(query, { center: origin, city, limit: 6 });
      setOnline((current) =>
        current?.key === onlineKey ? { key: onlineKey, status: "done", results } : current
      );
    } catch {
      setOnline((current) =>
        current?.key === onlineKey ? { key: onlineKey, status: "error", results: [] } : current
      );
    }
  }
  const localBlock =
    last?.term !== query ? (
      <small role="status">正在查本机地名库…</small>
    ) : !last.results ? (
      <small>暂时无法载入本机地名库。可以联网查地名或手动补充坐标。</small>
    ) : !last.results.length ? (
      <small>本机词库未找到这个名称。试试更短的关键词、联网查地名，或在地图上选点。</small>
    ) : (
      <div className="places-found">
        <small>
          本机参考位置 ·{" "}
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
  return (
    <div className="place-search-results">
      {localBlock}
      <div className="online-lookup">
        {(!onlineForQuery || onlineForQuery.status === "error") && (
          <small id={lookupHint}>{lookupNotice}</small>
        )}
        {!onlineForQuery && (
          <button
            type="button"
            className="link"
            aria-describedby={lookupHint}
            onClick={() => void lookupOnline()}
          >
            联网查地名（OpenStreetMap）
          </button>
        )}
        {onlineForQuery?.status === "loading" && (
          <small role="status">正在通过 OpenStreetMap 查找「{query}」…</small>
        )}
        {onlineForQuery?.status === "error" && (
          <small role="alert">
            暂时无法联网查找。可以稍后重试，或试试更短的关键词。{" "}
            <button
              type="button"
              className="link"
              aria-describedby={lookupHint}
              onClick={() => void lookupOnline()}
            >
              重试
            </button>
          </small>
        )}
        {onlineForQuery?.status === "done" && !onlineForQuery.results.length && (
          <small>OpenStreetMap 也没有找到这个名称。试试去掉后缀或搜附近主地标。</small>
        )}
        {onlineForQuery?.status === "done" && onlineForQuery.results.length > 0 && (
          <div className="places-found">
            <small>
              在线参考位置 ·{" "}
              <a href={osmCreditUrl} target="_blank" rel="noreferrer">
                OpenStreetMap
              </a>
              （Photon）
            </small>
            <div>
              {onlineForQuery.results.map((hit, i) => (
                <button type="button" key={i} onClick={() => select(hit)}>
                  <strong>{hit.name}</strong>
                  <small>
                    {hit.area ? hit.area + " · " : ""}
                    {origin
                      ? (city ? "距参考点 " : "距附近站点 ") +
                        distance(origin, hit.geo).toFixed(1) +
                        " km · "
                      : ""}
                    {hit.geo.latitude}, {hit.geo.longitude}
                  </small>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
