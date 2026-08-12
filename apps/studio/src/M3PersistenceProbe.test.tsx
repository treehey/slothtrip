import { describe, expect, it } from "vitest";
import { probeSaveMessage } from "./M3PersistenceProbeState.js";

describe("M3PersistenceProbe save state", () => {
  it("never reports a memory-fallback save as durable", () => {
    expect(probeSaveMessage(true, "memory")).toBe("unsaved memory fallback");
    expect(probeSaveMessage(true, "dexie")).toBe("saved M3 Refresh Probe");
    expect(probeSaveMessage(false, "dexie")).toBe("storage failed");
  });
});
