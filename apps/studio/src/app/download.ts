import { exportTripSpec, mapWorkspaceToTripSpec, type ExportResult } from "@slothtrip/core";
import type { WorkspaceRecord } from "@slothtrip/storage";
export type Download = (name: string, json: string) => void | Promise<void>;

export function prepareDownload(record: WorkspaceRecord): ExportResult {
  const mapped = mapWorkspaceToTripSpec(record.domain);
  if (!mapped.document) return { status: "blocked", issues: mapped.issues };
  return exportTripSpec({
    workspace: record.domain,
    baseDocument: mapped.document,
    changed: record.dirty
  });
}

export const browserDownload: Download = (name, json) => {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
};
