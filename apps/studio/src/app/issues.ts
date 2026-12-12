import type { TripIssue, WorkspaceDocument } from "@slothtrip/core";
const messages: Record<string, string> = {
  PLACE_COORDINATE_MISSING: "缺少坐标",
  PLACE_CRS_UNKNOWN: "坐标系未知",
  PLACE_CONFIRMATION_REQUIRED: "请核对地点",
  PLACE_CONFIRMATION_SOURCE_INVALID: "需人工确认地点",
  ROUTE_VALIDATION_REQUIRED: "交通信息需复核",
  BUDGET_MISSING: "尚未填写费用",
  INVALID_REFERENCE: "找不到引用的项目",
  DUPLICATE_STABLE_ID: "存在重复编号",
  INVALID_JSON: "JSON 语法有误",
  INVALID_YAML: "YAML 语法有误",
  SCHEMA_VERSION_MISSING: "缺少版本号",
  SCHEMA_VERSION_UNSUPPORTED: "暂不支持这个版本",
  INVALID_UTF8: "请使用 UTF-8 文件",
  EMPTY_FILE: "内容为空",
  TRIP_ROOT_MISSING: "缺少行程信息",
  ROOT_NOT_JSON_OBJECT: "请粘贴完整的行程数据",
  SYNTAX_MIXED_CONTENT: "请移除代码块外的说明文字",
  SYNTAX_MULTIPLE_FENCES: "请只保留一个完整代码块",
  SYNTAX_AMBIGUOUS: "引号或注释无法准确区分，请检查原文",
  FILE_SIZE_LIMIT_EXCEEDED: "文件超过 10 MB",
  OVERNIGHT_REQUIRES_CONFIRMATION: "跨天时间需要确认",
  BOM: "移除文件开头的字节标记",
  JSON_COMMENT: "移除注释",
  TRAILING_COMMA: "移除末尾逗号",
  SMART_QUOTE: "规范引号",
  SINGLE_FENCE: "移除代码块标记"
};
export function issueTitle(
  issue: TripIssue,
  domain?: Pick<WorkspaceDocument, "itemsById" | "placesById">
) {
  const name =
    (issue.itemId && domain?.itemsById[issue.itemId]?.title) ||
    (issue.placeId && domain?.placesById[issue.placeId]?.name);
  const location = issue.params?.line
    ? `第 ${issue.params.line} 行，第 ${issue.params.column} 列`
    : name || issue.documentPath;
  return [
    location,
    messages[issue.code] ??
      (issue.code.startsWith("SCHEMA_") ? "字段格式不符 · " + issue.code : issue.code)
  ]
    .filter(Boolean)
    .join(" · ");
}
export function repairTitle(code: string) {
  return messages[code] ?? code;
}
