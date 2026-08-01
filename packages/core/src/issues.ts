export type IssueSeverity = "fatal" | "error" | "warning" | "info";
export type IssueStatus = "open" | "ignored" | "resolved";
export type IssueStage =
  | "parse"
  | "schema"
  | "normalize"
  | "semantic"
  | "place"
  | "route"
  | "budget"
  | "provider"
  | "merge";

export interface TripIssue {
  id: string;
  fingerprint: string;
  code: string;
  severity: IssueSeverity;
  status: IssueStatus;
  stage: IssueStage;
  messageKey: string;
  params?: Record<string, string | number>;
  documentPath?: string;
  dayId?: string;
  itemId?: string;
  placeId?: string;
  repairId?: string;
}

export interface IssueInput {
  code: string;
  severity: IssueSeverity;
  stage: IssueStage;
  messageKey: string;
  status?: IssueStatus;
  params?: Record<string, string | number>;
  documentPath?: string;
  dayId?: string;
  itemId?: string;
  placeId?: string;
  repairId?: string;
}

export function createTripIssue(input: IssueInput): TripIssue {
  const fingerprint = stableFingerprint([
    input.code,
    input.documentPath ?? "",
    input.dayId ?? "",
    input.itemId ?? "",
    input.placeId ?? ""
  ]);

  return {
    id: `issue_${fingerprint.slice(3)}`,
    fingerprint,
    code: input.code,
    severity: input.severity,
    status: input.status ?? "open",
    stage: input.stage,
    messageKey: input.messageKey,
    ...(input.params === undefined ? {} : { params: input.params }),
    ...(input.documentPath === undefined ? {} : { documentPath: input.documentPath }),
    ...(input.dayId === undefined ? {} : { dayId: input.dayId }),
    ...(input.itemId === undefined ? {} : { itemId: input.itemId }),
    ...(input.placeId === undefined ? {} : { placeId: input.placeId }),
    ...(input.repairId === undefined ? {} : { repairId: input.repairId })
  };
}

export function stableFingerprint(parts: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const character of parts.join("\u001f")) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193);
  }
  return `v1_${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
