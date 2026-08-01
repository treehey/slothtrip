import { describe, expect, it } from "vitest";
import { TRIPSPEC_SCHEMA_VERSION } from "@slothtrip/schema";
import { createRepairPrompt, FIRST_GENERATION_PROMPTS } from "./templates.js";

describe("official prompt assets", () => {
  it("binds every first-generation prompt to the active Schema", () => {
    expect(FIRST_GENERATION_PROMPTS).toHaveLength(2);
    for (const prompt of FIRST_GENERATION_PROMPTS) {
      expect(prompt.schemaVersion).toBe(TRIPSPEC_SCHEMA_VERSION);
      expect(prompt.content).toContain(TRIPSPEC_SCHEMA_VERSION);
      expect(prompt.content.toLowerCase()).toContain("json");
    }
  });

  it("provides a structured issue-summary slot for repair prompts", () => {
    const prompt = createRepairPrompt("schema_version is unsupported");

    expect(prompt.schemaVersion).toBe(TRIPSPEC_SCHEMA_VERSION);
    expect(prompt.content).toContain("{{ISSUE_SUMMARY}}");
    expect(prompt.content).toContain("schema_version is unsupported");
    expect(prompt.content).toContain("budget_target");
    expect(prompt.content).toContain("protection");
  });
});
