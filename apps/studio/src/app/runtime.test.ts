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
  it("starts an editable demo without reading or replacing a saved trip, even with a shared database name", async () => {
    const storage = { databaseName: "e2e-m4-" + crypto.randomUUID() };
    const personal = createStudioRuntime({ storage });
    await personal.start();
    await personal.dispatch(await example(personal));
    await personal.dispatch(rename);
    await personal.dispatch({ type: "flush" });
    personal.dispose();
    const download = vi.fn();
    const demo = createStudioRuntime({ demo: true, storage, download });
    try {
      expect((await demo.start()).status).toBe("accepted");
      const initial = demo.getState();
      expect(initial.session.phase).toBe("demo");
      expect(initial.workspace.record?.domain.trip.title).toContain("西湖");
      expect(initial.persistence.snapshots).toHaveLength(0);
      await demo.dispatch({ type: "append-day" });
      expect(demo.getState().workspace.record?.domain.dayOrder).toHaveLength(3);
      expect((await demo.dispatch({ type: "export-json" })).status).toBe("accepted");
      expect(download).toHaveBeenCalledOnce();
    } finally {
      demo.dispose();
    }
    const reopened = createStudioRuntime({ storage });
    await reopened.start();
    expect(title(reopened)).toBe(rename.value);
    expect(reopened.getState().persistence.snapshots).toHaveLength(0);
    reopened.dispose();
  });
  it("gates errors, honors failed downloads, and advances revision only on successful changed exports", async () => {
    const download = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    const s = createStudioRuntime({ storage: { forceMemory: true }, download });
    await s.start();
    await s.dispatch(await example(s));
    expect((await s.dispatch({ type: "export-json" })).status).toBe("rejected");
    expect(download).not.toHaveBeenCalled();
    for (const issue of s.getState().export.issues ?? []) {
      if (issue.code === "PLACE_CONFIRMATION_REQUIRED" && issue.placeId)
        await s.dispatch({ type: "confirm-place-match", placeId: issue.placeId });
    }
    await s.dispatch(rename);
    const entries = s.getState().history.undo.length;
    expect((await s.dispatch({ type: "export-json" })).status).toBe("rejected");
    expect(s.getState().workspace.record).toMatchObject({ dirty: true, baseRevision: 1 });
    await s.dispatch({ type: "export-json" });
    expect(s.getState().workspace.record).toMatchObject({ dirty: false, baseRevision: 2 });
    await s.dispatch({ type: "export-json" });
    expect(JSON.parse(s.getState().export.lastJson!).revision).toBe(2);
    expect(s.getState().history.undo.length).toBe(entries);
    await s.dispatch({ type: "undo" });
    expect(s.getState().workspace.record).toMatchObject({ dirty: true, baseRevision: 2 });
    expect(title(s)).toBe("古龙峡漂流");
    s.dispose();
  });
  it("keeps day and item selection across view modes without cloning the editable record", async () => {
    const s = createStudioRuntime({ storage: { forceMemory: true } });
    await s.start();
    await s.dispatch(await example(s));
    const record = s.getState().workspace.record;
    await s.dispatch({ type: "select-item", itemId: "item_checkout" });
    await s.dispatch({ type: "set-mode", mode: "map" });
    expect(s.getState().selection).toMatchObject({
      currentDayId: "day_20260817",
      selectedItemId: "item_checkout",
      mode: "map"
    });
    expect(s.getState().workspace.record).toBe(record);
    s.dispose();
  });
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
  it("coalesces text within a focus while preserving both undo and redo", async () => {
    const s = createStudioRuntime({ storage: { forceMemory: true } });
    await s.start();
    await s.dispatch(await example(s));
    for (const value of ["散", "散步", "散步看湖"])
      await s.dispatch({ ...rename, editId: "focus", value });
    expect(s.getState().history.undo).toHaveLength(1);
    await s.dispatch({ type: "undo" });
    expect(title(s)).toBe("古龙峡漂流");
    await s.dispatch({ type: "redo" });
    expect(title(s)).toBe("散步看湖");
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
    expect(s.getState().workspace.record?.dirty).toBe(true);
    expect(title(s)).toBe(rename.value);
    s.dispose();
  });
});
