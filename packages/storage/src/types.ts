import type { TripIssue, WorkspaceDocument } from "@slothtrip/core";

export const STORAGE_IMPLEMENTATION_MILESTONE = "M3" as const;
export const STORAGE_SCHEMA_VERSION = 6;
export const AUTOSAVE_DEBOUNCE_MS = 750;
export const DEFAULT_IMPORT_PREVIEW_TTL_MS = 24 * 60 * 60 * 1_000;
export const DEFAULT_PROVIDER_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1_000;
export const DEFAULT_SNAPSHOT_RETENTION = 20;
/** 256 KiB bounds persisted import diagnostics without duplicating untrusted input indefinitely. */
export const MAX_STORED_IMPORT_PREVIEW_TEXT_BYTES = 256 * 1024;

export type StorageOperation =
  | "open"
  | "workspace.get"
  | "workspace.save"
  | "workspace.remove"
  | "workspace.commitImport"
  | "snapshot.create"
  | "snapshot.list"
  | "snapshot.restore"
  | "preview.get"
  | "preview.save"
  | "providerCache"
  | "settings"
  | "cleanup";
export interface StorageError {
  kind: "unavailable" | "quota" | "not-found" | "invalid-preview" | "operation";
  operation: StorageOperation;
  message: string;
}
export type StorageResult<T> = { ok: true; value: T } | { ok: false; error: StorageError };

export interface WorkspaceRecord {
  id: string;
  documentId: string;
  schemaVersion: "1.1.0";
  baseRevision: number;
  dirty: boolean;
  updatedAt: string;
  domain: WorkspaceDocument;
  ignoredIssueFingerprints: string[];
}
export type SnapshotKind =
  | "before_import"
  | "before_bulk_change"
  | "before_restore"
  | "before_merge"
  | "after_merge"
  | "manual";
export interface SnapshotRecord {
  id: string;
  workspaceId: string;
  kind: SnapshotKind;
  createdAt: string;
  label?: string;
  domain: WorkspaceDocument;
}
export interface StoredImportPreview {
  id: string;
  source: { fileName: string; mediaType?: string; byteLength: number };
  status: "blocked" | "recovered" | "conformant" | "committed";
  createdAt: string;
  expiresAt: string;
  normalizedCandidate?: WorkspaceDocument;
  issues: TripIssue[];
  repairs: StoredImportRepair[];
  /** Bounded raw source text for diagnostics; arbitrary parsed objects are never persisted. */
  originalText?: string;
  originalTextTruncated?: boolean;
}
export interface StoredImportRepair {
  id: string;
  code: string;
  documentPath?: string;
  descriptionKey: string;
  before?: unknown;
  after?: unknown;
  requiresConfirmation: boolean;
}
export type ImportPreviewSaveInput = Omit<StoredImportPreview, "status"> & {
  status: "blocked" | "recovered" | "conformant";
};
export interface ProviderCacheRecord {
  id: string;
  providerId: string;
  requestFingerprint: string;
  value: unknown;
  expiresAt: string;
  createdAt: string;
}
export interface SettingRecord {
  key: string;
  value: unknown;
  updatedAt: string;
}
export interface ImportCommitDecision {
  previewId: string;
  workspaceId?: string;
  acceptedRepairIds: string[];
  confirmedIssueIds: string[];
}
export interface StorageCleanupResult {
  importPreviews: number;
  providerCache: number;
  snapshots: number;
}
/** Complete repository state used internally to keep the runtime fallback warm. */
export interface StorageStateSnapshot {
  workspaces: WorkspaceRecord[];
  snapshots: SnapshotRecord[];
  importPreviews: StoredImportPreview[];
  providerCache: ProviderCacheRecord[];
  settings: SettingRecord[];
}

export interface WorkspaceRepository {
  get(id: string): Promise<StorageResult<WorkspaceRecord | undefined>>;
  save(record: WorkspaceRecord): Promise<StorageResult<WorkspaceRecord>>;
  remove(id: string): Promise<StorageResult<void>>;
  getMostRecent(): Promise<StorageResult<WorkspaceRecord | undefined>>;
  commitImport(decision: ImportCommitDecision): Promise<StorageResult<WorkspaceRecord>>;
}
export interface SnapshotRepository {
  create(snapshot: SnapshotRecord): Promise<StorageResult<SnapshotRecord>>;
  list(workspaceId: string): Promise<StorageResult<SnapshotRecord[]>>;
  restore(snapshotId: string): Promise<StorageResult<WorkspaceRecord>>;
}
export interface ImportPreviewRepository {
  get(id: string): Promise<StorageResult<StoredImportPreview | undefined>>;
  save(preview: ImportPreviewSaveInput): Promise<StorageResult<StoredImportPreview>>;
}
export interface ProviderCacheRepository {
  get(
    providerId: string,
    requestFingerprint: string
  ): Promise<StorageResult<ProviderCacheRecord | undefined>>;
  save(entry: ProviderCacheRecord): Promise<StorageResult<ProviderCacheRecord>>;
}
export interface SettingsRepository {
  get(key: string): Promise<StorageResult<SettingRecord | undefined>>;
  set(record: SettingRecord): Promise<StorageResult<SettingRecord>>;
}
export interface StorageRepositories {
  readonly workspaces: WorkspaceRepository;
  readonly snapshots: SnapshotRepository;
  readonly importPreviews: ImportPreviewRepository;
  readonly providerCache: ProviderCacheRepository;
  readonly settings: SettingsRepository;
  /** Atomically removes a workspace, its snapshots, and its matching recent-workspace setting. */
  clearWorkspace(id: string): Promise<StorageResult<void>>;
  cleanup(now?: Date): Promise<StorageResult<StorageCleanupResult>>;
  close(): void;
}

export type StorageMutationStage =
  | "before-snapshot"
  | "after-snapshot"
  | "after-workspace"
  | "after-preview"
  | "after-settings"
  | "before-retention"
  | "before-create-retention"
  | "before-restore-retention"
  | "after-restore-target"
  | "after-recent-setting-read"
  | "after-provider-cache-read"
  | "after-provider-cache-lookup";
export interface StorageOptions {
  databaseName?: string;
  now?: () => Date;
  /** Creates globally unique snapshot ids. Production uses secure UUID generation by default. */
  snapshotIdFactory?: () => string;
  /** Per-workspace cap; non-finite or below-one values are normalized to at least one snapshot. */
  snapshotRetention?: number;
  failureInjector?: (stage: StorageMutationStage) => void | Promise<void>;
  operationFailureInjector?: (operation: StorageOperation) => void | Promise<void>;
  /** Test seam for the runtime fallback snapshot; production callers should omit it. */
  failoverSnapshotFailureInjector?: () => void;
  /** Async test seam for ordering runtime fallback exports; production callers should omit it. */
  failoverSnapshotObserver?: () => void | Promise<void>;
}
export interface StorageFactoryOptions extends StorageOptions {
  forceMemory?: boolean;
}
export interface StorageBackend {
  readonly kind: "dexie" | "memory";
  repositories: StorageRepositories;
  unavailableReason?: StorageError;
  /** Original Dexie error that triggered runtime failover; not swallowed by the save result. */
  readonly runtimeFailure?: StorageError;
  /** Whether a Dexie-backed runtime has a complete, current in-memory fallback shadow. */
  readonly fallbackReady?: boolean;
  /** Structured reason the runtime fallback shadow is unavailable or stale. */
  readonly fallbackError?: StorageError;
}

export type AutosaveStatus = "idle" | "saving" | "saved" | "failed" | "unsaved";
/** Defaults to memory semantics; callers must opt in to the durable “saved” label. */
export interface AutosaveControllerOptions {
  repository: Pick<WorkspaceRepository, "save">;
  getWorkspace: () => WorkspaceRecord | undefined;
  onStatus?: (status: AutosaveStatus, error?: StorageError) => void;
  delayMs?: number;
  durability?: "durable" | "memory" | (() => "durable" | "memory");
}
export interface LifecycleEventTarget {
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
}
export interface VisibilityDocument extends LifecycleEventTarget {
  visibilityState?: string;
}
