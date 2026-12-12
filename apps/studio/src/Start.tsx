import { useState } from "react";
import { planningPrompt, type PromptLanguage } from "@slothtrip/prompts";
import { TRIPSPEC_SCHEMA_VERSION } from "@slothtrip/schema";
import { IMPORT_LIMITS } from "@slothtrip/importer";
import { useStudio } from "./app/useStudio.js";
import { issueTitle, repairTitle } from "./app/issues.js";
import { Brand, Icon } from "./ui/Icon.js";
import { Landscape } from "./ui/Landscape.js";
import { Panel } from "./ui/Panel.js";
import type { StudioIntent } from "./app/contracts.js";

export function Landing({
  resume,
  open
}: {
  resume: () => void;
  open: (which: "ai" | "file" | "example") => void;
}) {
  const { state } = useStudio();
  const trip = state.workspace.record?.domain.trip;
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
        {trip && (
          <button className="resume row between" onClick={resume}>
            <strong>继续编辑 {trip.title}</strong>
            <Icon name="arrow" />
          </button>
        )}
        <section className="cover">
          <Landscape />
          <div className="cover-copy">
            <span className="eyebrow">
              <Icon name="pin" size={16} /> 广东 · 清远 / 示例行程
            </span>
            <h1>清远山水三日游</h1>
            <p>
              在古龙峡漂流，沿飞来湖散步，
              <br />
              再去夜市吃一顿地道的清远菜。
            </p>
            <button className="primary" onClick={() => open("example")}>
              打开示例行程 <Icon name="arrow" />
            </button>
          </div>
        </section>
        <h2>规划自己的旅行</h2>
        <div className="start-grid">
          <button className="entry" onClick={() => open("ai")}>
            <span className="tile gold">
              <Icon name="ai" size={26} />
            </span>
            <span>
              <b>和 AI 一起规划</b>
              <small>复制提示词，在常用的 AI 里商量行程</small>
            </span>
            <Icon name="right" />
          </button>
          <button className="entry" onClick={() => open("file")}>
            <span className="tile">
              <Icon name="folder" size={25} />
            </span>
            <span>
              <b>导入已有行程</b>
              <small>打开文件，或粘贴 AI 生成的行程</small>
            </span>
            <Icon name="right" />
          </button>
        </div>
      </main>
      <footer className="row between">
        <span>SlothTrip Studio</span>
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
export function Guide({ close, enter }: { close: () => void; enter: () => void }) {
  const [language, setLanguage] = useState<PromptLanguage>("zh-CN");
  const [second, step] = useState(false);
  const phase = second ? "generate" : "discuss";
  const prompt = planningPrompt(phase, language);
  return (
    <Panel title="和 AI 一起规划" onClose={close}>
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
      <h3>{second ? "生成可编辑的行程" : "先商量一份旅行方案"}</h3>
      <p>
        {second
          ? "回到同一个 AI 对话，粘贴生成指令。拿到完整的 JSON 后，回到这里导入。"
          : "把提示词粘贴到常用的 AI，告诉它日期、同行人数和偏好。对日程满意后，再进入下一步。"}
      </p>
      <blockquote>
        {prompt.content.split("\n\n{")[0]?.split("\n\n- Output")[0]?.slice(0, 340)}
        {second ? "（复制时包含完整格式说明）" : ""}
      </blockquote>
      <p className="subtle">这里只复制文字，不读取对话，也不会替你发送资料。</p>
      <div className="actions">
        <CopyButton key={prompt.id} phase={phase} language={language} content={prompt.content} />
        {second ? (
          <button className="secondary" onClick={enter}>
            导入生成结果 <Icon name="arrow" />
          </button>
        ) : (
          <button className="secondary" onClick={() => step(true)}>
            方案已定，下一步 <Icon name="arrow" />
          </button>
        )}
      </div>
      {second ? (
        <button className="link" onClick={() => step(false)}>
          返回商讨
        </button>
      ) : (
        <button className="link" onClick={enter}>
          我已有行程，直接导入
        </button>
      )}
    </Panel>
  );
}

export function ImportPanel({ close, done }: { close: () => void; done: () => void }) {
  const { state, dispatch } = useStudio();
  const [text, setText] = useState("");
  const [error, fail] = useState("");
  const [reading, setReading] = useState(false);
  const p = state.import.preview;
  const busy = reading || ["reading", "committing"].includes(state.import.phase);
  const open = p?.issues.filter((i) => i.status === "open") ?? [];
  const blocked = p?.status === "blocked";
  const copy = p?.repairPrompt;
  async function send(intent: StudioIntent) {
    fail("");
    const outcome = await dispatch(intent);
    if (outcome.status !== "accepted")
      fail("操作未完成，当前行程已保留。请检查浏览器存储空间，再试一次。");
    else if (intent.type === "confirm-import") done();
  }
  return (
    <Panel title={p ? "导入预览" : "导入已有行程"} onClose={close} locked={busy}>
      {!p ? (
        <>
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
            或粘贴完整内容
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
              {busy ? "读取中…" : "预览行程"}
            </button>
            <span className="subtle">确认后才会替换当前行程</span>
          </div>
        </>
      ) : (
        <>
          <div className={blocked ? "callout warn" : "callout"}>
            <b>{blocked ? "暂时无法导入" : p.normalizedCandidate?.trip.title}</b>
            <p>
              {blocked
                ? "请按照下方提示检查原文，再重新预览。"
                : `${p.summary.dayCount} 天 · ${p.summary.itemCount} 项安排 · ${p.summary.placeCount} 个地点`}
            </p>
            <small>
              {p.source.fileName} /
              {blocked ? "需修正" : p.status === "conformant" ? "检查通过" : "请核对以下内容"}
            </small>
          </div>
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
            <details open={blocked || open.length < 6}>
              <summary>
                {p.summary.fatalCount + p.summary.errorCount} 项需修正或确认，
                {p.summary.warningCount} 条提醒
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
          <div className="actions">
            {!blocked && (
              <button
                disabled={busy}
                className="primary"
                onClick={() =>
                  send({
                    type: "confirm-import",
                    decision: {
                      previewId: p.id,
                      acceptedRepairIds: p.repairs.map((r) => r.id),
                      confirmedIssueIds: open.map((i) => i.id)
                    }
                  })
                }
              >
                {busy
                  ? "导入中…"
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
              重新选择
            </button>
            {copy && <CopyButton phase="repair" language="zh-CN" content={copy.content} />}
          </div>
        </>
      )}
      {(error || state.import.phase === "failed") && (
        <p role="alert">{error || "预览未保存，请重试。"}</p>
      )}
    </Panel>
  );
}
