import type { Source } from "@slothtrip/schema";
import type { WorkspaceDocument } from "./workspace.js";

/** All file-level object identities currently present in a Workspace. */
export function collectWorkspaceStableIds(workspace: WorkspaceDocument): string[] {
  const ids = [
    ...(workspace.meta.documentId === undefined ? [] : [workspace.meta.documentId]),
    workspace.trip.id,
    ...Object.values(workspace.travelersById).map((value) => value.id),
    ...Object.values(workspace.placesById).map((value) => value.id),
    ...Object.values(workspace.daysById).map((value) => value.id),
    ...Object.values(workspace.itemsById).map((value) => value.id),
    ...Object.values(workspace.candidatesById).map((value) => value.id),
    ...Object.values(workspace.alternativeGroupsById).map((value) => value.id),
    ...Object.values(workspace.expensesById).map((value) => value.id)
  ];

  for (const place of Object.values(workspace.placesById)) addSourceIds(ids, place.sources);
  for (const item of Object.values(workspace.itemsById)) addSourceIds(ids, item.sources);
  for (const candidate of Object.values(workspace.candidatesById)) {
    addSourceIds(ids, candidate.sources);
  }
  for (const group of Object.values(workspace.alternativeGroupsById)) {
    ids.push(...group.options.map((option) => option.id));
  }
  return ids;
}

export function workspaceHasStableId(workspace: WorkspaceDocument, id: string): boolean {
  return collectWorkspaceStableIds(workspace).includes(id);
}

function addSourceIds(ids: string[], sources: readonly Source[] | undefined): void {
  for (const source of sources ?? []) ids.push(source.id);
}
