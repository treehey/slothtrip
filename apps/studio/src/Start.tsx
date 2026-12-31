import { useState, type ReactNode } from "react";
import { planningPrompt, type PromptLanguage } from "@slothtrip/prompts";
import { TRIPSPEC_SCHEMA_VERSION } from "@slothtrip/schema";
import { IMPORT_LIMITS } from "@slothtrip/importer";
import {
  selectOrderedDays,
  selectOrderedItemsForDay,
  mapWorkspaceToTripSpec
} from "@slothtrip/core";
import { useStudio } from "./app/useStudio.js";
import { issueTitle, repairTitle } from "./app/issues.js";
import { Brand, Icon } from "./ui/Icon.js";
import { Landscape } from "./ui/Landscape.js";
import { Panel } from "./ui/Panel.js";
import type { StudioIntent } from "./app/contracts.js";
import { studioLink } from "./app/links.js";
import { diffItinerary } from "./app/handoff.js";
import { PreviewMap } from "./maps/PreviewMap.js";

export function Landing({
  resume,
  open
}: {
  resume: () => void;
  open: (which: "file" | "example" | "guidebook" | "reply") => void;
}) {
  const { state } = useStudio();
  const domain = state.workspace.record?.domain;
  const trip = domain?.trip;
  return (
    <div className="landing">
      <header className="row between">
        <Brand />
        <span className="subtle row">
          <Icon name="lock" size={15} />
          仅存于本机
        </span>
      </header>
      <main>
        {domain && trip && (
          <button className="resume row between" onClick={resume}>
            <span className="resume-meta">
              <strong>继续编辑 {trip.title}</strong>
              <small>
                {domain.dayOrder.length} 天 · {Object.keys(domain.itemsById).length} 项安排 ·{" "}
                {trip.start_date} 起
              </small>
            </span>
            <span className="resume-cta row">
              继续规划 <Icon name="arrow" size={16} />
            </span>
          </button>
        )}
        <section className="cover">
          <Landscape />
          <div className="cover-copy">
            <span className="eyebrow">
              <Icon name="pin" size={16} /> 我的旅行手账
            </span>
            <h1>把攻略变成路线</h1>
            <p>
              把收藏的攻略交给常用的 AI，或从零商量方案，
              <br />
              把回复贴回来，在地图上调整每一天。
            </p>
            <div className="cover-actions">
              <button className="primary" onClick={() => open("guidebook")}>
                整理我的攻略 <Icon name="arrow" />
              </button>
              <button className="demo-entry" onClick={() => open("reply")}>
                <Icon name="pin" size={17} />
                粘贴 AI 回复
              </button>
              <a className="demo-entry" href={studioLink("demo")}>
                <Icon name="play" size={17} />
                体验互动 Demo
              </a>
            </div>
          </div>
        </section>
        <h2>其他开始方式</h2>
        <div className="start-grid">
          <button className="entry" aria-label="打开示例行程" onClick={() => open("example")}>
            <span className="tile blue">
              <Icon name="train" size={25} />
            </span>
            <span>
              <b>打开示例行程</b>
              <small>导入清远三日游，试试预算和预约</small>
            </span>
            <Icon name="right" />
          </button>
          <button className="entry" onClick={() => open("file")}>
            <span className="tile">
              <Icon name="folder" size={25} />
            </span>
            <span>
              <b>导入已有行程</b>
              <small>打开文件、粘贴 JSON，或用 AI 生成完整文件</small>
            </span>
            <Icon name="right" />
          </button>
        </div>
      </main>
      <footer className="row between">
        <span>
          <span>SlothTrip Studio</span> ·{" "}
          <a
            href={new URL("./maps/credits.txt", import.meta.url).href}
            target="_blank"
            rel="noreferrer"
          >
            地图与数据来源
          </a>
        </span>
        <span>TripSpec {TRIPSPEC_SCHEMA_VERSION} · JSON / YAML</span>
      </footer>
    </div>
  );
}

function CopyButton({
  phase,
  language,
  content
}: {
  phase: "discuss" | "generate" | "repair";
  language: PromptLanguage;
  content: string;
}) {
  const { dispatch } = useStudio();
  const [status, setStatus] = useState("");
  return (
    <>
      <button
        className="primary"
        onClick={async () => {
          const result = await dispatch({ type: "copy-official-prompt", phase, language });
          setStatus(result.status === "accepted" ? "ok" : "error");
        }}
      >
        <Icon name={status === "ok" ? "check" : "copy"} />
        {status === "ok"
          ? "已复制"
          : phase === "repair"
            ? "复制修复提示词"
            : phase === "generate"
              ? "复制生成指令"
              : "复制商讨提示词"}
      </button>
      {status === "error" && (
        <div role="alert">
          浏览器未允许复制，请手动复制下方内容。
          <textarea readOnly value={content} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
    </>
  );
}
function JsonPromptGuide() {
  const [language, setLanguage] = useState<PromptLanguage>("zh-CN");
  const [second, step] = useState(false);
  const phase = second ? "generate" : "discuss";
  const prompt = planningPrompt(phase, language);
  return (
    <div className="json-guide-body">
      <div className="row between">
        <span className="eyebrow">{second ? "02" : "01"} / 02</span>
        <select
          aria-label="提示词语言"
          value={language}
          onChange={(e) => setLanguage(e.target.value as PromptLanguage)}
        >
          <option value="zh-CN">中文</option>
          <option value="en">English</option>
        </select>
      </div>
      <b>{second ? "生成可编辑的 TripSpec JSON" : "先商量一份旅行方案"}</b>
      <p>
        {second
          ? "回到同一个 AI 对话，粘贴生成指令。拿到完整的 JSON 后，粘贴到上方输入框预览。"
          : "若只需排每日路线，推荐回首页点「整理我的攻略」。需要一次性生成含预算、交通和预约明细的完整文件时，先复制提示词与 AI 商定方案。"}
      </p>
      <blockquote>
        {prompt.content.split("\n\n{")[0]?.split("\n\n- Output")[0]?.slice(0, 340)}
        {second ? "（复制时包含完整格式说明）" : ""}
      </blockquote>
      <p className="subtle">这里只复制文字，不读取对话，也不会替你发送资料。</p>
      <div className="actions">
        <CopyButton key={prompt.id} phase={phase} language={language} content={prompt.content} />
        {second ? (
          <button className="secondary" onClick={() => step(false)}>
            返回商讨
          </button>
        ) : (
          <button className="secondary" onClick={() => step(true)}>
            方案已定，下一步 <Icon name="arrow" />
          </button>
        )}
      </div>
    </div>
  );
}

export function ImportPanel({
  close,
  done,
  tripReply = false,
  header,
  outline = false,
  compareExisting = false,
  showMap = false,
  catalogError = false,
  onOnlineLookup,
  onlineBusy = false,
  onlineNote = ""
}: {
  close: () => void;
  done: () => void;
  tripReply?: boolean;
  header?: (busy: boolean) => ReactNode;
  outline?: boolean;
  compareExisting?: boolean;
  showMap?: boolean;
  catalogError?: boolean;
  onOnlineLookup?: () => void;
  onlineBusy?: boolean;
  onlineNote?: string;
}) {
  const { state, dispatch } = useStudio();
  const [text, setText] = useState("");
  const [error, fail] = useState("");
  const [reading, setReading] = useState(false);
  const [approved, setApproved] = useState<string>();
  const p = state.import.preview;
  const review = p?.review;
  const risks = review?.changes.filter((c) => c.risk).length ?? 0;
  const reviewed = approved === p?.id;
  const busy = reading || onlineBusy || ["reading", "committing"].includes(state.import.phase);
  const open = p?.issues.filter((i) => i.status === "open") ?? [];
  const blocked = p?.status === "blocked" || !!review?.block || (tripReply && !!p && !review);
  const copy = p?.repairPrompt;
  const draft = (outline || review) && !blocked ? p?.normalizedCandidate : undefined;
  const currentDomain = state.workspace.record?.domain;
  const diff =
    compareExisting && draft && currentDomain && !blocked
      ? diffItinerary(currentDomain, draft)
      : undefined;
  const movedStops = diff?.removed.filter((r) => r.movedToCandidates) ?? [];
  const droppedStops = diff?.removed.filter((r) => !r.movedToCandidates) ?? [];
  const flaggedStops = diff?.removed.filter((r) => r.tags.length > 0) ?? [];
  async function send(intent: StudioIntent) {
    fail("");
    const outcome = await dispatch(intent);
    if (outcome.status === "rejected" && outcome.code === "review")
      fail("请核对重要变动。若本机行程已变化，请重新复制行程再调整。");
    else if (outcome.status !== "accepted")
      fail("操作未完成，当前行程已保留。请检查浏览器存储空间，再试一次。");
    else if (intent.type === "confirm-import") done();
  }
  return (
    <Panel
      title={
        tripReply || review
          ? p
            ? "核对新版行程"
            : "粘贴完整 TripSpec"
          : p
            ? "导入预览"
            : "导入已有行程"
      }
      onClose={close}
      locked={busy}
    >
      {!p ? (
        <>
          {header?.(busy)}
          {tripReply && (
            <p className="subtle">
              请贴回完整 JSON 或选择 AI 返回的文件。核对前，本机行程保持原样。
            </p>
          )}
          <label className="upload">
            <Icon name="folder" size={25} />
            <b>选择行程文件</b>
            <span>TripSpec JSON 或 YAML，最大 10 MB</span>
            <input
              type="file"
              aria-label="选择行程文件"
              accept=".json,.yaml,.yml"
              disabled={busy}
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0];
                e.currentTarget.value = "";
                if (!file) return;
                if (file.size > IMPORT_LIMITS.fileBytes) {
                  fail("文件超过 10 MB");
                  return;
                }
                setReading(true);
                try {
                  const bytes = new Uint8Array(await file.arrayBuffer());
                  await send({
                    type: "import-content",
                    tripReply,
                    source: {
                      kind: "file",
                      request: { fileName: file.name, mediaType: file.type, bytes }
                    }
                  });
                } catch {
                  fail("无法读取文件，请重试。");
                } finally {
                  setReading(false);
                }
              }}
            />
          </label>
          <label>
            {tripReply ? "AI 返回的完整 TripSpec" : "或粘贴完整内容"}
            <textarea
              rows={6}
              placeholder="粘贴 JSON 或 YAML，可包含一层代码围栏"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <div className="actions">
            <button
              className="primary"
              disabled={busy || !text.trim()}
              onClick={() =>
                send({
                  type: "import-content",
                  tripReply,
                  source: {
                    kind: "paste",
                    text,
                    fileName: text.trimStart().startsWith("{")
                      ? "pasted-trip.json"
                      : "pasted-trip.yaml"
                  }
                })
              }
            >
              {busy ? "读取中…" : tripReply ? "对比行程" : "预览行程"}
            </button>
            <span className="subtle">确认后才会替换当前行程</span>
          </div>
          {!tripReply && (
            <details className="json-guide">
              <summary>用 AI 生成完整 TripSpec JSON（含预算与交通明细）</summary>
              <JsonPromptGuide />
            </details>
          )}
        </>
      ) : (
        <>
          <div className={blocked ? "callout warn" : "callout"}>
            <b>{blocked ? "暂时无法导入" : p.normalizedCandidate?.trip.title}</b>
            <p>
              {blocked
                ? (review?.block ?? "请按照下方提示检查原文，再重新预览。")
                : `${p.summary.dayCount} 天 · ${p.summary.itemCount} 项安排 · ${p.summary.placeCount} 个地点`}
            </p>
            <small>
              {draft ? (
                draft.trip.start_date +
                " 起 · " +
                draft.trip.default_currency +
                (review ? " · TripSpec 1.1.0" : " · 可在日程里补充时间")
              ) : (
                <>
                  {p.source.fileName} /
                  {blocked ? "需修正" : p.status === "conformant" ? "检查通过" : "请核对以下内容"}
                </>
              )}
            </small>
          </div>
          {review && !blocked && currentDomain && draft && (
            <section className="reply-review" aria-label="完整行程对比">
              <b>
                {review.changes.length
                  ? "共 " + review.changes.length + " 项变动"
                  : "行程内容没有变化"}
              </b>
              {review.changes.length > 0 && (
                <ul>
                  {review.changes.map((c, i) => (
                    <li key={i}>
                      {c.risk && <strong>需核对 </strong>}
                      {c.label}
                    </li>
                  ))}
                </ul>
              )}
              <details>
                <summary>查看前后完整数据</summary>
                <label>
                  当前行程
                  <textarea
                    rows={5}
                    readOnly
                    value={JSON.stringify(mapWorkspaceToTripSpec(currentDomain).document, null, 2)}
                  />
                </label>
                <label>
                  新版行程
                  <textarea
                    rows={5}
                    readOnly
                    value={JSON.stringify(mapWorkspaceToTripSpec(draft).document, null, 2)}
                  />
                </label>
              </details>
            </section>
          )}
          {diff && (
            <div className="diff-summary">
              <b>本次调整对比</b>
              <ul>
                {diff.fromDays !== diff.toDays && (
                  <li>
                    行程天数：{diff.fromDays} 天 → {diff.toDays} 天
                  </li>
                )}
                {diff.added.length > 0 && (
                  <li>
                    新增 {diff.added.length} 站：{diff.added.slice(0, 6).join("、")}
                    {diff.added.length > 6 ? "等" : ""}
                  </li>
                )}
                {movedStops.length > 0 && (
                  <li>
                    退回备选 {movedStops.length} 站：
                    {movedStops
                      .slice(0, 5)
                      .map((r) => r.title)
                      .join("、")}
                    {movedStops.length > 5 ? "等" : ""}
                  </li>
                )}
                {droppedStops.length > 0 && (
                  <li>
                    移除 {droppedStops.length} 站：
                    {droppedStops
                      .slice(0, 5)
                      .map((r) => r.title)
                      .join("、")}
                    {droppedStops.length > 5 ? "等" : ""}
                  </li>
                )}
                {!diff.added.length && !diff.removed.length && (
                  <li>
                    {diff.reorderedOrMoved
                      ? "站点未增减，已按新版调整分天或游览顺序"
                      : "正式日程的站点与顺序未变"}
                  </li>
                )}
                {diff.keptScheduledCount > 0 && (
                  <li>已沿用 {diff.keptScheduledCount} 站的已有时间、预约或费用设置</li>
                )}
              </ul>
            </div>
          )}
          {flaggedStops.length > 0 && (
            <div className="callout warn" role="status">
              注意：原行程中的
              {flaggedStops
                .map(
                  (r) =>
                    `「${r.title}（${r.tags.join(" / ")}）」` +
                    (r.movedToCandidates ? "已退回备选" : "不在新版日程中")
                )
                .join("、")}
              ，请核对无误后再确认替换。
            </div>
          )}
          {catalogError && (
            <p role="alert">地名库未能载入。已保留站点和已有坐标，可返回重试或稍后补位置。</p>
          )}
          {draft && (
            <PreviewMap
              draft={draft}
              enabled={showMap}
              onOnlineLookup={onOnlineLookup}
              onlineBusy={onlineBusy}
              onlineNote={onlineNote}
            />
          )}
          {draft && (
            <ul className="preview-days">
              {Object.values(draft.placesById).some((p) => p.geo) && (
                <li>
                  <small>
                    含坐标 {Object.values(draft.placesById).filter((p) => p.geo).length} 处
                    {" · 请核对同名地点。自动匹配的位置可在导入后改动。"}
                  </small>
                </li>
              )}
              {selectOrderedDays(draft).map((day, i) => (
                <li key={day.id}>
                  <b>
                    第 {i + 1} 天 {day.title}
                  </b>
                  <p>
                    {selectOrderedItemsForDay(draft, day.id)
                      .map((item) => (item.priority === "must" ? "★ " : "") + item.title)
                      .join(" → ") || "留白"}
                  </p>
                </li>
              ))}
              {Object.keys(draft.candidatesById).length > 0 && (
                <li>
                  <b>备选</b>
                  <p>
                    {Object.values(draft.candidatesById)
                      .map((item) => item.title)
                      .join("、")}
                  </p>
                </li>
              )}
            </ul>
          )}
          {p.repairs.length > 0 && (
            <details open>
              <summary>{p.repairs.length} 项修复建议</summary>
              <ul>
                {p.repairs.map((r) => (
                  <li key={r.id}>
                    {repairTitle(r.code)} {r.documentPath}{" "}
                    {typeof r.before === "string" && <code>{r.before.slice(0, 100)}</code>}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {!!open.length && (
            <details open={blocked || (!outline && open.length < 6)}>
              <summary>
                {outline && !blocked && !p.summary.errorCount ? (
                  <>有 {p.summary.warningCount} 条提醒，不影响排路线</>
                ) : (
                  <>
                    {p.summary.fatalCount + p.summary.errorCount} 项需修正或确认，
                    {p.summary.warningCount} 条提醒
                  </>
                )}
              </summary>
              <ul>
                {open.map((i) => (
                  <li key={i.id}>{issueTitle(i, p.normalizedCandidate)}</li>
                ))}
              </ul>
            </details>
          )}
          {state.workspace.record && !blocked && (
            <p className="subtle">导入后会替换当前行程，可在「历史版本」中找回替换前的内容。</p>
          )}
          {!!risks && !blocked && (
            <label className="match-choice reply-approve">
              <input
                type="checkbox"
                checked={reviewed}
                onChange={(e) => setApproved(e.target.checked ? p.id : undefined)}
              />
              我已核对 {risks} 项重要变动，同意替换
            </label>
          )}
          <div className="actions">
            {!blocked && (
              <button
                disabled={busy || (!!risks && !reviewed)}
                className="primary"
                onClick={() =>
                  send({
                    type: "confirm-import",
                    decision: {
                      previewId: p.id,
                      reviewed,
                      acceptedRepairIds: p.repairs.map((r) => r.id),
                      confirmedIssueIds: open.map((i) => i.id)
                    }
                  })
                }
              >
                {busy
                  ? "导入中…"
                  : review
                    ? p.repairs.length
                      ? "接受修复并应用新版"
                      : "确认应用新版"
                    : p.repairs.length
                      ? "接受修复并导入"
                      : open.length
                        ? "已了解，确认导入"
                        : "确认导入"}
              </button>
            )}
            <button
              className="secondary"
              disabled={busy}
              onClick={() => send({ type: "cancel-import" })}
            >
              {outline || tripReply ? "返回修改" : "重新选择"}
            </button>
            {copy && (!outline || blocked) && (
              <CopyButton phase="repair" language="zh-CN" content={copy.content} />
            )}
          </div>
        </>
      )}
      {(error || state.import.phase === "failed") && (
        <p role="alert">{error || "预览未保存，请重试。"}</p>
      )}
    </Panel>
  );
}
