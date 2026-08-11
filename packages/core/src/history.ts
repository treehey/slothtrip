import { applyPatches, type Patch } from "immer";
import type { WorkspaceDocument } from "./workspace.js";
import type { CommandResult } from "./commands.js";

export interface HistoryEntry {
  commandId: string;
  patches: Patch[];
  inversePatches: Patch[];
  affectedEntityIds: string[];
}

export interface WorkspaceHistory {
  undo: HistoryEntry[];
  redo: HistoryEntry[];
  limit: number;
}

export function createWorkspaceHistory(limit = 100): WorkspaceHistory {
  return { undo: [], redo: [], limit };
}

export function recordCommand(history: WorkspaceHistory, result: CommandResult): WorkspaceHistory {
  if (!result.applied) return history;
  const entry: HistoryEntry = {
    commandId: result.commandId,
    patches: result.patches,
    inversePatches: result.inversePatches,
    affectedEntityIds: result.affectedEntityIds
  };
  return { undo: [...history.undo, entry].slice(-history.limit), redo: [], limit: history.limit };
}

export function undoWorkspace(
  workspace: WorkspaceDocument,
  history: WorkspaceHistory
): { workspace: WorkspaceDocument; history: WorkspaceHistory; applied: boolean } {
  const entry = history.undo.at(-1);
  if (entry === undefined) return { workspace, history, applied: false };
  return {
    workspace: applyPatches(workspace, entry.inversePatches),
    history: { ...history, undo: history.undo.slice(0, -1), redo: [...history.redo, entry] },
    applied: true
  };
}

export function redoWorkspace(
  workspace: WorkspaceDocument,
  history: WorkspaceHistory
): { workspace: WorkspaceDocument; history: WorkspaceHistory; applied: boolean } {
  const entry = history.redo.at(-1);
  if (entry === undefined) return { workspace, history, applied: false };
  return {
    workspace: applyPatches(workspace, entry.patches),
    history: {
      ...history,
      undo: [...history.undo, entry].slice(-history.limit),
      redo: history.redo.slice(0, -1)
    },
    applied: true
  };
}
