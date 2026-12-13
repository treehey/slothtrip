import { useState } from "react";
import { PlaceSearch } from "./maps/PlaceSearch.js";
import { usable } from "./maps/mercator.js";
import type { Geo, Place } from "@slothtrip/schema";
import { covered, lookup, suggestions, creditUrl } from "./maps/atlas.js";
import { useStudio } from "./app/useStudio.js";
import type { PlanData } from "./app/plan.js";
import { Panel } from "./ui/Panel.js";
import { Icon } from "./ui/Icon.js";

export function AddPlace({
  plan,
  close,
  picked
}: {
  plan: PlanData;
  close: () => void;
  picked?: Geo;
}) {
  const { state, dispatch } = useStudio();
  const [name, setName] = useState("");
  const [point, setPoint] = useState(picked);
  const anchor = plan.items.map((s) => s.place?.geo).find(usable);
  const matches = point || (anchor && !covered(anchor)) ? [] : suggestions(name);
  const [notes, setNotes] = useState("");
  const [error, fail] = useState(false);
  const index = plan.items.findIndex((s) => s.item.id === state.selection.selectedItemId);
  const [position, insert] = useState(index === -1 ? plan.items.length : index + 1);
  const day = plan.day;
  if (!day) return null;
  async function add(backup: boolean) {
    if (!name.trim() || !day) return;
    const result = await dispatch({
      type: "add-place",
      name,
      notes,
      geo: point,
      target: backup ? undefined : { dayId: day.id, index: position }
    });
    if (result.status === "accepted") {
      if (backup) await dispatch({ type: "select-item" });
      close();
    } else fail(true);
  }
  return (
    <Panel title="添加想去的地方" onClose={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void add(false);
        }}
      >
        <label>
          地点名称
          <input
            required
            maxLength={200}
            value={name}
            placeholder="公园、小店、车站…"
            onChange={(e) => {
              setName(e.target.value);
              if (point !== picked) setPoint(undefined);
            }}
          />
        </label>
        {point ? (
          <div className="callout">
            <small>
              {picked === point ? "地图选点" : "参考位置 · " + name} · WGS84 · {point.latitude},{" "}
              {point.longitude}
            </small>
            <button type="button" className="link" onClick={() => setPoint(undefined)}>
              移除坐标
            </button>
          </div>
        ) : (
          matches.length > 0 && (
            <div className="geo-suggestions">
              <small>杭州西湖 · 点选地名带入参考坐标</small>
              <div className="row">
                {matches.map((n) => (
                  <button
                    type="button"
                    key={n}
                    className="secondary"
                    onClick={() => {
                      setName(n);
                      setPoint(lookup(n));
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <a href={creditUrl} target="_blank" rel="noreferrer">
                © OpenStreetMap 贡献者
              </a>
            </div>
          )
        )}
        {!point && !!name.trim() && (!anchor || matches.length === 0) && (
          <PlaceSearch
            term={name}
            center={anchor}
            select={(hit) => {
              setName(hit.name);
              setPoint(hit.geo);
            }}
          />
        )}
        <label>
          想去的理由（可选）
          <input
            value={notes}
            placeholder="例如，朋友推荐这里的日落"
            onChange={(e) => setNotes(e.target.value)}
          />
        </label>
        <label>
          插入第 {plan.days.indexOf(day) + 1} 天的位置
          <select value={position} onChange={(e) => insert(Number(e.target.value))}>
            <option value={0}>第一站</option>
            {plan.items.map((s, i) => (
              <option key={s.item.id} value={i + 1}>
                第 {i + 1} 站「{s.item.title}」之后
              </option>
            ))}
          </select>
        </label>
        {error && <p role="alert">没有添加成功，请核对地点和顺序。</p>}
        <div className="actions">
          <button className="primary" disabled={!name.trim()}>
            <Icon name="plus" size={16} />
            加入路线
          </button>
          <button
            type="button"
            className="secondary"
            disabled={!name.trim()}
            onClick={() => add(true)}
          >
            先放备选
          </button>
        </div>
      </form>
    </Panel>
  );
}

export function Coordinates({ place }: { place: Place }) {
  const { dispatch } = useStudio();
  const geo = place.geo;
  const match =
    !geo && (!place.city || place.city.startsWith("杭州")) ? lookup(place.name) : undefined;
  const [latitude, lat] = useState(geo?.latitude.toString() ?? "");
  const [longitude, lon] = useState(geo?.longitude.toString() ?? "");
  const [crs, system] = useState<Geo["crs"]>(geo?.crs ?? "WGS84");
  const [status, show] = useState("");
  const [term, search] = useState(place.name);
  const [found, choose] = useState(false);
  if (geo?.locked)
    return (
      <small>
        坐标已锁定 · {geo.crs ?? "未知"} · {geo.latitude}, {geo.longitude}
      </small>
    );
  async function save() {
    const y = Number(latitude),
      x = Number(longitude);
    if (
      !latitude ||
      !longitude ||
      !Number.isFinite(y) ||
      !Number.isFinite(x) ||
      Math.abs(y) > 90 ||
      Math.abs(x) > 180 ||
      !crs ||
      crs === "UNKNOWN"
    ) {
      show("请检查纬度（±90）、经度（±180）和坐标系。");
      return;
    }
    const result = await dispatch({
      type: "confirm-place-match",
      placeId: place.id,
      geo: { latitude: y, longitude: x, crs }
    });
    show(result.status === "accepted" ? "ok" : "坐标未保存，请检查后重试。");
  }
  return (
    <>
      {match && (
        <div className="geo-suggestions">
          <small>
            杭州西湖同名地点 ·{" "}
            <a href={creditUrl} target="_blank" rel="noreferrer">
              © OpenStreetMap 贡献者
            </a>
          </small>
          <button
            type="button"
            className="secondary"
            onClick={async () => {
              const result = await dispatch({
                type: "confirm-place-match",
                placeId: place.id,
                geo: match
              });
              if (result.status !== "accepted") show("坐标未保存，请检查后重试。");
            }}
          >
            使用杭州「{place.name}」的位置
          </button>
        </div>
      )}
      <details className="geo-edit" onToggle={(e) => choose(e.currentTarget.open)}>
        <summary>{geo ? "核对坐标 · " + (geo.crs ?? "未知") : "补充坐标（可选）"}</summary>
        {found && (
          <div className="stack">
            <label>
              查找地点
              <input
                value={term}
                onChange={(e) => search(e.target.value)}
                placeholder="输入中英文地名"
              />
            </label>
            <PlaceSearch
              term={term}
              city={place.city}
              center={usable(geo) ? geo : undefined}
              select={(hit) => {
                lat(String(hit.geo.latitude));
                lon(String(hit.geo.longitude));
                system("WGS84");
                show("picked");
              }}
            />
            {status === "picked" && <small role="status">已填入参考坐标，请核对后确认。</small>}
          </div>
        )}
        <div className="stack" onChange={() => show("")}>
          <small>
            请按原始坐标系填写。确认后将更新同一地点的所有引用。当日有两处可比坐标即可查看方位。
          </small>
          <div className="pair">
            <label>
              纬度
              <input
                type="number"
                step="any"
                min="-90"
                max="90"
                value={latitude}
                onChange={(e) => lat(e.target.value)}
              />
            </label>
            <label>
              经度
              <input
                type="number"
                step="any"
                min="-180"
                max="180"
                value={longitude}
                onChange={(e) => lon(e.target.value)}
              />
            </label>
          </div>
          <label>
            坐标系
            <select value={crs} onChange={(e) => system(e.target.value as Geo["crs"])}>
              <option value="UNKNOWN" disabled>
                请选择
              </option>
              <option>WGS84</option>
              <option>GCJ02</option>
              <option>BD09</option>
            </select>
          </label>
          <button className="secondary" onClick={save}>
            确认地点和坐标
          </button>
          {status === "ok" ? (
            <small role="status">坐标已更新</small>
          ) : status && status !== "picked" ? (
            <small role="alert">{status}</small>
          ) : null}
        </div>
      </details>
    </>
  );
}
