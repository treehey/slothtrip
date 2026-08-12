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

/** @internal Deterministic values captured while a durable mutation is applied. */
export interface StorageMutationTrace {
  readonly timestamps: string[];
  readonly snapshots: Array<{ id: string; createdAt: string }>;
}

interface ActiveMutationTrace {
  readonly mode: "capture" | "replay";
  readonly trace: StorageMutationTrace;
  timestampIndex: number;
  snapshotIndex: number;
}

/** Locale-independent UTF-16 order: unlike localeCompare(), unequal opaque IDs never tie. */
function compareCodeUnits(left: string, right: string): number {
  return left === right ? 0 : left < right ? -1 : 1;
}

/** Orders oldest first; trimming removes from the front and therefore retains the newest, highest-id tie. */
export function compareSnapshotsForRetention(left: SnapshotRecord, right: SnapshotRecord): number {
  return compareCodeUnits(left.createdAt, right.createdAt) || compareCodeUnits(left.id, right.id);
}

/** Public snapshot lists expose the same total order, newest first, that retention keeps. */
export function compareSnapshotsNewestFirst(left: SnapshotRecord, right: SnapshotRecord): number {
  return compareSnapshotsForRetention(right, left);
}

function normalizeSnapshotRetention(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_SNAPSHOT_RETENTION;
  return Math.max(1, Math.floor(value));
}

function defaultSnapshotId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") return globalThis.crypto.randomUUID();
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
    bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error("Secure random UUID generation is unavailable.");
}

export abstract class BaseStorage implements StorageRepositories {
  abstract readonly workspaces: StorageRepositories["workspaces"];
  abstract readonly snapshots: StorageRepositories["snapshots"];
  abstract readonly importPreviews: StorageRepositories["importPreviews"];
  abstract readonly providerCache: StorageRepositories["providerCache"];
  abstract readonly settings: StorageRepositories["settings"];
  protected readonly now: () => Date;
  private readonly snapshotIdFactory: () => string;
  protected readonly snapshotRetention: number;
  protected readonly failureInjector?: (stage: StorageMutationStage) => void | Promise<void>;
  protected readonly operationFailureInjector?: (
    operation: StorageOperation
  ) => void | Promise<void>;
  protected readonly failoverSnapshotFailureInjector?: () => void;
  protected readonly failoverSnapshotObserver?: () => void | Promise<void>;
  private activeMutationTrace: ActiveMutationTrace | undefined;
  protected constructor(options: StorageOptions = {}) {
    const clock = options.now ?? (() => new Date());
    this.now = () => this.nextMutationTimestamp(clock);
    this.snapshotIdFactory = options.snapshotIdFactory ?? defaultSnapshotId;
    this.snapshotRetention = normalizeSnapshotRetention(options.snapshotRetention);
    this.failureInjector = options.failureInjector;
    this.operationFailureInjector = options.operationFailureInjector;
    this.failoverSnapshotFailureInjector = options.failoverSnapshotFailureInjector;
    this.failoverSnapshotObserver = options.failoverSnapshotObserver;
  }
  abstract clearWorkspace(id: string): Promise<StorageResult<void>>;
  abstract cleanup(now?: Date): Promise<StorageResult<StorageCleanupResult>>;
  abstract close(): void;

  /** @internal Captures generated values so an exact shadow can replay a durable mutation. */
  async captureMutationTrace<T>(
    operation: StorageOperation,
    action: () => Promise<StorageResult<T>>
  ): Promise<{ result: StorageResult<T>; trace: StorageMutationTrace }> {
    const trace: StorageMutationTrace = { timestamps: [], snapshots: [] };
    return { result: await this.withMutationTrace(operation, "capture", trace, action), trace };
  }

  /** @internal Replays generated values from a preceding durable mutation on the warm shadow. */
  async replayMutationTrace<T>(
    operation: StorageOperation,
    trace: StorageMutationTrace,
    action: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    return this.withMutationTrace(operation, "replay", trace, action);
  }
  protected fail(stage: StorageMutationStage): void | Promise<void> {
    return this.failureInjector?.(stage);
  }
  protected failOperation(operation: StorageOperation): void | Promise<void> {
    return this.operationFailureInjector?.(operation);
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
    const active = this.activeMutationTrace;
    if (active?.mode === "replay") {
      const captured = active.trace.snapshots[active.snapshotIndex++];
      if (captured === undefined) throw new Error("Mutation trace is missing a snapshot value.");
      const createdAt = this.now().toISOString();
      if (createdAt !== captured.createdAt)
        throw new Error("Mutation trace snapshot timestamp does not match the captured value.");
      return {
        id: captured.id,
        workspaceId: workspace.id,
        kind,
        createdAt,
        domain: clone(workspace.domain)
      };
    }
    const createdAt = this.now().toISOString();
    const snapshot = {
      id: `snapshot:${workspace.id}:${this.snapshotIdFactory()}`,
      workspaceId: workspace.id,
      kind,
      createdAt,
      domain: clone(workspace.domain)
    };
    if (active?.mode === "capture") active.trace.snapshots.push({ id: snapshot.id, createdAt });
    return snapshot;
  }
  protected createImportSnapshot(workspace: WorkspaceRecord): SnapshotRecord {
    return this.createSnapshot(workspace, "before_import");
  }

  private nextMutationTimestamp(clock: () => Date): Date {
    const active = this.activeMutationTrace;
    if (active?.mode === "replay") {
      const timestamp = active.trace.timestamps[active.timestampIndex++];
      if (timestamp === undefined) throw new Error("Mutation trace is missing a timestamp value.");
      return new Date(timestamp);
    }
    const value = clock();
    if (active?.mode === "capture") active.trace.timestamps.push(value.toISOString());
    return value;
  }

  private async withMutationTrace<T>(
    operation: StorageOperation,
    mode: ActiveMutationTrace["mode"],
    trace: StorageMutationTrace,
    action: () => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    try {
      if (this.activeMutationTrace !== undefined)
        throw new Error("Mutation trace cannot be nested.");
      this.activeMutationTrace = { mode, trace, timestampIndex: 0, snapshotIndex: 0 };
      const result = await action();
      if (
        result.ok &&
        mode === "replay" &&
        (this.activeMutationTrace.timestampIndex !== trace.timestamps.length ||
          this.activeMutationTrace.snapshotIndex !== trace.snapshots.length)
      )
        throw new Error("Mutation trace was not fully consumed.");
      return result;
    } catch (error) {
      return { ok: false, error: asStorageError(operation, error) };
    } finally {
      this.activeMutationTrace = undefined;
    }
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
  return JSON.stringify([providerId, requestFingerprint]);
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
