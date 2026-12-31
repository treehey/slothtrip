import {
  executeWorkspaceCommand,
  recordCommand,
  redoWorkspace,
  undoWorkspace,
  type WorkspaceCommand,
  type WorkspaceDocument
} from "@slothtrip/core";
import type { StudioIntent, StudioState } from "./contracts.js";

export function edit(
  domain: WorkspaceDocument,
  history: StudioState["history"],
  intent: StudioIntent
) {
  if (intent.type === "undo" || intent.type === "redo") {
    const result = (intent.type === "undo" ? undoWorkspace : redoWorkspace)(domain, history);
    return result.applied
      ? { ...result, affectedEntityIds: [] as string[], selectedItemId: undefined }
      : undefined;
  }
  const commandId =
    intent.type +
    ":" +
    (intent.type === "update-item-field" && intent.editId
      ? [intent.itemId, intent.field, intent.editId].join("/")
      : crypto.randomUUID());
  function commandFor(): WorkspaceCommand | undefined {
    switch (intent.type) {
      case "append-day":
        return { type: intent.type, commandId, newDayId: "day_" + crypto.randomUUID() };
      case "add-place":
        return {
          ...intent,
          commandId,
          newPlaceId: "place_" + crypto.randomUUID(),
          newId: (intent.target ? "item_" : "candidate_") + crypto.randomUUID()
        };
      case "confirm-place-match":
      case "apply-road-legs":
      case "update-item-time":
      case "update-item-field":
      case "update-item-booking":
      case "update-item-sources":
      case "update-expense":
      case "update-trip-budget-target":
        return { ...intent, commandId };
      case "reorder-item":
        return {
          type: intent.type,
          commandId,
          itemId: intent.itemId,
          dayId: domain.itemsById[intent.itemId]?.dayId ?? "",
          toIndex: intent.targetIndex
        };
      case "move-item":
        return { ...intent, type: "move-item-to-day", commandId };
      case "schedule-candidate":
        return {
          type: intent.type,
          commandId,
          candidateId: intent.candidateId,
          ...(intent.replaceItemId
            ? {
                replace: {
                  itemId: intent.replaceItemId,
                  newCandidateId: "candidate_" + crypto.randomUUID()
                }
              }
            : {}),
          dayId: intent.targetDayId,
          index: intent.targetIndex,
          newItemId: "item_" + crypto.randomUUID()
        };
      case "return-item-to-candidates":
        return {
          type: "return-item-to-candidate-pool",
          itemId: intent.itemId,
          commandId,
          newCandidateId: "candidate_" + crypto.randomUUID()
        };
    }
  }
  const command = commandFor();
  if (!command) return undefined;
  const result = executeWorkspaceCommand(domain, command);
  if (!result.applied) return undefined;
  // One field focus is a single undo step even though each keystroke is autosaved.
  const previous = history.undo.at(-1);
  const grouped =
    previous?.commandId === commandId &&
    intent.type === "update-item-field" &&
    history.redo.length === 0;
  const nextHistory = grouped
    ? recordCommand(
        { ...history, undo: history.undo.slice(0, -1) },
        { ...result, inversePatches: previous.inversePatches }
      )
    : recordCommand(history, result);
  return {
    workspace: result.next,
    history: nextHistory,
    affectedEntityIds: result.affectedEntityIds,
    selectedItemId:
      command.type === "add-place" && command.target
        ? command.newId
        : command.type === "schedule-candidate"
          ? command.newItemId
          : "itemId" in command
            ? command.itemId
            : undefined
  };
}
