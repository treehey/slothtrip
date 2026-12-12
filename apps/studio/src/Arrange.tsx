import { useEffect, useState, type ReactNode } from "react";
import {
  DragDropProvider,
  PointerSensor,
  KeyboardSensor,
  useDraggable,
  useDroppable
} from "@dnd-kit/react";
import { useStudio } from "./app/useStudio.js";
import { Icon } from "./ui/Icon.js";
import type { PlanData, Stop } from "./app/plan.js";
import type { HistoryEntry } from "@slothtrip/core";

const sensors = [PointerSensor, KeyboardSensor.configure({ offset: { x: 30, y: 100 } })];
export function Arrange({ plan, children }: { plan: PlanData; children: ReactNode }) {
  const { dispatch } = useStudio();
  return (
    <DragDropProvider
      sensors={sensors}
      onDragEnd={({ operation, canceled }) => {
        const { source, target } = operation;
        if (!source || !target || canceled) return;
        const itemId = String(source.id).replace(/^node\//u, "");
        const next = String(target.id);
        if (next.startsWith("day/")) {
          const targetDayId = next.slice(4);
          const index = plan.days.findIndex((d) => d.id === targetDayId);
          if (index >= 0 && targetDayId !== plan.day?.id)
            void dispatch({
              type: "move-item",
              itemId,
              targetDayId,
              targetIndex: plan.dayCounts[index] ?? 0
            });
        } else {
          const index = plan.items.findIndex(
            (s) => "stop/" + s.item.id === next || "route/" + s.item.id === next
          );
          if (index >= 0 && plan.items[index]?.item.id !== itemId)
            void dispatch({ type: "reorder-item", itemId, targetIndex: index });
        }
      }}
    >
      {children}
    </DragDropProvider>
  );
}
export function DayTarget({
  id,
  active,
  children
}: {
  id: string;
  active: boolean;
  children: ReactNode;
}) {
  const { ref, isDropTarget } = useDroppable({ id: "day/" + id, disabled: active });
  const { dispatch } = useStudio();
  return (
    <button
      ref={ref}
      className={isDropTarget ? "over" : undefined}
      aria-current={active ? "date" : undefined}
      onClick={() => dispatch({ type: "select-day", dayId: id })}
    >
      {children}
    </button>
  );
}
export function DragCard({
  stop,
  selected,
  children
}: {
  stop: Stop;
  selected: boolean;
  children: ReactNode;
}) {
  const { ref, handleRef, isDragging } = useDraggable({ id: stop.item.id });
  const { isDropTarget, ref: dropRef } = useDroppable({ id: "stop/" + stop.item.id });
  return (
    <div className={isDropTarget ? "over" : ""} ref={dropRef}>
      <div ref={ref} className={`stop ${selected ? "chosen" : ""} ${isDragging ? "dragging" : ""}`}>
        {children}
        <button
          className="grip plain"
          ref={handleRef}
          title="拖到其他项目或日期，可在详情中调整顺序"
          aria-label={"拖动 " + stop.item.title}
        >
          <Icon name="drag" />
        </button>
      </div>
    </div>
  );
}
export function MoveControls({ stop, plan }: { stop: Stop; plan: PlanData }) {
  const { dispatch } = useStudio();
  const [confirm, ask] = useState<"return" | "swap" | null>(null);
  const [replacement, choose] = useState("");
  const [failed, fail] = useState(false);
  const index = plan.items.indexOf(stop);
  const itemId = stop.item.id;
  return (
    <>
      <div className="move-controls">
        <select
          aria-label="移至其他日期"
          value={stop.item.dayId}
          onChange={(e) => {
            const targetDayId = e.target.value;
            const i = plan.days.findIndex((d) => d.id === targetDayId);
            void dispatch({
              type: "move-item",
              itemId,
              targetDayId,
              targetIndex: plan.dayCounts[i] ?? 0
            });
          }}
        >
          {plan.days.map((d, i) => (
            <option key={d.id} value={d.id}>
              第 {i + 1} 天 · {d.date.slice(5)}
            </option>
          ))}
        </select>
        <button
          className="secondary"
          aria-label="上移"
          title="上移"
          disabled={index === 0}
          onClick={() => dispatch({ type: "reorder-item", itemId, targetIndex: index - 1 })}
        >
          <Icon name="up" />
        </button>
        <button
          className="secondary"
          aria-label="下移"
          title="下移"
          disabled={index === plan.items.length - 1}
          onClick={() => dispatch({ type: "reorder-item", itemId, targetIndex: index + 1 })}
        >
          <Icon name="down" />
        </button>
      </div>
      {confirm ? (
        <div className="callout warn">
          {confirm === "swap" && (
            <label>
              换成哪个地方
              <select value={replacement} onChange={(e) => choose(e.target.value)}>
                <option disabled value="">
                  选择一个备选地点
                </option>
                {plan.candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          当前站将退回备选。时间、预约和部分费用会移除，刷新前可撤销。
          <div className="row">
            <button
              className="link"
              disabled={confirm === "swap" && !replacement}
              onClick={async () => {
                const result = await dispatch(
                  confirm === "swap"
                    ? {
                        type: "schedule-candidate",
                        candidateId: replacement,
                        targetDayId: stop.item.dayId,
                        targetIndex: index,
                        replaceItemId: itemId
                      }
                    : { type: "return-item-to-candidates", itemId }
                );
                if (result.status !== "accepted") fail(true);
              }}
            >
              {confirm === "swap" ? "确认替换" : "确认退回"}
            </button>
            <button
              className="plain"
              onClick={() => {
                ask(null);
                fail(false);
              }}
            >
              取消
            </button>
          </div>
          {failed && <p role="alert">操作未完成，当前安排已保留。</p>}
        </div>
      ) : (
        <div className="actions">
          {plan.candidates.length > 0 && (
            <button className="link" onClick={() => ask("swap")}>
              用备选替换
            </button>
          )}
          <button className="link" onClick={() => ask("return")}>
            退回备选行程
          </button>
        </div>
      )}
    </>
  );
}
const actions: Record<string, string> = {
  "append-day": "添加一天",
  "add-place": "添加地点",
  "reorder-item": "调整顺序",
  "move-item": "跨日移动",
  "update-item-field": "编辑项目",
  "confirm-place-match": "确认地点",
  "update-item-sources": "修改来源",
  "update-item-time": "修改时间",
  "update-item-booking": "修改预约",
  "update-expense": "修改费用",
  "update-trip-budget-target": "调整预算",
  "return-item-to-candidates": "退回备选",
  "schedule-candidate": "加入日程"
};
function describe(entry?: HistoryEntry) {
  return entry ? (actions[entry.commandId.split(":")[0]!] ?? "编辑") : "";
}
export function HistoryButtons() {
  const { state, dispatch } = useStudio();
  const undo = state.history.undo.at(-1);
  const redo = state.history.redo.at(-1);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented) return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest("input,textarea,select,[contenteditable=true],[role=dialog]")
      )
        return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      void dispatch({ type: key === "y" || event.shiftKey ? "redo" : "undo" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dispatch]);
  return (
    <div className="row history-controls">
      <button
        className="plain"
        aria-label="撤销"
        disabled={!undo}
        title={"撤销" + describe(undo) + " (Ctrl+Z)"}
        onClick={() => dispatch({ type: "undo" })}
      >
        <Icon name="undo" />
      </button>
      <button
        className="plain"
        aria-label="重做"
        disabled={!redo}
        title={"重做" + describe(redo) + " (Ctrl+Shift+Z)"}
        onClick={() => dispatch({ type: "redo" })}
      >
        <Icon name="redo" />
      </button>
    </div>
  );
}
