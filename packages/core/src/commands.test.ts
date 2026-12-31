import { describe, expect, it } from "vitest";
import type { TripSpecDocument } from "@slothtrip/schema";
import {
  createWorkspaceHistory,
  executeWorkspaceCommand,
  exportTripSpec,
  selectPerPersonBudget,
  recordCommand,
  redoWorkspace,
  selectMissingBudgetItems,
  selectTotalBudget,
  toWorkspaceDocument,
  undoWorkspace,
  validateWorkspaceInvariants
} from "./index.js";

function workspaceFromDocument(input: ReturnType<typeof document>) {
  const result = toWorkspaceDocument(input);
  if (result.candidate === undefined) throw new Error("Expected mappable fixture.");
  return result.candidate;
}

describe("workspace commands and history", () => {
  it("saves road legs as one undoable edit and refuses stale endpoints or locked transport", () => {
    const doc = document();
    const from = (doc.places[0]!.geo = { latitude: 30, longitude: 120, crs: "WGS84" as const });
    const to = (doc.places[1]!.geo = { latitude: 30.1, longitude: 120, crs: "WGS84" as const });
    delete doc.days[0]!.items[1]!.transport_from_previous;
    const before = workspaceFromDocument(doc);
    const leg = {
      from,
      to,
      fromItemId: "item_1",
      toItemId: "item_2",
      suggestion: {
        mode: "walk" as const,
        durationMinutes: 30,
        distanceKm: 2.2,
        providerId: "osrm"
      }
    };
    const command = {
      type: "apply-road-legs" as const,
      commandId: "roads",
      dayId: "day_1",
      legs: [leg]
    };
    const saved = executeWorkspaceCommand(before, command);
    expect(saved.applied).toBe(true);
    expect(saved.next.transportSegmentsById["segment_before:item_2"]).toMatchObject({
      fileSource: "map",
      fromPlaceId: "place_a",
      toPlaceId: "place_b",
      distanceKm: 2.2
    });
    expect(
      undoWorkspace(saved.next, recordCommand(createWorkspaceHistory(), saved)).workspace
    ).toEqual(before);
    expect(
      executeWorkspaceCommand(before, { ...command, legs: [{ ...leg, from: to }] }).applied
    ).toBe(false);
    for (const guard of [
      { locked: true },
      { source: "manual" as const },
      { mode: "train" as const }
    ]) {
      doc.days[0]!.items[1]!.transport_from_previous = { mode: "walk", ...guard };
      expect(executeWorkspaceCommand(workspaceFromDocument(doc), command).applied).toBe(false);
    }
  });
  it("extends the calendar by one UTC day with undo and rejects a conflicting identity", () => {
    const doc = document();
    doc.trip.start_date = doc.days[0]!.date = "2028-02-27";
    doc.trip.end_date = doc.days[1]!.date = "2028-02-28";
    const before = workspaceFromDocument(doc);
    const command = { type: "append-day", commandId: "extend", newDayId: "next_day" } as const;
    expect(executeWorkspaceCommand(before, { ...command, newDayId: "day_1" }).applied).toBe(false);
    const result = executeWorkspaceCommand(before, command);
    expect(result.next.trip.end_date).toBe("2028-02-29");
    expect(result.next.daysById["next_day"]?.date).toBe("2028-02-29");
    expect(result.next.itemOrderByDayId["next_day"]).toEqual([]);
    expect(validateWorkspaceInvariants(result.next)).toEqual([]);
    expect(
      undoWorkspace(result.next, recordCommand(createWorkspaceHistory(), result)).workspace
    ).toEqual(before);
  });
  it("exchanges a specific stop and a candidate atomically and preserves the user's reasons", () => {
    const before = workspaceFromDocument(document());
    const command = {
      type: "schedule-candidate",
      commandId: "swap",
      candidateId: "candidate_1",
      dayId: "day_1",
      index: 0,
      newItemId: "item_swap",
      replace: { itemId: "item_1", newCandidateId: "candidate_return" }
    } as const;
    expect(executeWorkspaceCommand(before, { ...command, index: 1 }).applied).toBe(false);
    expect(
      executeWorkspaceCommand(before, {
        ...command,
        replace: { itemId: "item_1", newCandidateId: "item_swap" }
      }).applied
    ).toBe(false);
    const result = executeWorkspaceCommand(before, command);
    expect(result.applied).toBe(true);
    expect(result.next.itemOrderByDayId["day_1"]?.[0]).toBe("item_swap");
    expect(result.next.candidatesById["candidate_return"]?.title).toBe(
      before.itemsById["item_1"]?.title
    );
    expect(
      undoWorkspace(result.next, recordCommand(createWorkspaceHistory(), result)).workspace
    ).toEqual(before);
    const changed = executeWorkspaceCommand(result.next, {
      type: "update-item-field",
      field: "notes",
      value: "保留想去的原因",
      itemId: "item_swap",
      commandId: "note"
    });
    const back = executeWorkspaceCommand(changed.next, {
      ...command,
      candidateId: "candidate_return",
      newItemId: "item_swap_again",
      replace: { itemId: "item_swap", newCandidateId: "candidate_unused" }
    });
    expect(back.applied).toBe(true);
    expect(back.next.candidatesById["candidate_1"]).toMatchObject({
      state: "available",
      notes: "保留想去的原因"
    });
    expect(validateWorkspaceInvariants(back.next)).toEqual([]);
  });
  it("adds a new place to the day or pool in one undoable edit and rejects invalid inputs", () => {
    const before = workspaceFromDocument(document());
    const command = {
      type: "add-place",
      commandId: "add",
      newPlaceId: "place_cafe_new",
      newId: "item_cafe_new",
      name: " 山谷咖啡馆 ",
      notes: "看看日落"
    } as const;
    const target = { dayId: "day_1", index: 1 };
    const edit = executeWorkspaceCommand(before, { ...command, target });
    expect(edit.applied).toBe(true);
    expect(edit.next.itemOrderByDayId["day_1"]?.[1]).toBe(command.newId);
    expect(edit.next.itemsById[command.newId]).toMatchObject({
      title: "山谷咖啡馆",
      notes: "看看日落",
      place_id: command.newPlaceId,
      time: { precision: "unscheduled" }
    });
    expect(edit.next.placesById[command.newPlaceId]?.geo).toBeUndefined();
    expect(validateWorkspaceInvariants(edit.next)).toEqual([]);
    expect(
      undoWorkspace(edit.next, recordCommand(createWorkspaceHistory(), edit)).workspace
    ).toEqual(before);
    const geo = { latitude: 30.25, longitude: 120.14, crs: "WGS84", source: "manual" } as const;
    const located = executeWorkspaceCommand(before, { ...command, geo, target });
    expect(located.next.placesById[command.newPlaceId]?.geo).toEqual(geo);
    expect(
      undoWorkspace(located.next, recordCommand(createWorkspaceHistory(), located)).workspace
    ).toEqual(before);
    const pool = executeWorkspaceCommand(before, { ...command, newId: "candidate_cafe_new", geo });
    expect(pool.next.placesById[command.newPlaceId]?.geo).toEqual(geo);
    expect(pool.next.candidatesById["candidate_cafe_new"]).toMatchObject({
      state: "available",
      place_id: command.newPlaceId
    });
    expect(validateWorkspaceInvariants(pool.next)).toEqual([]);
    for (const invalid of [
      { name: " " },
      { newId: "item_1" },
      { newId: command.newPlaceId },
      { geo: { ...geo, longitude: 181 } },
      { target: { ...target, index: 20 } },
      { target: { ...target, dayId: "missing" } }
    ]) {
      expect(executeWorkspaceCommand(before, { ...command, ...invalid }).applied).toBe(false);
    }
  });

  it("applies M4 typed edits through patches, undo/redo, and export", () => {
    let workspace = workspaceFromDocument(document());
    const initial = structuredClone(workspace);
    let history = createWorkspaceHistory();
    const commands = [
      {
        type: "update-item-time",
        commandId: "time",
        itemId: "item_1",
        value: { precision: "exact", start: "09:00" }
      },
      {
        type: "update-item-booking",
        commandId: "booking",
        itemId: "item_1",
        value: { status: "booked", url: "https://book.example/test" }
      },
      {
        type: "update-expense",
        commandId: "expense",
        expenseId: "expense_item_1",
        changes: { money: { amount: 99, currency: "CNY", certainty: "confirmed" } }
      },
      {
        type: "update-item-sources",
        commandId: "sources",
        itemId: "item_1",
        value: [{ id: "source_new", platform: "website", url: "https://example.test" }]
      },
      {
        type: "update-trip-budget-target",
        commandId: "budget",
        value: { amount: 500, currency: "CNY" }
      }
    ] as const;
    const expectedAffected = [
      ["item_1"],
      ["item_1"],
      ["expense_item_1"],
      ["item_1", "source_new"],
      ["trip"]
    ];
    for (const [index, command] of commands.entries()) {
      const result = executeWorkspaceCommand(workspace, command);
      expect(result).toMatchObject({
        applied: true,
        affectedEntityIds: expectedAffected[index],
        generatedIssues: []
      });
      expect(result.patches.length).toBeGreaterThan(0);
      expect(result.inversePatches.length).toBeGreaterThan(0);
      expect(validateWorkspaceInvariants(result.next)).toEqual([]);
      history = recordCommand(history, result);
      workspace = result.next;
      if (command.type === "update-item-time")
        expect(workspace.itemsById["item_1"]?.time).toEqual(command.value);
      if (command.type === "update-item-booking")
        expect(workspace.itemsById["item_1"]?.booking).toEqual(command.value);
      if (command.type === "update-expense")
        expect(workspace.expensesById["expense_item_1"]?.money).toEqual(command.changes.money);
      if (command.type === "update-item-sources")
        expect(workspace.itemsById["item_1"]?.sources).toEqual(command.value);
      if (command.type === "update-trip-budget-target")
        expect(workspace.trip.budget_target).toEqual(command.value);
    }
    const editedWorkspace = structuredClone(workspace);
    expect(workspace.itemsById["item_1"]?.time).toEqual({ precision: "exact", start: "09:00" });
    expect(workspace.itemsById["item_1"]?.booking?.status).toBe("booked");
    expect(validateWorkspaceInvariants(workspace)).toEqual([]);
    const exported = exportTripSpec({ workspace, baseDocument: document(), changed: true });
    expect(exported.status).toBe("exportable");
    const reimported =
      exported.document === undefined
        ? undefined
        : toWorkspaceDocument(exported.document).candidate;
    expect(reimported?.trip.budget_target).toEqual({ amount: 500, currency: "CNY" });
    expect(reimported?.itemsById["item_1"]?.time).toEqual({ precision: "exact", start: "09:00" });
    expect(reimported?.itemsById["item_1"]?.booking).toEqual({
      status: "booked",
      url: "https://book.example/test"
    });
    expect(reimported?.expensesById["expense_item_1"]?.money).toEqual({
      amount: 99,
      currency: "CNY",
      certainty: "confirmed"
    });
    expect(reimported?.itemsById["item_1"]?.sources).toEqual([
      { id: "source_new", platform: "website", url: "https://example.test" }
    ]);
    for (let index = 0; index < commands.length; index += 1) {
      const result = undoWorkspace(workspace, history);
      workspace = result.workspace;
      history = result.history;
    }
    expect(workspace).toEqual(initial);
    for (let index = 0; index < commands.length; index += 1) {
      const result = redoWorkspace(workspace, history);
      workspace = result.workspace;
      history = result.history;
    }
    expect(workspace).toEqual(editedWorkspace);
  });
  it("rejects invalid M4 edit commands without mutation", () => {
    const workspace = workspaceFromDocument(document());
    const cases: readonly [unknown, string][] = [
      [
        {
          type: "update-item-time",
          commandId: "bad-time",
          itemId: "item_1",
          value: { precision: "exact", start: "99:00" }
        },
        "TIME_PRECONDITION_FAILED"
      ],
      [
        {
          type: "update-item-booking",
          commandId: "bad-booking",
          itemId: "item_1",
          value: { url: "bad url" }
        },
        "BOOKING_PRECONDITION_FAILED"
      ],
      [
        {
          type: "update-item-booking",
          commandId: "bad-owner",
          itemId: "item_1",
          value: { owner_traveler_id: "traveler_missing" }
        },
        "BOOKING_PRECONDITION_FAILED"
      ],
      [
        {
          type: "update-expense",
          commandId: "bad-expense",
          expenseId: "missing",
          changes: { description: "x" }
        },
        "EXPENSE_PRECONDITION_FAILED"
      ],
      [
        {
          type: "update-expense",
          commandId: "bad-amount",
          expenseId: "expense_item_1",
          changes: { money: { amount: -1, currency: "CNY" } }
        },
        "EXPENSE_PRECONDITION_FAILED"
      ],
      [
        {
          type: "update-expense",
          commandId: "bad-currency",
          expenseId: "expense_item_1",
          changes: { money: { amount: 1, currency: "bad" } }
        },
        "EXPENSE_PRECONDITION_FAILED"
      ],
      [
        {
          type: "update-item-sources",
          commandId: "dup-source",
          itemId: "item_1",
          value: [
            { id: "source_new", platform: "other" },
            { id: "source_new", platform: "other" }
          ]
        },
        "SOURCES_PRECONDITION_FAILED"
      ],
      [
        {
          type: "update-item-sources",
          commandId: "collision-source",
          itemId: "item_1",
          value: [{ id: "place_a", platform: "other" }]
        },
        "SOURCES_PRECONDITION_FAILED"
      ],
      [
        { type: "update-item-sources", commandId: "missing-item", itemId: "missing", value: [] },
        "SOURCES_PRECONDITION_FAILED"
      ],
      [
        {
          type: "update-trip-budget-target",
          commandId: "bad-budget",
          value: { amount: 1, currency: "bad" }
        },
        "BUDGET_PRECONDITION_FAILED"
      ]
    ];
    for (const [command, code] of cases) {
      const result = executeWorkspaceCommand(workspace, command as never);
      expect(result).toMatchObject({
        applied: false,
        failure: { code },
        next: workspace,
        patches: [],
        inversePatches: [],
        affectedEntityIds: []
      });
    }
  });
  it("rejects no-op M4 edits and does not record history", () => {
    const workspace = workspaceFromDocument(document());
    const history = createWorkspaceHistory();
    const commands = [
      { type: "update-item-booking", commandId: "clear-booking", itemId: "item_1" },
      { type: "update-trip-budget-target", commandId: "clear-budget" },
      {
        type: "update-item-time",
        commandId: "same-time",
        itemId: "item_1",
        value: workspace.itemsById["item_1"]!.time
      }
    ] as const;
    for (const command of commands) {
      const result = executeWorkspaceCommand(workspace, command);
      expect(result).toMatchObject({
        applied: false,
        failure: { code: "NO_CHANGE" },
        patches: [],
        inversePatches: [],
        affectedEntityIds: []
      });
      expect(recordCommand(history, result)).toEqual(history);
    }
  });
  it("applies five commands and restores the exact state through multi-step undo/redo", () => {
    let workspace = workspaceFromDocument(document());
    let history = createWorkspaceHistory();
    const initial = structuredClone(workspace);
    const commands = [
      {
        type: "update-item-field",
        commandId: "c1",
        itemId: "item_1",
        field: "title",
        value: "Edited"
      },
      { type: "reorder-item", commandId: "c2", dayId: "day_1", itemId: "item_2", toIndex: 0 },
      {
        type: "schedule-candidate",
        commandId: "c3",
        candidateId: "candidate_1",
        dayId: "day_1",
        index: 1,
        newItemId: "item_candidate"
      },
      {
        type: "move-item-to-day",
        commandId: "c4",
        itemId: "item_candidate",
        targetDayId: "day_2",
        targetIndex: 0
      },
      { type: "lock-value", commandId: "c5", segmentId: "segment_before:item_2" }
    ] as const;
    for (const command of commands) {
      const result = executeWorkspaceCommand(workspace, command);
      expect(result.applied).toBe(true);
      expect(result.patches.length).toBeGreaterThan(0);
      workspace = result.next;
      history = recordCommand(history, result);
    }
    expect(workspace.transportSegmentsById["segment_before:item_2"]?.locked).toBe(true);
    expect(workspace.candidatesById["candidate_1"]?.scheduled_item_id).toBe("item_candidate");
    expect(validateWorkspaceInvariants(workspace)).toEqual([]);
    for (let step = 0; step < commands.length; step += 1) {
      const result = undoWorkspace(workspace, history);
      expect(result.applied).toBe(true);
      workspace = result.workspace;
      history = result.history;
    }
    expect(workspace).toEqual(initial);
    for (let step = 0; step < commands.length; step += 1) {
      const result = redoWorkspace(workspace, history);
      expect(result.applied).toBe(true);
      workspace = result.workspace;
      history = result.history;
    }
    expect(workspace.itemsById["item_candidate"]?.dayId).toBe("day_2");
  });

  it("keeps candidates on return and rejects provider overwrite of a manual value", () => {
    let workspace = workspaceFromDocument(document());
    const scheduled = executeWorkspaceCommand(workspace, {
      type: "schedule-candidate",
      commandId: "schedule",
      candidateId: "candidate_1",
      dayId: "day_1",
      index: 2,
      newItemId: "item_candidate"
    });
    workspace = scheduled.next;
    const returned = executeWorkspaceCommand(workspace, {
      type: "return-item-to-candidate-pool",
      commandId: "return",
      itemId: "item_candidate"
    });
    expect(returned.applied).toBe(true);
    expect(returned.next.candidatesById["candidate_1"]).toMatchObject({ state: "available" });
    const manual = executeWorkspaceCommand(returned.next, {
      type: "set-manual-transport",
      commandId: "manual",
      segmentId: "segment_before:item_2",
      transport: { mode: "taxi", durationMinutes: 9 }
    });
    const provider = executeWorkspaceCommand(manual.next, {
      type: "apply-route-suggestion",
      commandId: "provider",
      segmentId: "segment_before:item_2",
      suggestion: { mode: "walk", durationMinutes: 20 }
    });
    expect(provider).toMatchObject({ applied: false, failure: { code: "MANUAL_VALUE" } });
  });

  it("protects imported locked routes and requires unlock before manual changes", () => {
    const lockedDocument = document();
    const transport = lockedDocument.days[0]!.items[1]!.transport_from_previous!;
    lockedDocument.days[0]!.items[1]!.transport_from_previous = {
      ...transport,
      source: "map",
      locked: true
    };
    const workspace = workspaceFromDocument(lockedDocument);
    expect(workspace.transportSegmentsById["segment_before:item_2"]).toMatchObject({
      locked: true,
      origin: "manual_locked"
    });

    const provider = executeWorkspaceCommand(workspace, {
      type: "apply-route-suggestion",
      commandId: "provider-locked",
      segmentId: "segment_before:item_2",
      suggestion: { mode: "taxi", durationMinutes: 20 }
    });
    expect(provider).toMatchObject({ applied: false, failure: { code: "LOCKED_VALUE" } });
    const manual = executeWorkspaceCommand(workspace, {
      type: "set-manual-transport",
      commandId: "manual-locked",
      segmentId: "segment_before:item_2",
      transport: { mode: "taxi", durationMinutes: 20 }
    });
    expect(manual).toMatchObject({ applied: false, failure: { code: "LOCKED_VALUE" } });

    const unlocked = executeWorkspaceCommand(workspace, {
      type: "unlock-value",
      commandId: "unlock-imported",
      segmentId: "segment_before:item_2"
    });
    const changed = executeWorkspaceCommand(unlocked.next, {
      type: "set-manual-transport",
      commandId: "manual-after-unlock",
      segmentId: "segment_before:item_2",
      transport: { mode: "taxi", durationMinutes: 20 }
    });
    expect(changed.next.transportSegmentsById["segment_before:item_2"]).toMatchObject({
      locked: false,
      origin: "manual"
    });
    expect(validateWorkspaceInvariants(changed.next)).toEqual([]);
  });

  it("schedules only available candidates, including omitted DTO defaults", () => {
    const workspace = workspaceFromDocument(document());
    expect(workspace.candidatesById.candidate_1?.state).toBe("available");

    const scheduled = executeWorkspaceCommand(workspace, {
      type: "schedule-candidate",
      commandId: "schedule-default",
      candidateId: "candidate_1",
      dayId: "day_1",
      index: 1,
      newItemId: "item_default_candidate"
    });
    expect(scheduled.applied).toBe(true);
    expect(selectMissingBudgetItems(scheduled.next)).not.toContainEqual(
      expect.objectContaining({ id: "item_default_candidate" })
    );

    for (const state of ["scheduled", "excluded"] as const) {
      const unavailable = structuredClone(workspace);
      unavailable.candidatesById.candidate_1!.state = state;
      const result = executeWorkspaceCommand(unavailable, {
        type: "schedule-candidate",
        commandId: `schedule-${state}`,
        candidateId: "candidate_1",
        dayId: "day_1",
        index: 1,
        newItemId: `item_${state}_candidate`
      });
      expect(result).toMatchObject({
        applied: false,
        failure: { code: "SCHEDULE_PRECONDITION_FAILED" },
        patches: [],
        inversePatches: []
      });
    }
  });

  it("confirms places, applies routes, unlocks values, and marks changed endpoints stale", () => {
    let workspace = workspaceFromDocument(document());
    const confirmed = executeWorkspaceCommand(workspace, {
      type: "confirm-place-match",
      commandId: "place",
      placeId: "place_b",
      geo: { latitude: 23, longitude: 113, crs: "WGS84" }
    });
    expect(confirmed.next.placesById["place_b"]).toMatchObject({
      match_status: "confirmed",
      match_source: "manual"
    });
    const applied = executeWorkspaceCommand(confirmed.next, {
      type: "apply-route-suggestion",
      commandId: "route",
      segmentId: "segment_before:item_2",
      suggestion: { mode: "taxi", durationMinutes: 12, distanceKm: 3 }
    });
    expect(applied.next.transportSegmentsById["segment_before:item_2"]).toMatchObject({
      mode: "taxi",
      origin: "provider",
      status: "current"
    });
    const coordinatesChanged = executeWorkspaceCommand(applied.next, {
      type: "confirm-place-match",
      commandId: "place-coordinate-change",
      placeId: "place_b",
      geo: { latitude: 24, longitude: 114, crs: "WGS84" }
    });
    expect(coordinatesChanged.next.transportSegmentsById["segment_before:item_2"]).toMatchObject({
      mode: "taxi",
      durationMinutes: 12,
      status: "stale",
      fileStatus: "needs_update"
    });
    const locked = executeWorkspaceCommand(coordinatesChanged.next, {
      type: "lock-value",
      commandId: "lock",
      segmentId: "segment_before:item_2"
    });
    const unlocked = executeWorkspaceCommand(locked.next, {
      type: "unlock-value",
      commandId: "unlock",
      segmentId: "segment_before:item_2"
    });
    expect(unlocked.next.transportSegmentsById["segment_before:item_2"]).toMatchObject({
      locked: false,
      origin: "provider"
    });
    const changedStart = structuredClone(unlocked.next);
    changedStart.daysById["day_1"]!.start_place_id = "place_b";
    workspace = executeWorkspaceCommand(changedStart, {
      type: "reorder-item",
      commandId: "reorder",
      dayId: "day_1",
      itemId: "item_2",
      toIndex: 0
    }).next;
    expect(workspace.transportSegmentsById["segment_before:item_2"]?.status).toBe("stale");
  });

  it("rejects out-of-range coordinates and transport values before patching", () => {
    const workspace = workspaceFromDocument(document());
    const badGeo = executeWorkspaceCommand(workspace, {
      type: "confirm-place-match",
      commandId: "bad-geo-range",
      placeId: "place_b",
      geo: { latitude: 91, longitude: 113, crs: "WGS84" }
    });
    expect(badGeo).toMatchObject({
      applied: false,
      failure: { code: "PLACE_CONFIRMATION_PRECONDITION_FAILED" },
      patches: [],
      inversePatches: []
    });

    for (const values of [
      { durationMinutes: -1 },
      { durationMinutes: 1.5 },
      { distanceKm: -0.1 }
    ]) {
      const result = executeWorkspaceCommand(workspace, {
        type: "apply-route-suggestion",
        commandId: `bad-route-${Object.keys(values)[0]}`,
        segmentId: "segment_before:item_2",
        suggestion: { mode: "walk", ...values }
      });
      expect(result).toMatchObject({
        applied: false,
        failure: { code: "TRANSPORT_VALUES_PRECONDITION_FAILED" },
        patches: [],
        inversePatches: []
      });
    }
  });

  it("rejects malformed runtime command payloads before patching", () => {
    const cases = [
      {
        code: "COMMAND_PRECONDITION_FAILED",
        command: null
      },
      {
        code: "COMMAND_PRECONDITION_FAILED",
        command: {
          type: "replace-route",
          commandId: "unknown-command",
          segmentId: "segment_before:item_2"
        }
      },
      {
        code: "SCHEDULE_PRECONDITION_FAILED",
        command: {
          type: "schedule-candidate",
          commandId: "bad-id",
          candidateId: "candidate_1",
          dayId: "day_1",
          index: 1,
          newItemId: ""
        }
      },
      {
        code: "UPDATE_PRECONDITION_FAILED",
        command: {
          type: "update-item-field",
          commandId: "bad-field",
          itemId: "item_1",
          field: "bogus",
          value: "invalid"
        }
      },
      {
        code: "REORDER_PRECONDITION_FAILED",
        command: {
          type: "reorder-item",
          commandId: "bad-index",
          dayId: "day_1",
          itemId: "item_2",
          toIndex: Number.NaN
        }
      },
      {
        code: "MOVE_PRECONDITION_FAILED",
        command: {
          type: "move-item-to-day",
          commandId: "bad-fractional-index",
          itemId: "item_1",
          targetDayId: "day_2",
          targetIndex: 0.5
        }
      },
      {
        code: "RETURN_PRECONDITION_FAILED",
        command: {
          type: "return-item-to-candidate-pool",
          commandId: "bad-candidate-id",
          itemId: "item_1",
          newCandidateId: "?"
        }
      },
      {
        code: "PLACE_CONFIRMATION_PRECONDITION_FAILED",
        command: {
          type: "confirm-place-match",
          commandId: "bad-crs",
          placeId: "place_b",
          geo: { latitude: 23, longitude: 113, crs: "MARS" }
        }
      },
      {
        code: "PLACE_CONFIRMATION_PRECONDITION_FAILED",
        command: {
          type: "confirm-place-match",
          commandId: "null-geo",
          placeId: "place_b",
          geo: null
        }
      },
      {
        code: "PLACE_CONFIRMATION_PRECONDITION_FAILED",
        command: {
          type: "confirm-place-match",
          commandId: "extra-geo-field",
          placeId: "place_b",
          geo: { latitude: 23, longitude: 113, extra: true }
        }
      },
      {
        code: "TRANSPORT_VALUES_PRECONDITION_FAILED",
        command: {
          type: "apply-route-suggestion",
          commandId: "bad-mode",
          segmentId: "segment_before:item_2",
          suggestion: { mode: "hovercraft" }
        }
      },
      {
        code: "TRANSPORT_VALUES_PRECONDITION_FAILED",
        command: {
          type: "set-manual-transport",
          commandId: "bad-date",
          segmentId: "segment_before:item_2",
          transport: { mode: "taxi", calculatedAt: "bad" }
        }
      },
      {
        code: "TRANSPORT_VALUES_PRECONDITION_FAILED",
        command: {
          type: "apply-route-suggestion",
          commandId: "bad-provider-id",
          segmentId: "segment_before:item_2",
          suggestion: { mode: "taxi", providerId: 42 }
        }
      },
      {
        code: "TRANSPORT_VALUES_PRECONDITION_FAILED",
        command: {
          type: "apply-route-suggestion",
          commandId: "null-suggestion",
          segmentId: "segment_before:item_2",
          suggestion: null
        }
      },
      {
        code: "TRANSPORT_VALUES_PRECONDITION_FAILED",
        command: {
          type: "set-manual-transport",
          commandId: "null-manual-transport",
          segmentId: "segment_before:item_2",
          transport: null
        }
      },
      {
        code: "TRANSPORT_VALUES_PRECONDITION_FAILED",
        command: {
          type: "apply-route-suggestion",
          commandId: "extra-route-field",
          segmentId: "segment_before:item_2",
          suggestion: { mode: "taxi", geometry: [] }
        }
      }
    ] as const;

    for (const { command, code } of cases) {
      const workspace = workspaceFromDocument(document());
      const before = structuredClone(workspace);
      const result = executeWorkspaceCommand(workspace, command as never);
      expect(result).toMatchObject({
        applied: false,
        next: workspace,
        failure: { code },
        patches: [],
        inversePatches: []
      });
      expect(workspace).toEqual(before);
    }
  });

  it("uses the Schema date-time guard for applied transport values", () => {
    for (const calculatedAt of ["2026-08-03t12:00:00z", "2026-08-03 12:00:00Z"]) {
      const workspace = workspaceFromDocument(document());
      const result = executeWorkspaceCommand(workspace, {
        type: "apply-route-suggestion",
        commandId: `valid-date-${calculatedAt}`,
        segmentId: "segment_before:item_2",
        suggestion: { mode: "taxi", calculatedAt }
      });
      expect(result.applied).toBe(true);
    }

    const workspace = workspaceFromDocument(document());
    const invalid = executeWorkspaceCommand(workspace, {
      type: "apply-route-suggestion",
      commandId: "invalid-calendar-date",
      segmentId: "segment_before:item_2",
      suggestion: { mode: "taxi", calculatedAt: "2026-02-30T00:00:00Z" }
    });
    expect(invalid).toMatchObject({
      applied: false,
      next: workspace,
      failure: { code: "TRANSPORT_VALUES_PRECONDITION_FAILED" },
      patches: [],
      inversePatches: []
    });
  });

  it("maps every Candidate and Item type across their different Schema enums", () => {
    const candidateCases = [
      ["attraction", "attraction"],
      ["meal", "meal"],
      ["accommodation", "accommodation"],
      ["transport", "local_transport"],
      ["rest", "rest"],
      ["other", "other"]
    ] as const;
    for (const [candidateType, itemType] of candidateCases) {
      const workspace = workspaceFromDocument(document());
      workspace.candidatesById.candidate_1!.type = candidateType;
      const result = executeWorkspaceCommand(workspace, {
        type: "schedule-candidate",
        commandId: `schedule-${candidateType}`,
        candidateId: "candidate_1",
        dayId: "day_1",
        index: 1,
        newItemId: `item_${candidateType}`
      });
      expect(result.next.itemsById[`item_${candidateType}`]?.type).toBe(itemType);
      expect(result.applied).toBe(true);
      expect(
        exportTripSpec({ workspace: result.next, baseDocument: document(), changed: false }).status
      ).toBe("exportable");
    }

    const itemCases = [
      ["attraction", "attraction"],
      ["meal", "meal"],
      ["accommodation", "accommodation"],
      ["intercity_transport", "transport"],
      ["local_transport", "transport"],
      ["rest", "rest"],
      ["free_time", "other"],
      ["note", "other"],
      ["other", "other"]
    ] as const;
    for (const [itemType, candidateType] of itemCases) {
      const workspace = workspaceFromDocument(document());
      workspace.itemsById.item_1!.type = itemType;
      const result = executeWorkspaceCommand(workspace, {
        type: "return-item-to-candidate-pool",
        commandId: `return-${itemType}`,
        itemId: "item_1",
        newCandidateId: `candidate_${itemType}`
      });
      expect(result.next.candidatesById[`candidate_${itemType}`]?.type).toBe(candidateType);
      expect(result.applied).toBe(true);
      expect(
        exportTripSpec({ workspace: result.next, baseDocument: document(), changed: false }).status
      ).toBe("exportable");
    }
  });

  it("rejects a Schema-legal empty Candidate title before creating an Item", () => {
    const workspace = workspaceFromDocument(document());
    workspace.candidatesById.candidate_1!.title = "";
    const result = executeWorkspaceCommand(workspace, {
      type: "schedule-candidate",
      commandId: "empty-candidate-title",
      candidateId: "candidate_1",
      dayId: "day_1",
      index: 1,
      newItemId: "item_empty_title"
    });
    expect(result).toMatchObject({
      applied: false,
      next: workspace,
      failure: { code: "SCHEDULE_PRECONDITION_FAILED" },
      patches: [],
      inversePatches: []
    });
  });

  it("rejects new IDs that collide with nested Source or AlternativeOption IDs", () => {
    const input = document();
    input.document_id = "document_existing";
    input.alternative_groups = [
      {
        id: "group_1",
        title: "Options",
        options: [{ id: "option_existing", candidate_item_id: "candidate_1" }]
      }
    ];
    const workspace = workspaceFromDocument(input);
    const documentCollision = executeWorkspaceCommand(workspace, {
      type: "schedule-candidate",
      commandId: "document-id-collision",
      candidateId: "candidate_1",
      dayId: "day_1",
      index: 1,
      newItemId: "document_existing"
    });
    expect(documentCollision).toMatchObject({
      applied: false,
      next: workspace,
      failure: { code: "SCHEDULE_PRECONDITION_FAILED" }
    });
    const itemCollision = executeWorkspaceCommand(workspace, {
      type: "schedule-candidate",
      commandId: "source-id-collision",
      candidateId: "candidate_1",
      dayId: "day_1",
      index: 1,
      newItemId: "source_candidate"
    });
    expect(itemCollision).toMatchObject({
      applied: false,
      next: workspace,
      failure: { code: "SCHEDULE_PRECONDITION_FAILED" }
    });

    const candidateCollision = executeWorkspaceCommand(workspace, {
      type: "return-item-to-candidate-pool",
      commandId: "option-id-collision",
      itemId: "item_1",
      newCandidateId: "option_existing"
    });
    expect(candidateCollision).toMatchObject({
      applied: false,
      next: workspace,
      failure: { code: "RETURN_PRECONDITION_FAILED" }
    });
  });

  it("keeps room and item expenses unresolved instead of treating them as total", () => {
    const workspace = workspaceFromDocument(document());
    workspace.expensesById.expense_default_total = {
      id: "expense_default_total",
      category: "other",
      money: { amount: 20, currency: "CNY" }
    };
    workspace.tripExpenseIds.push("expense_default_total");
    for (const per of ["room", "item"] as const) {
      const id = `expense_${per}`;
      workspace.expensesById[id] = {
        id,
        category: "other",
        money: { amount: 100, currency: "CNY", per }
      };
      workspace.tripExpenseIds.push(id);
    }

    const total = selectTotalBudget(workspace);
    const perPerson = selectPerPersonBudget(workspace);
    expect(total.total).toBe(30);
    expect(total.unresolvedExpenseIds).toEqual(["expense_room", "expense_item"]);
    expect(perPerson.total).toBe(30);
    expect(perPerson.unresolvedExpenseIds).toEqual(["expense_room", "expense_item"]);
  });

  it("creates a candidate for a normal item and keeps only the configured history window", () => {
    let workspace = workspaceFromDocument(document());
    const returned = executeWorkspaceCommand(workspace, {
      type: "return-item-to-candidate-pool",
      commandId: "return-normal",
      itemId: "item_1",
      newCandidateId: "candidate_new"
    });
    expect(returned).toMatchObject({ applied: true, affectedEntityIds: ["item_1"] });
    expect(returned.next.candidatesById["candidate_new"]).toMatchObject({
      title: "One",
      state: "available"
    });
    let history = createWorkspaceHistory(2);
    workspace = returned.next;
    for (const [index, title] of ["A", "B", "C"].entries()) {
      const result = executeWorkspaceCommand(workspace, {
        type: "update-item-field",
        commandId: `update-${index}`,
        itemId: "item_2",
        field: "title",
        value: title
      });
      workspace = result.next;
      history = recordCommand(history, result);
    }
    expect(history.undo).toHaveLength(2);
    const redo = undoWorkspace(workspace, history);
    expect(redo.workspace.itemsById["item_2"]?.title).toBe("B");
  });

  it("rebuilds the following transport endpoint after returning an item", () => {
    const workspace = workspaceFromDocument(document());
    workspace.itemsById["item_3"] = {
      ...workspace.itemsById["item_2"]!,
      id: "item_3",
      title: "Three",
      dayId: "day_1"
    };
    workspace.itemOrderByDayId["day_1"]!.push("item_3");
    workspace.transportSegmentsById["segment_before:item_3"] = {
      ...workspace.transportSegmentsById["segment_before:item_2"]!,
      id: "segment_before:item_3",
      destinationItemId: "item_3",
      fromPlaceId: "place_b",
      toPlaceId: "place_b"
    };
    const returned = executeWorkspaceCommand(workspace, {
      type: "return-item-to-candidate-pool",
      commandId: "return",
      itemId: "item_2",
      newCandidateId: "candidate_item_2"
    });
    expect(returned.next.transportSegmentsById["segment_before:item_3"]).toMatchObject({
      fromPlaceId: "place_a",
      status: "stale"
    });
  });

  it("gives every command a rejected precondition and a patch-based inverse", () => {
    const invalidCommands = [
      {
        type: "reorder-item",
        commandId: "bad-reorder",
        dayId: "missing",
        itemId: "item_1",
        toIndex: 0
      },
      {
        type: "move-item-to-day",
        commandId: "bad-move",
        itemId: "missing",
        targetDayId: "day_1",
        targetIndex: 0
      },
      {
        type: "update-item-field",
        commandId: "bad-update",
        itemId: "item_1",
        field: "title",
        value: ""
      },
      {
        type: "schedule-candidate",
        commandId: "bad-schedule",
        candidateId: "missing",
        dayId: "day_1",
        index: 0,
        newItemId: "new"
      },
      { type: "return-item-to-candidate-pool", commandId: "bad-return", itemId: "missing" },
      { type: "confirm-place-match", commandId: "bad-place", placeId: "missing" },
      {
        type: "apply-route-suggestion",
        commandId: "bad-route",
        segmentId: "missing",
        suggestion: { mode: "walk" }
      },
      {
        type: "set-manual-transport",
        commandId: "bad-manual",
        segmentId: "missing",
        transport: { mode: "walk" }
      },
      { type: "lock-value", commandId: "bad-lock", segmentId: "missing" },
      { type: "unlock-value", commandId: "bad-unlock", segmentId: "missing" }
    ] as const;
    for (const command of invalidCommands) {
      const workspace = workspaceFromDocument(document());
      const result = executeWorkspaceCommand(workspace, command);
      expect(result).toMatchObject({
        applied: false,
        next: workspace,
        patches: [],
        inversePatches: []
      });
    }

    const commands = [
      { type: "reorder-item", commandId: "reorder", dayId: "day_1", itemId: "item_2", toIndex: 0 },
      {
        type: "move-item-to-day",
        commandId: "move",
        itemId: "item_1",
        targetDayId: "day_2",
        targetIndex: 0
      },
      {
        type: "update-item-field",
        commandId: "update",
        itemId: "item_1",
        field: "notes",
        value: "Updated"
      },
      {
        type: "schedule-candidate",
        commandId: "schedule",
        candidateId: "candidate_1",
        dayId: "day_1",
        index: 1,
        newItemId: "item_candidate"
      },
      {
        type: "return-item-to-candidate-pool",
        commandId: "return",
        itemId: "item_1",
        newCandidateId: "candidate_new"
      },
      { type: "confirm-place-match", commandId: "confirm", placeId: "place_b" },
      {
        type: "apply-route-suggestion",
        commandId: "route",
        segmentId: "segment_before:item_2",
        suggestion: { mode: "taxi", durationMinutes: 9 }
      },
      {
        type: "set-manual-transport",
        commandId: "manual",
        segmentId: "segment_before:item_2",
        transport: { mode: "taxi", durationMinutes: 9 }
      },
      { type: "lock-value", commandId: "lock", segmentId: "segment_before:item_2" }
    ] as const;
    for (const command of commands) {
      const workspace = workspaceFromDocument(document());
      const before = structuredClone(workspace);
      const result = executeWorkspaceCommand(workspace, command);
      expect(result.applied).toBe(true);
      expect(result.patches.length).toBeGreaterThan(0);
      expect(result.inversePatches.length).toBeGreaterThan(0);
      expect(validateWorkspaceInvariants(result.next)).toEqual([]);
      const undone = undoWorkspace(result.next, recordCommand(createWorkspaceHistory(), result));
      expect(undone.workspace).toEqual(before);
    }
    const lockedWorkspace = workspaceFromDocument(document());
    lockedWorkspace.transportSegmentsById["segment_before:item_2"]!.locked = true;
    lockedWorkspace.transportSegmentsById["segment_before:item_2"]!.origin = "manual_locked";
    const unlocked = executeWorkspaceCommand(lockedWorkspace, {
      type: "unlock-value",
      commandId: "unlock",
      segmentId: "segment_before:item_2"
    });
    expect(unlocked.applied).toBe(true);
    expect(
      undoWorkspace(unlocked.next, recordCommand(createWorkspaceHistory(), unlocked)).workspace
    ).toEqual(lockedWorkspace);
  });

  it("clears redo after a new command and keeps candidate sources exportable", () => {
    const workspace = workspaceFromDocument(document());
    const first = executeWorkspaceCommand(workspace, {
      type: "update-item-field",
      commandId: "first",
      itemId: "item_1",
      field: "notes",
      value: "First"
    });
    const undone = undoWorkspace(first.next, recordCommand(createWorkspaceHistory(), first));
    const second = executeWorkspaceCommand(undone.workspace, {
      type: "schedule-candidate",
      commandId: "schedule",
      candidateId: "candidate_1",
      dayId: "day_1",
      index: 1,
      newItemId: "item_candidate"
    });
    const history = recordCommand(undone.history, second);
    expect(history.redo).toEqual([]);
    expect(selectTotalBudget(second.next)).toMatchObject({ total: 15 });
    const exported = exportTripSpec({
      workspace: second.next,
      baseDocument: document(),
      changed: true
    });
    expect(exported.status).toBe("exportable");
    expect(exported.document?.candidate_items?.[0]?.sources?.[0]?.id).toBe("source_candidate");
    expect(
      exported.document?.days[0]?.items.find((item) => item.id === "item_candidate")?.sources
    ).toBeUndefined();
  });
});

function document(): TripSpecDocument {
  return {
    schema_version: "1.1.0",
    trip: {
      id: "trip",
      title: "Trip",
      start_date: "2026-08-01",
      end_date: "2026-08-02",
      default_currency: "CNY"
    },
    places: [
      { id: "place_a", name: "A" },
      { id: "place_b", name: "B" }
    ],
    days: [
      {
        id: "day_1",
        date: "2026-08-01",
        start_place_id: "place_a",
        items: [
          {
            id: "item_1",
            type: "other",
            title: "One",
            place_id: "place_a",
            time: { precision: "unscheduled" },
            expenses: [
              {
                id: "expense_item_1",
                category: "other",
                money: { amount: 10, currency: "CNY", per: "total" }
              }
            ]
          },
          {
            id: "item_2",
            type: "other",
            title: "Two",
            place_id: "place_b",
            time: { precision: "unscheduled" },
            transport_from_previous: {
              mode: "walk",
              from_place_id: "place_a",
              to_place_id: "place_b"
            }
          }
        ]
      },
      { id: "day_2", date: "2026-08-02", items: [] }
    ],
    candidate_items: [
      {
        id: "candidate_1",
        title: "Candidate",
        priority: "want",
        place_id: "place_b",
        estimated_expense: {
          id: "expense_candidate",
          category: "other",
          money: { amount: 5, currency: "CNY", per: "total" }
        },
        sources: [{ id: "source_candidate", platform: "other", title: "Candidate source" }]
      }
    ]
  };
}
