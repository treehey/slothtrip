import type { PromptDefinition } from "@slothtrip/prompts";
import type { TripIssue, WorkspaceDocument } from "@slothtrip/core";

export type {
  IssueSeverity,
  IssueStage,
  IssueStatus,
  TripIssue,
  WorkspaceDocument
} from "@slothtrip/core";

export type DetectedFormat = "json" | "yaml";
export type ImportStatus = "blocked" | "recovered" | "conformant";
export interface ImportRequest {
  fileName: string;
  mediaType?: string;
  bytes: Uint8Array;
}

export interface ImportSourceMeta {
  fileName: string;
  mediaType?: string;
  byteLength: number;
}

export interface RepairAction {
  id: string;
  code: string;
  documentPath?: string;
  descriptionKey: string;
  before?: unknown;
  after?: unknown;
  requiresConfirmation: boolean;
}

export interface ImportSummary {
  dayCount: number;
  placeCount: number;
  itemCount: number;
  candidateCount: number;
  fatalCount: number;
  errorCount: number;
  warningCount: number;
  pendingPlaceConfirmationCount: number;
  missingTimeCount: number;
  missingBudgetCount: number;
  pendingRouteValidationCount: number;
  repairCount: number;
}

export interface ImportPreview {
  id: string;
  source: ImportSourceMeta;
  status: ImportStatus;
  detectedFormat?: DetectedFormat;
  schemaVersion?: string;
  originalDocument?: unknown;
  normalizedCandidate?: WorkspaceDocument;
  issues: TripIssue[];
  repairs: RepairAction[];
  summary: ImportSummary;
  repairPrompt?: PromptDefinition;
}
