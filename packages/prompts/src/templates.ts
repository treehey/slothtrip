import { TRIPSPEC_SCHEMA_VERSION, tripSpecSchema } from "@slothtrip/schema";

export type PromptLanguage = "en" | "zh-CN";
export type PromptKind = "first-generation" | "repair" | "discussion";

export interface PromptDefinition {
  id: string;
  kind: PromptKind;
  language: PromptLanguage;
  schemaVersion: typeof TRIPSPEC_SCHEMA_VERSION;
  title: string;
  content: string;
}

const sharedOutputRules = `
- Output one complete TripSpec JSON document only. Do not use Markdown fences or explanatory text.
- Set schema_version to ${TRIPSPEC_SCHEMA_VERSION}.
- Preserve stable IDs, budget_target, trip_expenses and nested expenses, booking data, protection, notes, sources, and extensions when modifying an existing document.
- Use null-free JSON values that satisfy the supplied Schema. Do not invent coordinates, booking references, or provider IDs.
`.trim();

export const FIRST_GENERATION_PROMPTS: readonly PromptDefinition[] = [
  {
    id: "first-generation-zh-CN",
    kind: "first-generation",
    language: "zh-CN",
    schemaVersion: TRIPSPEC_SCHEMA_VERSION,
    title: "TripSpec 首次行程生成（中文）",
    content: `你是旅行规划助手。根据用户提供的旅行资料生成一个完整的 TripSpec 行程文件。

要求：
- 只输出一个完整 JSON，不要 Markdown、解释或代码围栏。
- schema_version 必须为 ${TRIPSPEC_SCHEMA_VERSION}。
- 为每个可独立修改的对象使用稳定且唯一的 id。
- 信息不确定时保留缺失或使用明确的 unknown / needs_confirmation 语义；不要伪造坐标、预约编号或路线数据。
- 候选项目放入 candidate_items，不要把二选一项目同时当作正式安排。

${sharedOutputRules}`
  },
  {
    id: "first-generation-en",
    kind: "first-generation",
    language: "en",
    schemaVersion: TRIPSPEC_SCHEMA_VERSION,
    title: "TripSpec first itinerary generation (English)",
    content: `You are a travel-planning assistant. Create one complete TripSpec itinerary from the user's source material.

Requirements:
- Return JSON only, with no Markdown or explanation.
- Give each independently editable entity a stable, unique id.
- Keep uncertain data explicit; never fabricate coordinates, booking references, or provider identifiers.
- Put unscheduled alternatives in candidate_items rather than treating them as confirmed itinerary items.

${sharedOutputRules}`
  }
];

export const DISCUSSION_PROMPTS: readonly PromptDefinition[] = [
  {
    id: "discussion-zh-CN",
    kind: "discussion",
    language: "zh-CN",
    schemaVersion: TRIPSPEC_SCHEMA_VERSION,
    title: "一起商讨行程",
    content:
      "请和我一起规划旅行。先问我目的地、日期、同行者、预算、出发地和最想做的事，已知的信息无需重复问。和我讨论每天的节奏、交通衔接、费用、预约和雨天备选。用便于阅读的日程表标出估算和待核实的信息，先不要生成 JSON，等我确认方案。"
  },
  {
    id: "discussion-en",
    kind: "discussion",
    language: "en",
    schemaVersion: TRIPSPEC_SCHEMA_VERSION,
    title: "Discuss the trip",
    content:
      "Help me plan a trip. Ask about missing details such as destination, dates, companions, departure, budget and priorities. Discuss daily pacing, transit, costs, bookings and weather alternatives. Show a readable itinerary, flag estimates and uncertainties, and wait for approval. Do not generate JSON yet."
  }
];
export function planningPrompt(
  phase: "discuss" | "generate",
  language: PromptLanguage
): PromptDefinition {
  if (phase === "discuss") return DISCUSSION_PROMPTS.find((p) => p.language === language)!;
  const base = FIRST_GENERATION_PROMPTS.find((p) => p.language === language)!;
  const intro =
    language === "zh-CN"
      ? "请在同一个 AI 对话中继续，按刚才商定的行程生成文件。"
      : "Continue in this same conversation with our agreed itinerary.";
  return { ...base, content: [intro, base.content, JSON.stringify(tripSpecSchema)].join("\n\n") };
}

export function createRepairPrompt(issueSummary: string): PromptDefinition {
  return {
    id: "repair-zh-CN",
    kind: "repair",
    language: "zh-CN",
    schemaVersion: TRIPSPEC_SCHEMA_VERSION,
    title: "TripSpec 导入问题修复（中文）",
    content: `你正在修复一个 TripSpec 文件。请根据问题摘要修复文件，并只输出修复后的完整 JSON。

问题摘要：
{{ISSUE_SUMMARY}}

当前问题摘要：
${issueSummary}

${sharedOutputRules}`
  };
}
