import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { createStudioRuntime } from "./createStudioRuntime.js";
import type { StudioRuntime } from "./contracts.js";
async function example(studio: StudioRuntime) {
  expect((await studio.dispatch({ type: "open-example" })).status).toBe("accepted");
  const p = studio.getState().import.preview!;
  expect(p.status).not.toBe("blocked");
  return {
    type: "confirm-import" as const,
    decision: {
      previewId: p.id,
      confirmedIssueIds: p.issues.filter((i) => i.status === "open").map((i) => i.id),
      acceptedRepairIds: p.repairs.map((r) => r.id)
    }
  };
}
const rename = {
  type: "update-item-field",
  field: "title",
  itemId: "item_gulongxia",
  value: "改成徒步"
} as const;
const title = (s: StudioRuntime) =>
  s.getState().workspace.record?.domain.itemsById[rename.itemId]?.title;

describe("local Studio runtime", () => {
  it("boots empty, confirms an isolated preview, saves, and restores without stale undo", async () => {
    const storage = { databaseName: crypto.randomUUID() };
    const s = createStudioRuntime({ storage });
    await s.start();
    expect(s.getState().session.phase).toBe("landing");
    const decision = await example(s);
    expect(s.getState().workspace.record).toBeUndefined();
    expect(
      (
        await s.dispatch({
          ...decision,
          decision: { ...decision.decision, confirmedIssueIds: ["unknown"] }
        })
      ).status
    ).toBe("rejected");
    expect((await s.dispatch(decision)).status).toBe("accepted");
    await s.dispatch(rename);
    expect(s.getState().persistence.status).toBe("unsaved");
    await s.dispatch({ type: "flush" });
    expect(s.getState().persistence.status).toBe("saved");
    s.dispose();
    const fresh = createStudioRuntime({ storage });
    await fresh.start();
    expect(title(fresh)).toBe(rename.value);
    expect(fresh.getState().history.undo).toHaveLength(0);
    fresh.dispose();
  });
  it("keeps memory edits, flushes on hide, and detaches on dispose", async () => {
    const s = createStudioRuntime({ storage: { forceMemory: true } });
    await s.start();
    await s.dispatch(await example(s));
    await s.dispatch(rename);
    window.dispatchEvent(new Event("pagehide"));
    expect(s.getState().session.phase).toBe("degraded");
    await vi.waitFor(() => expect(s.getState().persistence.status).toBe("unsaved"));
    const listener = vi.fn();
    s.subscribe(listener);
    s.dispose();
    window.dispatchEvent(new Event("pagehide"));
    expect((await s.dispatch({ type: "undo" })).status).toBe("rejected");
    expect(listener).not.toHaveBeenCalled();
  });
  it("never reports a failed save as durable and supports retry", async () => {
    let fail = true;
    const s = createStudioRuntime({
      storage: {
        databaseName: crypto.randomUUID(),
        operationFailureInjector: (op) => {
          if (fail && op === "workspace.save") throw new Error("write");
        }
      }
    });
    await s.start();
    await s.dispatch(await example(s));
    await s.dispatch(rename);
    await s.dispatch({ type: "flush" });
    expect(s.getState().persistence.status).toBe("failed");
    expect(title(s)).toBe(rename.value);
    fail = false;
    await s.dispatch({ type: "flush" });
    expect(s.getState().persistence.status).toBe("saved");
    s.dispose();
  });
  it("flushes before replacing and restores an atomic before-import snapshot", async () => {
    const s = createStudioRuntime({ storage: { forceMemory: true } });
    await s.start();
    await s.dispatch(await example(s));
    await s.dispatch(rename);
    await s.dispatch(await example(s));
    const snapshot = s.getState().persistence.snapshots[0]!;
    expect(snapshot.kind).toBe("before_import");
    await s.dispatch({ type: "restore-snapshot", snapshotId: snapshot.id });
    expect(title(s)).toBe(rename.value);
    s.dispose();
  });
});
