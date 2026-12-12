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
  const commandId = intent.type + ":" + crypto.randomUUID();
  function commandFor(): WorkspaceCommand | undefined {
    switch (intent.type) {
      case "confirm-place-match":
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
  return {
    workspace: result.next,
    history: recordCommand(history, result),
    affectedEntityIds: result.affectedEntityIds,
    selectedItemId:
      command.type === "schedule-candidate"
        ? command.newItemId
        : "itemId" in command
          ? command.itemId
          : undefined
  };
}
