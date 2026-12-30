import { describe, expect, it } from "vitest";
import { guidebookPrompt } from "./index.js";

describe("guidebookPrompt", () => {
  it("asks external AI to wrap the final itinerary in a copyable plain-text code block", () => {
    const prompt = guidebookPrompt("想去杭州看西湖", "慢节奏");
    expect(prompt).toContain("```text");
    expect(prompt).toContain("行尾反斜杠");
    expect(prompt).toMatch(
      /```text\n标题：行程名\n城市：城市名\n第1天（当天主题）：\*必去地名【上午慢逛】 → 第二站地名 → 第三站地名\n备选：备选地名【下雨时去】\n```/u
    );
  });
});
