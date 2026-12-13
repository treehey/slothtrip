import { useState } from "react";
import { guidebookPrompt } from "@slothtrip/prompts";
import { useStudio } from "./app/useStudio.js";
import { itineraryForChat } from "./app/handoff.js";
import { Panel } from "./ui/Panel.js";
import { Icon } from "./ui/Icon.js";
import { studioLink } from "./app/links.js";

export function ContinueChat({
  close,
  paste,
  demo
}: {
  close: () => void;
  paste: () => void;
  demo: boolean;
}) {
  const { state, dispatch } = useStudio();
  const [notes, withNotes] = useState(false);
  const [coords, withCoords] = useState(false);
  const [instruction, write] = useState("");
  const [copied, setCopied] = useState("");
  const domain = state.workspace.record!.domain;
  const material = itineraryForChat(domain, notes, coords);
  const preferences =
    "这份路线是我最新修改的版本。以这里的分天、站点顺序、必去和备选为准，没要求修改的尽量保留。请返回完整的新路线。" +
    instruction;
  const content = guidebookPrompt(material, preferences);
  return (
    <Panel title="交给 AI 继续调整" onClose={close}>
      <p className="subtle">
        把这份路线复制到你原来的 AI 对话中。只包含下面预览里的内容，不会自动发送。
      </p>
      <label>
        想再改什么？
        <input
          value={instruction}
          onChange={(e) => write(e.target.value)}
          placeholder="例如，第二天少走一点，保留我标为必去的地方"
        />
      </label>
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
      <label>
        复制内容预览
        <textarea rows={7} value={content} readOnly onFocus={(e) => e.target.select()} />
      </label>
      <small>
        新版路线会先预览，确认后替换。预算、预约和保护状态不会自动合并，需要完整备份时请先导出
        JSON。
      </small>
      {copied === content && (
        <div className="callout" role="status">
          已复制。发给外部 AI，等它回复后再贴回来。
        </div>
      )}
      {copied === "no" && <p role="alert">浏览器未允许复制。请选中上方预览，手动复制。</p>}
      <div className="actions">
        <button
          className="primary"
          onClick={async () =>
            setCopied(
              (await dispatch({ type: "copy-guidebook", material, preferences })).status ===
                "accepted"
                ? content
                : "no"
            )
          }
        >
          <Icon name="copy" />
          复制行程和要求
        </button>
        {demo ? (
          <a className="secondary" href={studioLink("reply")}>
            在个人版粘贴回复
          </a>
        ) : (
          <button
            className="secondary"
            onClick={() => {
              close();
              paste();
            }}
          >
            粘贴新版路线
          </button>
        )}
      </div>
    </Panel>
  );
}
