import { createTripIssue, type TripIssue, type WorkspaceDocument } from "@slothtrip/core";
import {
  DEFAULT_SNAPSHOT_RETENTION,
  type SnapshotRecord,
  type StorageCleanupResult,
  type StorageError,
  type StorageMutationStage,
  type StorageOperation,
  type StorageOptions,
  type StorageRepositories,
  type StorageResult,
  type WorkspaceRecord
} from "./types.js";

export abstract class BaseStorage implements StorageRepositories {
  abstract readonly workspaces: StorageRepositories["workspaces"];
  abstract readonly snapshots: StorageRepositories["snapshots"];
  abstract readonly importPreviews: StorageRepositories["importPreviews"];
  abstract readonly providerCache: StorageRepositories["providerCache"];
  abstract readonly settings: StorageRepositories["settings"];
  protected readonly now: () => Date;
  protected readonly snapshotRetention: number;
  protected readonly failureInjector?: (stage: StorageMutationStage) => void;
  protected readonly operationFailureInjector?: (
    operation: StorageOperation
  ) => void | Promise<void>;
  protected readonly failoverSnapshotFailureInjector?: () => void;
  protected readonly failoverSnapshotObserver?: () => void | Promise<void>;
  private snapshotSequence = 0;
  protected constructor(options: StorageOptions = {}) {
    this.now = options.now ?? (() => new Date());
    this.snapshotRetention = options.snapshotRetention ?? DEFAULT_SNAPSHOT_RETENTION;
    this.failureInjector = options.failureInjector;
    this.operationFailureInjector = options.operationFailureInjector;
    this.failoverSnapshotFailureInjector = options.failoverSnapshotFailureInjector;
    this.failoverSnapshotObserver = options.failoverSnapshotObserver;
  }
  abstract clearWorkspace(id: string): Promise<StorageResult<void>>;
  abstract cleanup(now?: Date): Promise<StorageResult<StorageCleanupResult>>;
  abstract close(): void;
  protected fail(stage: StorageMutationStage): void {
    this.failureInjector?.(stage);
  }
  protected async failOperation(operation: StorageOperation): Promise<void> {
    await this.operationFailureInjector?.(operation);
  }
  protected failFailoverSnapshot(): void {
    this.failoverSnapshotFailureInjector?.();
  }
  protected async observeFailoverSnapshot(): Promise<void> {
    await this.failoverSnapshotObserver?.();
  }
  protected createWorkspace(
    id: string,
    domain: WorkspaceDocument,
    existing?: WorkspaceRecord
  ): WorkspaceRecord {
    return {
      id,
      documentId: domain.meta.documentId ?? existing?.documentId ?? id,
      schemaVersion: "1.1.0",
      baseRevision: domain.meta.revision ?? existing?.baseRevision ?? 0,
      dirty: false,
      updatedAt: this.now().toISOString(),
      domain: clone(domain),
      ignoredIssueFingerprints: clone(existing?.ignoredIssueFingerprints ?? [])
    };
  }
  protected createSnapshot(
    workspace: WorkspaceRecord,
    kind: SnapshotRecord["kind"]
  ): SnapshotRecord {
    const createdAt = this.now().toISOString();
    this.snapshotSequence += 1;
    return {
      id: `snapshot:${workspace.id}:${createdAt}:${this.snapshotSequence}`,
      workspaceId: workspace.id,
      kind,
      createdAt,
      domain: clone(workspace.domain)
    };
  }
  protected createImportSnapshot(workspace: WorkspaceRecord): SnapshotRecord {
    return this.createSnapshot(workspace, "before_import");
  }
}

export class StorageException extends Error {
  constructor(
    readonly kind: StorageError["kind"],
    readonly operation: StorageOperation,
    message: string
  ) {
    super(message);
  }
}
export function asStorageError(operation: StorageOperation, error: unknown): StorageError {
  if (error instanceof StorageException)
    return { kind: error.kind, operation: error.operation, message: error.message };
  const name = error instanceof Error ? error.name : "";
  return {
    kind:
      name === "QuotaExceededError"
        ? "quota"
        : ["DatabaseClosedError", "InvalidStateError", "MissingAPIError"].includes(name)
          ? "unavailable"
          : "operation",
    operation,
    message: error instanceof Error ? error.message : "Storage operation failed."
  };
}
/** Maps a storage failure into the existing consumable Issue contract without UI dependencies. */
export function storageErrorToIssue(error: StorageError): TripIssue {
  const operation = error.operation.toUpperCase().replaceAll(".", "_");
  return createTripIssue({
    code: `STORAGE_${operation}_${error.kind.toUpperCase()}`,
    severity: "error",
    stage: "semantic",
    messageKey: "storage.persistence.failed",
    params: { operation: error.operation, kind: error.kind }
  });
}
export function ok<T>(value: T): StorageResult<T> {
  return { ok: true, value };
}
export function err(
  kind: StorageError["kind"],
  operation: StorageOperation,
  message: string
): StorageResult<never> {
  return { ok: false, error: { kind, operation, message } };
}
export function clone<T>(value: T): T {
  return structuredClone(value);
}
export function cloneOptional<T>(value: T | undefined): T | undefined {
  return value === undefined ? undefined : clone(value);
}
export function cacheId(providerId: string, requestFingerprint: string): string {
  return `${providerId}:${requestFingerprint}`;
}
export function sanitizeStoredImportPreview<
  T extends { originalText?: string; originalTextTruncated?: boolean }
>(preview: T, maximumBytes: number): T {
  if (preview.originalText === undefined) return clone(preview);
  const encoder = new TextEncoder();
  if (encoder.encode(preview.originalText).byteLength <= maximumBytes) return clone(preview);
  const characters = Array.from(preview.originalText);
  let low = 0;
  let high = characters.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (encoder.encode(characters.slice(0, middle).join("")).byteLength <= maximumBytes)
      low = middle;
    else high = middle - 1;
  }
  return {
    ...clone(preview),
    originalText: characters.slice(0, low).join(""),
    originalTextTruncated: true
  };
}
/** Canonical UTC timestamps make Dexie indexed comparisons agree with in-memory Date parsing. */
export function normalizeTimestamp(value: string): string {
  const milliseconds = Date.parse(value);
  if (Number.isNaN(milliseconds)) throw new Error(`Invalid indexed timestamp: ${value}`);
  return new Date(milliseconds).toISOString();
}
export function normalizeTimestampFields<T>(value: T, fields: readonly string[]): T {
  const normalized = clone(value) as Record<string, unknown>;
  for (const field of fields) {
    const timestamp = normalized[field];
    if (typeof timestamp !== "string") throw new Error(`Invalid indexed timestamp: ${field}`);
    normalized[field] = normalizeTimestamp(timestamp);
  }
  return normalized as T;
}
export function normalizeTimestampFieldsInPlace(
  value: Record<string, unknown>,
  fields: readonly string[]
): void {
  for (const field of fields) {
    const timestamp = value[field];
    if (typeof timestamp !== "string") throw new Error(`Invalid indexed timestamp: ${field}`);
    value[field] = normalizeTimestamp(timestamp);
  }
}
export function validateImportPreviewSaveInput(value: unknown): void {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new StorageException("operation", "preview.save", "Preview input must be an object.");
  const preview = value as Record<string, unknown>;
  if (!["blocked", "recovered", "conformant"].includes(preview["status"] as string))
    throw new StorageException(
      "operation",
      "preview.save",
      "Only blocked, recovered, or conformant previews may be saved."
    );
  if (
    !Array.isArray(preview["repairs"]) ||
    preview["repairs"].some(
      (repair) =>
        typeof repair !== "object" ||
        repair === null ||
        typeof (repair as Record<string, unknown>)["id"] !== "string"
    )
  )
    throw new StorageException("operation", "preview.save", "Preview repairs require string ids.");
}
export function validateImportCommitDecision(
  preview: { status: string; repairs: readonly { id: string }[]; issues: readonly TripIssue[] },
  decision: { acceptedRepairIds: readonly string[]; confirmedIssueIds: readonly string[] }
): void {
  if (!Array.isArray(decision.acceptedRepairIds) || !Array.isArray(decision.confirmedIssueIds))
    throw new StorageException(
      "invalid-preview",
      "workspace.commitImport",
      "Commit decision requires accepted repairs and confirmed issues."
    );
  const expectedRepairs = preview.repairs.map((repair) => repair.id);
  const expectedIssues = preview.issues
    .filter((issue) => issue.status === "open")
    .map((issue) => issue.id);
  if (preview.status === "conformant" && (expectedRepairs.length > 0 || expectedIssues.length > 0))
    throw new StorageException(
      "invalid-preview",
      "workspace.commitImport",
      "Conformant preview has unresolved input."
    );
  assertExactIds(
    decision.acceptedRepairIds,
    preview.status === "recovered" ? expectedRepairs : [],
    "repair"
  );
  assertExactIds(
    decision.confirmedIssueIds,
    preview.status === "recovered" ? expectedIssues : [],
    "issue"
  );
}
function assertExactIds(
  actual: readonly string[],
  expected: readonly string[],
  label: string
): void {
  if (
    actual.length !== new Set(actual).size ||
    expected.length !== new Set(expected).size ||
    actual.length !== expected.length ||
    actual.some((id) => !expected.includes(id))
  )
    throw new StorageException(
      "invalid-preview",
      "workspace.commitImport",
      `Commit decision must exactly confirm preview ${label} ids.`
    );
}
