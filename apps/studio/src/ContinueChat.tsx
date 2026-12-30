import { useState } from "react";
import { guidebookPrompt } from "@slothtrip/prompts";
import { useStudio } from "./app/useStudio.js";
import { itineraryForChat } from "./app/handoff.js";
import { OutlinePaste } from "./Guidebook.js";
import { Panel } from "./ui/Panel.js";
import { Icon } from "./ui/Icon.js";
import { studioLink } from "./app/links.js";

const commonChips = [
  "按顺路重新分天，减少折返",
  "每天节奏放慢一点",
  "补充几个顺路的雨天室内备选",
  "在顺路位置加午晚餐建议"
];

export function ContinueChat({
  close,
  demo,
  currentDayIndex = 0
}: {
  close: () => void;
  demo: boolean;
  currentDayIndex?: number;
}) {
  const { state, dispatch } = useStudio();
  const [step, setStep] = useState<"copy" | "paste">("copy");
  const [outline, setOutline] = useState("");
  const [dateOverride, setDateOverride] = useState<string>();
  const [notes, withNotes] = useState(false);
  const [coords, withCoords] = useState(false);
  const [verify, ask] = useState(false);
  const [instruction, write] = useState("");
  const [copied, setCopied] = useState("");
  const domain = state.workspace.record!.domain;
  const { material, missing } = itineraryForChat(domain, notes, coords);
  const dayChip =
    domain.dayOrder.length > 1 ? `重点调整第 ${currentDayIndex + 1} 天，其他天尽量不动` : undefined;
  const chips = dayChip ? [dayChip, ...commonChips] : commonChips;

  function toggleChip(phrase: string) {
    const parts = instruction
      .split(/[；;。]+/u)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.includes(phrase)) {
      write(parts.filter((p) => p !== phrase).join("；"));
    } else {
      write([...parts, phrase].join("；"));
    }
  }

  function handleClose() {
    void dispatch({ type: "cancel-import" });
    close();
  }

  const checkPlaces =
    verify && missing.length
      ? "请结合原攻略核对下列地点的城市和正式名称。能核实的可补 WGS84 坐标，不能核实就保留原名并留空坐标。不要用附近地标或城市中心代替。待定位地点：" +
        missing.join("、") +
        "。"
      : "";
  const preferences =
    "这份路线是我最新修改的版本。以这里的分天、站点顺序、必去和备选为准，没要求修改的尽量保留。请返回完整的新路线。" +
    checkPlaces +
    instruction;
  const content = guidebookPrompt(material, preferences);
  const isCopied = copied === content;

  const tabs = !demo
    ? (busy: boolean) => (
        <div className="flow-tabs" role="group" aria-label="继续调整步骤">
          <button disabled={busy} aria-pressed={step === "copy"} onClick={() => setStep("copy")}>
            1 · 复制修改要求
          </button>
          <button disabled={busy} aria-pressed={step === "paste"} onClick={() => setStep("paste")}>
            2 · 粘贴 AI 回复
          </button>
        </div>
      )
    : undefined;

  if (!demo && (step === "paste" || state.import.preview)) {
    return (
      <OutlinePaste
        outline={outline}
        setOutline={setOutline}
        dateOverride={dateOverride}
        setDateOverride={setDateOverride}
        inheritExisting
        backLabel="返回修改要求"
        onBack={() => setStep("copy")}
        close={handleClose}
        done={close}
        header={tabs}
        banner={
          isCopied ? (
            <div className="callout" role="status">
              已复制行程和修改要求。粘贴到原来的 AI 对话，拿到整段回复后直接粘贴到下方。
            </div>
          ) : null
        }
      />
    );
  }

  return (
    <Panel title="交给 AI 继续调整" onClose={handleClose}>
      {tabs?.(false)}
      <p className="subtle">
        把这份路线复制到你原来的 AI 对话中。只包含下面预览里的内容，不会自动发送。
      </p>
      <div className="field-group">
        <label htmlFor="continue-instruction">想再改什么？</label>
        <input
          id="continue-instruction"
          value={instruction}
          onChange={(e) => write(e.target.value)}
          placeholder="例如，第二天少走一点，保留我标为必去的地方"
        />
        <div className="quick-chips" role="group" aria-label="常用调整建议">
          {chips.map((chip) => {
            const active = instruction
              .split(/[；;。]+/u)
              .map((s) => s.trim())
              .includes(chip);
            return (
              <button
                key={chip}
                type="button"
                className="chip"
                aria-pressed={active}
                onClick={() => toggleChip(chip)}
              >
                {active ? "✓ " : "+ "}
                {chip}
              </button>
            );
          })}
        </div>
      </div>
      <div className="actions">
        <label className="match-choice">
          <input type="checkbox" checked={notes} onChange={(e) => withNotes(e.target.checked)} />
          附上站点备注
        </label>
        <label className="match-choice">
          <input type="checkbox" checked={coords} onChange={(e) => withCoords(e.target.checked)} />
          附上坐标
        </label>
      </div>
      {missing.length > 0 && (
        <label className="match-choice">
          <input type="checkbox" checked={verify} onChange={(e) => ask(e.target.checked)} />请 AI
          核对 {missing.length} 处待定位地点
        </label>
      )}
      <label>
        复制内容预览
        <textarea rows={6} value={content} readOnly onFocus={(e) => e.target.select()} />
      </label>
      <small>
        粘贴新版路线时，默认保留同名站点的已有坐标、时间、预约与全程预算；替换前也会自动存入「历史版本」。
      </small>
      {isCopied && (
        <div className="callout" role="status">
          已复制。发给外部 AI，等它回复后点「粘贴新版路线」贴回这里。
        </div>
      )}
      {copied === "no" && <p role="alert">浏览器未允许复制。请选中上方预览，手动复制。</p>}
      <div className="actions">
        <button
          className={isCopied && !demo ? "secondary" : "primary"}
          onClick={async () =>
            setCopied(
              (await dispatch({ type: "copy-guidebook", material, preferences })).status ===
                "accepted"
                ? content
                : "no"
            )
          }
        >
          <Icon name={isCopied ? "check" : "copy"} />
          复制行程和要求
        </button>
        {demo ? (
          <a className="secondary" href={studioLink("reply")}>
            在个人版粘贴回复
          </a>
        ) : (
          <button className={isCopied ? "primary" : "secondary"} onClick={() => setStep("paste")}>
            粘贴新版路线
            <Icon name="arrow" size={16} />
          </button>
        )}
      </div>
    </Panel>
  );
}
