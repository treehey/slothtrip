import { useState, useMemo } from "react";
import { loadPlaces, locate } from "./maps/gazetteer.js";
import { setWorldEnabled } from "./maps/preference.js";
import { lookup, creditUrl, extractLakeNotes } from "./maps/atlas.js";
import { compileOutline, IMPORT_LIMITS } from "@slothtrip/importer";
import { guidebookPrompt } from "@slothtrip/prompts";
import { useStudio } from "./app/useStudio.js";
import { ImportPanel } from "./Start.js";
import { Icon } from "./ui/Icon.js";
import { Panel } from "./ui/Panel.js";
import { sampleReplies } from "./app/cityDemo.js";

function nextSaturday() {
  const d = new Date();
  d.setDate(d.getDate() + (6 - d.getDay() || 7));
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0")
  ].join("-");
}

const { chengdu: sample, tokyo } = sampleReplies;

export function Guidebook({
  active,
  reply = false,
  close,
  done
}: {
  active: boolean;
  reply?: boolean;
  close: () => void;
  done: () => void;
}) {
  const { state, dispatch } = useStudio();
  const [material, setMaterial] = useState("");
  const [images, setImages] = useState(false);
  const [inChat, chat] = useState(false);
  const source = images || inChat ? "" : material;
  const local = useMemo(() => extractLakeNotes(source), [source]);
  const [preferences, setPreferences] = useState("");
  const [outline, setOutline] = useState("");
  const [matching, working] = useState(false);
  const [fallback, unavailable] = useState(false);
  const [online, connect] = useState(true);
  const [dateOverride, setStart] = useState<string>();
  const existingDate = reply ? state.workspace.record?.domain.trip.start_date : undefined;
  const start = dateOverride ?? existingDate ?? nextSaturday();
  const [matchLocal, match] = useState<boolean>();
  const parsed = useMemo(() => compileOutline(outline, start), [outline, start]);
  const matches = parsed.ok
    ? parsed.document.places.filter(
        (p) => !p.geo && (!p.city || p.city.startsWith("杭州")) && lookup(p.name)
      )
    : [];
  const useLake =
    matches.length > 0 &&
    (matchLocal ??
      (parsed.ok &&
        (parsed.document.trip.title.includes("杭州") ||
          matches.some((p) => p.city?.startsWith("杭州")))));
  const [editing, edit] = useState(false);
  const [backToSource, allowSource] = useState(false);
  const pasting = editing || (reply && !backToSource);
  const [manual, setManual] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, fail] = useState("");
  if (!active) return null;
  const busy = matching || state.import.phase === "reading";
  function clear() {
    setImages(false);
    setMaterial("");
    setPreferences("");
    setOutline("");
    setManual(false);
    setCopied(false);
    edit(false);
    fail("");
    setStart(undefined);
    match(undefined);
    unavailable(false);
    chat(false);
    allowSource(false);
  }
  if (state.import.preview)
    return (
      <ImportPanel
        outline
        catalogError={fallback}
        showMap={online}
        close={close}
        done={() => {
          const id = state.import.preview?.normalizedCandidate?.trip.id;
          if (id) setWorldEnabled(id, online);
          clear();
          done();
        }}
      />
    );
  async function preview() {
    const result = compileOutline(outline, start);
    if (!result.ok) return fail(result.error);
    working(true);
    unavailable(false);
    const needsNames = result.document.places.some(
      (p) => !p.geo && !(useLake && lookup(p.name) && (!p.city || p.city.startsWith("杭州")))
    );
    const db = needsNames
      ? await loadPlaces().catch(() => {
          unavailable(true);
          return undefined;
        })
      : undefined;
    locate(result.document, db, useLake);
    working(false);
    result.document.trip.id = "trip_" + crypto.randomUUID();
    fail("");
    const response = await dispatch({
      type: "import-content",
      source: { kind: "paste", fileName: "pasted-trip.json", text: JSON.stringify(result.document) }
    });
    if (response.status !== "accepted")
      fail("未能保存预览。请检查本机存储空间后重试，原行程已保留。");
  }
  return (
    <Panel title={pasting ? "把 AI 回复放上地图" : "整理我的攻略"} onClose={close} locked={busy}>
      <div className="flow-tabs" role="group" aria-label="与外部 AI 协作">
        <button
          disabled={busy}
          aria-pressed={!pasting}
          onClick={() => {
            edit(false);
            allowSource(true);
            fail("");
          }}
        >
          1 · 复制给 AI
        </button>
        <button
          disabled={busy}
          aria-pressed={pasting}
          onClick={() => {
            if (!outline && compileOutline(source, start).ok) setOutline(source);
            edit(true);
            fail("");
          }}
        >
          2 · 粘贴 AI 回复
        </button>
      </div>
      {pasting ? (
        <>
          {copied && (
            <div className="callout" role="status">
              {images
                ? "已复制整理要求。把要求和截图一起发给能看图的 AI，再把回复粘贴到下方。"
                : inChat
                  ? "已复制要求。粘贴到已有攻略的 AI 对话，等它整理好，把回复带回来。"
                  : "已复制攻略和要求。粘贴到你常用的 AI，等它整理好，把回复粘贴到下方。"}
            </div>
          )}
          <label>
            每日路线
            <textarea
              aria-label="每日路线"
              rows={6}
              value={outline}
              disabled={busy}
              onChange={(e) => {
                setOutline(e.target.value);
                if (!e.target.value.trim()) match(undefined);
                fail("");
              }}
              placeholder={sample}
            />
          </label>
          <div className="format-hint">
            <p className="subtle">
              用「城市：成都」指定位置范围，换城市时另起一行。每天一行，地点用 → 分隔。*
              标出必去，【】里写提醒。
            </p>
            {!outline && (
              <div className="actions">
                <button className="link" onClick={() => setOutline(sample)}>
                  填入示例试试
                </button>
                <button className="link" onClick={() => setOutline(tokyo)}>
                  试试东京
                </button>
                <button className="link" onClick={() => setOutline("第1天：留白")}>
                  从空白一天开始
                </button>
              </div>
            )}
          </div>
          {matches.length > 0 && (
            <div className="geo-suggestions">
              <label className="match-choice">
                <input
                  type="checkbox"
                  checked={useLake}
                  onChange={(e) => match(e.target.checked)}
                />
                用杭州西湖离线地图匹配 {matches.length} 处地名
              </label>
              <small>
                {matches
                  .slice(0, 6)
                  .map((m) => m.name)
                  .join("、")}
                {matches.length > 6 ? "等" : ""}。请核对同名地点，其他城市请取消勾选。
              </small>
              <a href={creditUrl} target="_blank" rel="noreferrer">
                © OpenStreetMap 贡献者
              </a>
            </div>
          )}
          <label>
            出发日期
            <input
              type="date"
              aria-label="出发日期"
              value={start}
              disabled={busy}
              onChange={(e) => {
                setStart(e.target.value);
                fail("");
              }}
            />
            <small>
              {existingDate ? "默认沿用当前行程的出发日期。" : "默认从下个周六开始。"}
              请在预览前核对日期。
            </small>
          </label>
          <div className="map-permission">
            <label className="match-choice">
              <input
                type="checkbox"
                disabled={busy}
                checked={online}
                onChange={(e) => connect(e.target.checked)}
              />
              显示全球底图
            </label>
            <small>
              地名在本机匹配。预览时 OpenFreeMap 仅收到可视区域的图块请求。取消勾选仍可编排路线。
            </small>
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button
              className="primary"
              disabled={!outline.trim() || !start || busy}
              onClick={preview}
            >
              {matching ? "正在匹配地名…" : busy ? "生成中…" : "预览路线"}
              <Icon name="arrow" />
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                edit(false);
                allowSource(true);
                fail("");
              }}
            >
              返回攻略
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="material-tabs modes" role="group" aria-label="素材形式">
            <button
              aria-pressed={!images && !inChat}
              onClick={() => {
                setImages(false);
                chat(false);
                setManual(false);
              }}
            >
              文字攻略
            </button>
            <button
              aria-pressed={images}
              onClick={() => {
                setImages(true);
                chat(false);
                setManual(false);
              }}
            >
              攻略截图
            </button>
            <button
              aria-pressed={inChat}
              onClick={() => {
                chat(true);
                setImages(false);
                setManual(false);
              }}
            >
              已在 AI 里
            </button>
          </div>
          {inChat ? (
            <div className="callout">
              攻略已发给 AI 的话，只需复制整理要求到原来的对话。这里不会读取对话或发送资料。
            </div>
          ) : images ? (
            <div className="callout">
              <b>截图留在你常用的 AI 里</b>
              <p>
                复制下方整理要求，和一张或多张截图一起发给能看图的
                AI。收到回复后回到这里粘贴。SlothTrip 不会读取图片或对话。
              </p>
            </div>
          ) : (
            <>
              <p className="subtle">
                把几篇攻略或零散笔记贴在一起。复制后，自己发给常用的 AI 整理，再把结果带回来。
              </p>
              <label>
                攻略原文
                <textarea
                  rows={6}
                  maxLength={IMPORT_LIMITS.stringCharacters}
                  value={material}
                  placeholder="粘贴攻略正文，或写下你想去的地方。这里不会打开链接。"
                  onChange={(e) => {
                    setMaterial(e.target.value);
                    setManual(false);
                    setCopied(false);
                  }}
                />
              </label>
            </>
          )}
          <label>
            天数和偏好（可选）
            <input
              value={preferences}
              placeholder="两天，不早起，一定想去断桥，喜欢小店"
              onChange={(e) => {
                setPreferences(e.target.value);
                setManual(false);
                setCopied(false);
              }}
            />
          </label>
          <p className="subtle">
            {inChat
              ? "只复制要求和偏好，不带入其他输入框里的内容。"
              : images
                ? "只复制整理要求和偏好。发送截图前请遮住私人信息。"
                : "原文只在本标签页暂存，刷新后清空。复制会包含原文和偏好，请先删去私人信息。"}
          </p>
          {local && !outline && !compileOutline(source, start).ok && (
            <div className="geo-suggestions">
              <button
                className="secondary"
                onClick={() => {
                  setOutline(local.text);
                  match(true);
                  setCopied(false);
                  edit(true);
                }}
              >
                提取 {local.count} 处杭州地名，先看路线
              </button>
              <small>
                仅按西湖地名表和原文顺序提取，可能漏掉小店或保留不想去的地方。下一步可修改。
              </small>
            </div>
          )}
          {manual && (
            <label>
              <span role="alert">浏览器未允许复制，请手动复制这段内容发给 AI。</span>
              <textarea
                readOnly
                value={guidebookPrompt(source, preferences, inChat)}
                onFocus={(e) => e.currentTarget.select()}
              />
            </label>
          )}
          <div className="actions">
            <button
              className="primary"
              disabled={!inChat && !images && !material.trim()}
              onClick={async () => {
                const result = await dispatch({
                  type: "copy-guidebook",
                  material: source,
                  inChat,
                  preferences
                });
                if (result.status === "accepted") {
                  setCopied(true);
                  edit(true);
                } else setManual(true);
              }}
            >
              <Icon name="copy" />
              {inChat ? "复制整理要求" : images ? "复制截图整理要求" : "复制攻略和整理要求"}
            </button>
            <button
              className="secondary"
              onClick={() => {
                if (!outline && compileOutline(source, start).ok) setOutline(source);
                setCopied(false);
                edit(true);
              }}
            >
              直接写或粘贴路线
            </button>
          </div>
          {(material || preferences || outline) && (
            <button className="link" onClick={clear}>
              清空本次输入
            </button>
          )}
        </>
      )}
    </Panel>
  );
}
