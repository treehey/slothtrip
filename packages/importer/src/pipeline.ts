import { createRepairPrompt } from "@slothtrip/prompts";
import { createTripIssue, prepareWorkspaceCandidate, stableFingerprint } from "@slothtrip/core";
import { isJsonCompatible, type TripSpecDocument } from "@slothtrip/schema";
import { isRecord } from "./document.js";
import { checkByteLimit, checkDocumentLimits } from "./limits.js";
import { migrateAndNormalize } from "./normalize.js";
import { decodeAndParse } from "./parse.js";
import { validateSchema } from "./schema-validation.js";
import { createImportSummary } from "./summary.js";
import type {
  DetectedFormat,
  ImportPreview,
  ImportRequest,
  ImportSourceMeta,
  RepairAction,
  TripIssue
} from "./types.js";

type SupportedSchemaVersion = "1.0.0" | "1.1.0";

export async function runImport(request: ImportRequest): Promise<ImportPreview> {
  const source = sourceMeta(request);
  const previewId = createPreviewId(request);
  const byteIssues = checkByteLimit(request.bytes.byteLength);
  if (byteIssues.length > 0) {
    return blockedPreview(previewId, source, byteIssues);
  }

  const parsed = decodeAndParse(request);
  if (parsed.value === undefined || parsed.issues.length > 0) {
    return blockedPreview(previewId, source, parsed.issues, parsed.detectedFormat);
  }

  const originalDocument = parsed.value;
  const limitIssues = checkDocumentLimits(originalDocument);
  if (limitIssues.length > 0) {
    return blockedPreview(
      previewId,
      source,
      limitIssues,
      parsed.detectedFormat,
      undefined,
      originalDocument
    );
  }
  if (!isRecord(originalDocument) || !isJsonCompatible(originalDocument)) {
    const issue = createTripIssue({
      code: "ROOT_NOT_JSON_OBJECT",
      severity: "fatal",
      stage: "parse",
      messageKey: "import.parse.rootNotJsonObject",
      documentPath: "/"
    });
    return blockedPreview(
      previewId,
      source,
      [issue],
      parsed.detectedFormat,
      undefined,
      originalDocument
    );
  }

  const schemaVersion =
    typeof originalDocument["schema_version"] === "string"
      ? originalDocument["schema_version"]
      : undefined;
  if (!isSupportedSchemaVersion(schemaVersion)) {
    const issue = createTripIssue({
      code: schemaVersion === undefined ? "SCHEMA_VERSION_MISSING" : "SCHEMA_VERSION_UNSUPPORTED",
      severity: "fatal",
      stage: "schema",
      messageKey:
        schemaVersion === undefined
          ? "import.schema.versionMissing"
          : "import.schema.versionUnsupported",
      documentPath: "/schema_version",
      ...(schemaVersion === undefined ? {} : { params: { schemaVersion } })
    });
    return blockedPreview(
      previewId,
      source,
      [issue],
      parsed.detectedFormat,
      schemaVersion,
      originalDocument
    );
  }
  if (!isRecord(originalDocument["trip"])) {
    const issue = createTripIssue({
      code: "TRIP_ROOT_MISSING",
      severity: "fatal",
      stage: "schema",
      messageKey: "import.schema.tripRootMissing",
      documentPath: "/trip"
    });
    return blockedPreview(
      previewId,
      source,
      [issue],
      parsed.detectedFormat,
      schemaVersion,
      originalDocument
    );
  }

  const initialSchema = validateSchema(originalDocument, schemaVersion);
  const normalized = migrateAndNormalize(originalDocument, schemaVersion);
  const finalSchema = validateSchema(normalized.document);
  const schemaIssues = reconcileSchemaIssues(initialSchema.issues, finalSchema.issues);

  const recoverableSchemaCandidate =
    !finalSchema.valid && finalSchema.issues.every(isRecoverablePreviewSchemaIssue)
      ? asPreviewCandidate(normalized.document)
      : undefined;

  if (!finalSchema.valid && recoverableSchemaCandidate === undefined) {
    const issues = deduplicateIssues([...schemaIssues, ...normalized.issues]);
    return blockedPreview(
      previewId,
      source,
      issues,
      parsed.detectedFormat,
      schemaVersion,
      originalDocument,
      normalized.repairs
    );
  }

  const normalizedDocument = finalSchema.document ?? recoverableSchemaCandidate;
  if (normalizedDocument === undefined) {
    throw new Error("A validated import candidate was not available.");
  }
  const prepared = prepareWorkspaceCandidate(normalizedDocument);
  const issues = deduplicateIssues([...schemaIssues, ...normalized.issues, ...prepared.issues]);
  if (prepared.candidate === undefined) {
    return blockedPreview(
      previewId,
      source,
      issues,
      parsed.detectedFormat,
      schemaVersion,
      originalDocument,
      normalized.repairs
    );
  }
  const status =
    issues.some((issue) => issue.status === "open") || normalized.repairs.length > 0
      ? "recovered"
      : "conformant";
  const summary = createImportSummary(prepared.candidate, issues, normalized.repairs);
  const repairPrompt =
    status === "recovered" ? createRepairPrompt(createSafeIssueSummary(issues)) : undefined;

  return {
    id: previewId,
    source,
    status,
    detectedFormat: parsed.detectedFormat,
    schemaVersion,
    originalDocument,
    normalizedCandidate: prepared.candidate,
    issues,
    repairs: normalized.repairs,
    summary,
    ...(repairPrompt === undefined ? {} : { repairPrompt })
  };
}

function isSupportedSchemaVersion(value: string | undefined): value is SupportedSchemaVersion {
  return value === "1.0.0" || value === "1.1.0";
}

function blockedPreview(
  id: string,
  source: ImportSourceMeta,
  issues: TripIssue[],
  detectedFormat?: DetectedFormat,
  schemaVersion?: string,
  originalDocument?: unknown,
  repairs: RepairAction[] = []
): ImportPreview {
  return {
    id,
    source,
    status: "blocked",
    ...(detectedFormat === undefined ? {} : { detectedFormat }),
    ...(schemaVersion === undefined ? {} : { schemaVersion }),
    ...(originalDocument === undefined ? {} : { originalDocument }),
    issues,
    repairs,
    summary: createImportSummary(undefined, issues, repairs),
    repairPrompt: createRepairPrompt(createSafeIssueSummary(issues))
  };
}

function reconcileSchemaIssues(
  original: readonly TripIssue[],
  remaining: readonly TripIssue[]
): TripIssue[] {
  const remainingFingerprints = new Set(remaining.map((issue) => issue.fingerprint));
  const resolved = original.map((issue) =>
    remainingFingerprints.has(issue.fingerprint) ? issue : { ...issue, status: "resolved" as const }
  );
  return deduplicateIssues([...resolved, ...remaining]);
}

function deduplicateIssues(issues: readonly TripIssue[]): TripIssue[] {
  const byFingerprint = new Map<string, TripIssue>();
  for (const issue of issues) {
    const existing = byFingerprint.get(issue.fingerprint);
    if (existing === undefined || (existing.status === "resolved" && issue.status === "open")) {
      byFingerprint.set(issue.fingerprint, issue);
    }
  }
  return [...byFingerprint.values()];
}

function createSafeIssueSummary(issues: readonly TripIssue[]): string {
  return JSON.stringify(
    issues
      .filter((issue) => issue.status === "open")
      .map((issue) => ({
        code: issue.code,
        severity: issue.severity,
        stage: issue.stage,
        messageKey: issue.messageKey,
        ...(issue.documentPath === undefined ? {} : { documentPath: issue.documentPath }),
        ...(issue.params === undefined ? {} : { params: issue.params })
      })),
    undefined,
    2
  );
}

function sourceMeta(request: ImportRequest): ImportSourceMeta {
  return {
    fileName: request.fileName,
    ...(request.mediaType === undefined ? {} : { mediaType: request.mediaType }),
    byteLength: request.bytes.byteLength
  };
}

function createPreviewId(request: ImportRequest): string {
  const sample = [...request.bytes.slice(0, 64), ...request.bytes.slice(-64)].join(",");
  return `preview_${stableFingerprint([
    request.fileName,
    request.bytes.byteLength.toString(),
    sample
  ]).slice(3)}`;
}

function isRecoverablePreviewSchemaIssue(issue: TripIssue): boolean {
  return issue.code === "SCHEMA_MINITEMS" && issue.documentPath === "/days";
}

function asPreviewCandidate(value: unknown): TripSpecDocument | undefined {
  if (!isRecord(value) || value["schema_version"] !== "1.1.0") {
    return undefined;
  }
  if (
    !isRecord(value["trip"]) ||
    !Array.isArray(value["places"]) ||
    !Array.isArray(value["days"])
  ) {
    return undefined;
  }
  return value as unknown as TripSpecDocument;
}
