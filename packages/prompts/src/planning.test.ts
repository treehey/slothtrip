import { it, expect } from "vitest";
import { planningPrompt } from "./templates.js";
it.each(["en", "zh-CN"] as const)("keeps two separate, versioned steps in %s", (language) => {
  const a = planningPrompt("discuss", language),
    b = planningPrompt("generate", language);
  expect(a.content).toMatch(/不要生成 JSON|Do not generate JSON/);
  expect(b.content).toMatch(/同一个 AI 对话|same conversation/);
  expect(b.content).toContain("1.1.0");
  expect(b.content).toContain('"$defs"');
  expect(a.id).not.toBe(b.id);
});
