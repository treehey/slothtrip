import { createTripSpecValidator, type TripSpecDocument } from "@slothtrip/schema";
import { validateWorkspaceInvariants } from "./invariants.js";
import { createTripIssue, type TripIssue } from "./issues.js";
import { validateTripSpecSemantics } from "./semantic.js";
import { mapWorkspaceToTripSpec, type WorkspaceDocument } from "./workspace.js";

export interface ExportRequest {
  workspace: WorkspaceDocument;
  baseDocument: TripSpecDocument;
  changed: boolean;
  now?: () => string;
}
export interface ExportResult {
  status: "blocked" | "exportable";
  document?: TripSpecDocument;
  json?: string;
  revision?: number;
  issues: TripIssue[];
}

export function exportTripSpec(request: ExportRequest): ExportResult {
  const invariantIssues = validateWorkspaceInvariants(request.workspace);
  if (invariantIssues.length > 0) return { status: "blocked", issues: invariantIssues };
  const mapped = mapWorkspaceToTripSpec(request.workspace);
  if (mapped.document === undefined) return { status: "blocked", issues: mapped.issues };
  const document = mapped.document;
  let finalized: TripSpecDocument;
  let revision: number | undefined;
  try {
    revision = request.changed
      ? (request.baseDocument.revision ?? 1) + 1
      : (request.baseDocument.revision ?? document.revision);
    finalized = {
      ...document,
      ...(revision === undefined ? {} : { revision }),
      ...(request.changed
        ? { updated_at: (request.now ?? (() => new Date().toISOString()))() }
        : {})
    };
  } catch (error) {
    return blockedExportFailure("EXPORT_FINALIZATION_FAILED", "export.finalization.failed", error);
  }
  const validation = createTripSpecValidator();
  if (!validation(finalized))
    return {
      status: "blocked",
      issues: (validation.errors ?? []).map((error) =>
        createTripIssue({
          code: `SCHEMA_${error.keyword.toUpperCase()}`,
          severity: "error",
          stage: "schema",
          messageKey: "export.schema.invalid",
          documentPath: error.instancePath || "/"
        })
      )
    };
  const semanticIssues = validateTripSpecSemantics(finalized);
  if (semanticIssues.some((issue) => issue.severity === "error" || issue.severity === "fatal"))
    return { status: "blocked", issues: semanticIssues };
  let json: string;
  try {
    const serialized = JSON.stringify(finalized, undefined, 2);
    if (serialized === undefined) throw new Error("JSON serialization returned undefined.");
    json = `${serialized}\n`;
  } catch (error) {
    return blockedExportFailure(
      "EXPORT_SERIALIZATION_FAILED",
      "export.serialization.failed",
      error
    );
  }
  return {
    status: "exportable",
    document: finalized,
    json,
    ...(revision === undefined ? {} : { revision }),
    issues: semanticIssues
  };
}

function blockedExportFailure(code: string, messageKey: string, error: unknown): ExportResult {
  return {
    status: "blocked",
    issues: [
      createTripIssue({
        code,
        severity: "error",
        stage: "semantic",
        messageKey,
        params: { reason: error instanceof Error ? error.message : "unknown" }
      })
    ]
  };
}
