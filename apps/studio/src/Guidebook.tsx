import { useId, useState, useMemo, type ReactNode } from "react";
import { loadPlaces, locate } from "./maps/gazetteer.js";
import { locateOnline, lookupNotice } from "./maps/onlineGeocode.js";
import { setWorldEnabled } from "./maps/preference.js";
import { lookup, creditUrl, extractLakeNotes } from "./maps/atlas.js";
import { compileOutline, IMPORT_LIMITS } from "@slothtrip/importer";
import { guidebookPrompt, planningPrompt } from "@slothtrip/prompts";
import { useStudio } from "./app/useStudio.js";
import {
  carryOverWorkspaceDetails,
  extractOutlineLines,
  hasReusableDetails
} from "./app/handoff.js";
import { ImportPanel } from "./Start.js";
import { Icon } from "./ui/Icon.js";
import { Panel } from "./ui/Panel.js";
import { notesByCity, sampleReplies } from "./app/cityDemo.js";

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
const discussPrompt = planningPrompt("discuss", "zh-CN").content;
type SourceMode = "text" | "images" | "chat" | "scratch";

export function OutlinePaste({
  outline,
  setOutline,
  dateOverride,
  setDateOverride,
  inheritExisting = false,
  backLabel,
  onBack,
  close,
  done,
  header,
  banner
}: {
  outline: string;
  setOutline: (value: string) => void;
  dateOverride?: string;
  setDateOverride: (value: string | undefined) => void;
  inheritExisting?: boolean;
  backLabel: string;
  onBack: () => void;
  close: () => void;
  done: () => void;
  header?: (busy: boolean) => ReactNode;
  banner?: ReactNode;
}) {
  const { state, dispatch } = useStudio();
  const existingDomain = inheritExisting ? state.workspace.record?.domain : undefined;
  const existingDate = existingDomain?.trip.start_date;
  const canCarryOver = hasReusableDetails(existingDomain);
  const [keepExisting, setKeepExisting] = useState(true);
  const [matching, working] = useState(false);
  const [fallback, unavailable] = useState(false);
  const [online, connect] = useState(true);
  const [onlineLookup, setOnlineLookup] = useState(true);
  const lookupHint = useId();
  const [onlineState, setOnlineState] = useState<"idle" | "done" | "failed">("idle");
  const [onlineNote, setOnlineNote] = useState("");
  const start = dateOverride ?? existingDate ?? nextSaturday();
  const [matchLocal, match] = useState<boolean>();
  const [error, fail] = useState("");

  const structured =
    /^\s*(?:\x60{3}(?:json|ya?ml)?\s*)?(?:\{|schema_version\s*:)/iu.test(outline) &&
    outline.includes("schema_version");
  const parsed = useMemo(() => compileOutline(outline, start), [outline, start]);
  const cleanupCandidate = useMemo(() => {
    if (!outline.trim() || parsed.ok) return undefined;
    const extracted = extractOutlineLines(outline);
    return extracted && compileOutline(extracted.text, start).ok ? extracted : undefined;
  }, [outline, parsed.ok, start]);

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

  const busy = matching || state.import.phase === "reading";

  async function preview(withOnline = onlineLookup) {
    const result = compileOutline(outline, start);
    if (!result.ok) return fail(result.error);
    working(true);
    unavailable(false);
    setOnlineState("idle");
    setOnlineNote("");
    if (inheritExisting && keepExisting && existingDomain) {
      carryOverWorkspaceDetails(result.document, existingDomain);
    }
    const needsNames = result.document.places.some(
      (p) => !p.geo && !(useLake && lookup(p.name) && (!p.city || p.city.startsWith("杭州")))
    );
    const db =
      needsNames || withOnline
        ? await loadPlaces().catch(() => {
            unavailable(true);
            return undefined;
          })
        : undefined;
    locate(result.document, db, useLake);
    if (withOnline && result.document.places.some((p) => !p.geo)) {
      setOnlineNote("正在联网补全地名…");
      const summary = await locateOnline(result.document, db, {
        onProgress: (completed, total) =>
          setOnlineNote(`正在联网补全地名（${completed}/${total}）…`)
      });
      if (summary.matched > 0) {
        setOnlineState("done");
        setOnlineNote(
          `已通过 OpenStreetMap 补全 ${summary.matched} 处参考坐标，请核对位置。` +
            (summary.skipped > 0 ? "其余未定位地点可在导入后逐个查找。" : "")
        );
      } else if (summary.failed > 0) {
        setOnlineState("failed");
        setOnlineNote("暂时无法连上 OpenStreetMap 地名服务，已保留已有坐标。");
      } else if (summary.attempted > 0) {
        setOnlineState("done");
        setOnlineNote("OpenStreetMap 未找到更多匹配地点，导入后可搜更短关键词或在地图上选点。");
      } else {
        setOnlineState("done");
        setOnlineNote("请先填写「城市：城市名」后再联网补全，以免匹配到其他城市的同名地点。");
      }
    }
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

  if (structured && state.import.preview)
    return <ImportPanel tripReply={!!state.workspace.record} close={close} done={done} />;
  if (state.import.preview)
    return (
      <ImportPanel
        outline
        compareExisting={inheritExisting && !!existingDomain}
        catalogError={fallback}
        showMap={online}
        onOnlineLookup={onlineState !== "done" ? () => void preview(true) : undefined}
        onlineBusy={matching}
        onlineNote={onlineNote}
        close={close}
        done={() => {
          const id = state.import.preview?.normalizedCandidate?.trip.id;
          if (id) setWorldEnabled(id, online);
          done();
        }}
      />
    );

  return (
    <Panel
      title={inheritExisting ? "粘贴调整后的路线" : "把 AI 回复放上地图"}
      onClose={close}
      locked={busy}
    >
      {header?.(busy)}
      {banner}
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
      {structured ? (
        <div className="field-group">
          <p className="subtle">
            {state.workspace.record
              ? "识别到完整 TripSpec。会用行程 ID 和版本标记核对当前行程。若要打开独立文件，请用「导入已有行程」。"
              : "识别到完整 TripSpec，预览后可导入全部行程数据。"}
          </p>
          {error && <p role="alert">{error}</p>}
          <button
            className="primary"
            disabled={busy}
            onClick={async () => {
              const result = await dispatch({
                type: "import-content",
                tripReply: !!state.workspace.record,
                source: {
                  kind: "paste",
                  fileName: outline.includes("{") ? "pasted-trip.json" : "pasted-trip.yaml",
                  text: outline
                }
              });
              if (result.status !== "accepted") fail("请检查行程文件和浏览器存储空间。");
            }}
          >
            {state.workspace.record ? "对比行程" : "预览完整行程"}
          </button>
        </div>
      ) : (
        <>
          <div className="format-hint">
            <p className="subtle">
              可直接粘贴含代码块的整段 AI 回复。用「城市：成都」指定范围，每天一行，地点用 → 分隔。*
              标出必去，【】里写提醒。
            </p>
            {!outline && !inheritExisting && (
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
          {cleanupCandidate && (
            <div className="callout row between">
              <span>检测到 {cleanupCandidate.dropped} 行额外对话说明，可一键提取纯路线。</span>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setOutline(cleanupCandidate.text);
                  fail("");
                }}
              >
                仅保留路线行
              </button>
            </div>
          )}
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
                setDateOverride(e.target.value);
                fail("");
              }}
            />
            <small>
              {existingDate ? "默认沿用当前行程的出发日期。" : "默认从下个周六开始。"}
              请在预览前核对日期。
            </small>
          </label>
          <div className="map-permission">
            {canCarryOver && (
              <>
                <label className="match-choice">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={keepExisting}
                    onChange={(e) => setKeepExisting(e.target.checked)}
                  />
                  保留同名站点的已有位置、时间、预约与预算
                </label>
                <small>
                  同城同名站点自动沿用已核实的坐标、排期和预约状态，并保留全程目标预算与公共费用。
                </small>
              </>
            )}
            <label className="match-choice">
              <input
                type="checkbox"
                disabled={busy}
                checked={online}
                onChange={(e) => {
                  connect(e.target.checked);
                  if (!e.target.checked) setOnlineLookup(false);
                }}
              />
              显示全球底图
            </label>
            <small>OpenFreeMap 会收到可见区域的地图请求。取消勾选也会关闭下方的联网补全。</small>
            <label className="match-choice">
              <input
                type="checkbox"
                disabled={busy}
                checked={onlineLookup}
                aria-describedby={lookupHint}
                onChange={(e) => setOnlineLookup(e.target.checked)}
              />
              本机未命中时联网补全地名（OpenStreetMap）
            </label>
            <small id={lookupHint}>
              {lookupNotice}只查询本机未匹配的地点，不发送行程日期或站点备注。
            </small>
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button
              className="primary"
              disabled={!outline.trim() || !start || busy}
              onClick={() => void preview()}
            >
              {matching ? onlineNote || "正在匹配地名…" : busy ? "生成中…" : "预览路线"}
              <Icon name="arrow" />
            </button>
            <button className="secondary" disabled={busy} onClick={onBack}>
              {backLabel}
            </button>
          </div>
        </>
      )}
    </Panel>
  );
}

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
  const [mode, setMode] = useState<SourceMode>("text");
  const [discussed, setDiscussed] = useState<"idle" | "copied" | "manual">("idle");
  const images = mode === "images";
  const scratch = mode === "scratch";
  const inChat = mode === "chat" || scratch;
  const source = mode === "text" ? material : "";
  const local = useMemo(() => extractLakeNotes(source), [source]);
  const [preferences, setPreferences] = useState("");
  const [outline, setOutline] = useState("");
  const [dateOverride, setDateOverride] = useState<string>();
  const existingDate = reply ? state.workspace.record?.domain.trip.start_date : undefined;
  const sampleDate = dateOverride ?? existingDate ?? nextSaturday();
  const [editing, edit] = useState(false);
  const [backToSource, allowSource] = useState(false);
  const pasting = editing || (reply && !backToSource);
  const [manual, setManual] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!active) return null;

  function chooseMode(next: SourceMode) {
    setMode(next);
    setManual(false);
    setDiscussed("idle");
  }
  function clear() {
    setMode("text");
    setDiscussed("idle");
    setMaterial("");
    setPreferences("");
    setOutline("");
    setDateOverride(undefined);
    setManual(false);
    setCopied(false);
    edit(false);
    allowSource(false);
  }

  const tabs = (busy: boolean) => (
    <div className="flow-tabs" role="group" aria-label="与外部 AI 协作">
      <button
        disabled={busy}
        aria-pressed={!pasting}
        onClick={() => {
          edit(false);
          allowSource(true);
        }}
      >
        1 · 复制给 AI
      </button>
      <button
        disabled={busy}
        aria-pressed={pasting}
        onClick={() => {
          if (!outline && compileOutline(source, sampleDate).ok) setOutline(source);
          edit(true);
        }}
      >
        2 · 粘贴 AI 回复
      </button>
    </div>
  );

  if (pasting) {
    return (
      <OutlinePaste
        outline={outline}
        setOutline={setOutline}
        dateOverride={dateOverride}
        setDateOverride={setDateOverride}
        inheritExisting={reply}
        backLabel="返回攻略"
        onBack={() => {
          edit(false);
          allowSource(true);
        }}
        close={close}
        done={() => {
          clear();
          done();
        }}
        header={tabs}
        banner={
          copied ? (
            <div className="callout" role="status">
              {images
                ? "已复制整理要求。把要求和截图一起发给能看图的 AI，再把回复粘贴到下方。"
                : scratch
                  ? "已复制要求。粘贴到刚才商量方案的 AI 对话，等它整理好，把回复带回来。"
                  : inChat
                    ? "已复制要求。粘贴到已有攻略的 AI 对话，等它整理好，把回复带回来。"
                    : "已复制攻略和要求。粘贴到你常用的 AI，等它整理好，把回复粘贴到下方。"}
            </div>
          ) : null
        }
      />
    );
  }

  return (
    <Panel title="整理我的攻略" onClose={close}>
      {tabs(false)}
      <div className="material-tabs modes" role="group" aria-label="素材形式">
        <button aria-pressed={mode === "text"} onClick={() => chooseMode("text")}>
          文字攻略
        </button>
        <button aria-pressed={images} onClick={() => chooseMode("images")}>
          攻略截图
        </button>
        <button aria-pressed={mode === "chat"} onClick={() => chooseMode("chat")}>
          已在 AI 里
        </button>
        <button aria-pressed={scratch} onClick={() => chooseMode("scratch")}>
          从零商量
        </button>
      </div>
      {scratch ? (
        <>
          <div className="callout">
            <b>还没有现成攻略？先和 AI 商量方案</b>
            <p>{discussPrompt}</p>
          </div>
          {discussed === "copied" && (
            <div className="callout" role="status">
              已复制商讨提示词。和 AI 聊定方案后，点下方「方案已定，复制整理要求」把对话变成路线。
            </div>
          )}
          {discussed === "manual" && (
            <label>
              <span role="alert">浏览器未允许复制，请手动复制这段商讨提示词发给 AI。</span>
              <textarea readOnly value={discussPrompt} onFocus={(e) => e.currentTarget.select()} />
            </label>
          )}
        </>
      ) : inChat ? (
        <div className="callout">
          攻略已发给 AI 的话，只需复制整理要求到原来的对话。这里不会读取对话或发送资料。
        </div>
      ) : images ? (
        <div className="callout">
          <b>截图留在你常用的 AI 里</b>
          <p>
            复制下方整理要求，和一张或多张截图一起发给能看图的 AI。收到回复后回到这里粘贴。SlothTrip
            不会读取图片或对话。
          </p>
        </div>
      ) : (
        <>
          <p className="subtle">
            把几篇攻略或零散笔记贴在一起。复制后，自己发给常用的 AI 整理，再把结果带回来。
          </p>
          <div className="field-group">
            <div className="row between field-head">
              <label htmlFor="guidebook-material">攻略原文</label>
              {material.trim() ? (
                <small className="char-count">{material.length} 字</small>
              ) : (
                <button
                  type="button"
                  className="link field-action"
                  onClick={() => {
                    setMaterial(notesByCity.chengdu.slice(0, 2).join("\n"));
                    if (!preferences.trim()) setPreferences(notesByCity.chengdu[2]!);
                    setManual(false);
                    setCopied(false);
                  }}
                >
                  填入示例攻略
                </button>
              )}
            </div>
            <textarea
              id="guidebook-material"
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
          </div>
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
        {scratch
          ? "这里只复制文字，不读取对话，也不会带入其他标签页里的内容。"
          : inChat
            ? "只复制要求和偏好，不带入其他输入框里的内容。"
            : images
              ? "只复制整理要求和偏好。发送截图前请遮住私人信息。"
              : "原文只在本标签页暂存，刷新后清空。复制会包含原文和偏好，请先删去私人信息。"}
      </p>
      {local && !outline && !compileOutline(source, sampleDate).ok && (
        <div className="geo-suggestions">
          <button
            className="secondary"
            onClick={() => {
              setOutline(local.text);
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
        {scratch && (
          <button
            className={discussed === "copied" ? "secondary" : "primary"}
            onClick={async () => {
              setManual(false);
              const result = await dispatch({
                type: "copy-official-prompt",
                phase: "discuss",
                language: "zh-CN"
              });
              setDiscussed(result.status === "accepted" ? "copied" : "manual");
            }}
          >
            <Icon name={discussed === "copied" ? "check" : "copy"} />
            {discussed === "copied" ? "已复制商讨提示词" : "复制商讨提示词"}
          </button>
        )}
        <button
          className={scratch && discussed !== "copied" ? "secondary" : "primary"}
          disabled={!inChat && !images && !material.trim()}
          onClick={async () => {
            setDiscussed("idle");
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
          {scratch
            ? "方案已定，复制整理要求"
            : inChat
              ? "复制整理要求"
              : images
                ? "复制截图整理要求"
                : "复制攻略和整理要求"}
        </button>
        <button
          className="link"
          onClick={() => {
            if (!outline && compileOutline(source, sampleDate).ok) setOutline(source);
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
    </Panel>
  );
}
