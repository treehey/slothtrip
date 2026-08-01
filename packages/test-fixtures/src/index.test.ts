import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FIXTURE_PATHS } from "./index.js";

describe("fixture inventory", () => {
  it("keeps every M0 fixture category present on disk", () => {
    for (const fixturePath of FIXTURE_PATHS) {
      expect(
        existsSync(resolve(process.cwd(), "packages/test-fixtures/fixtures", fixturePath))
      ).toBe(true);
    }
  });
});
