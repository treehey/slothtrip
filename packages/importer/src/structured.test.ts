import { describe, it, expect } from "vitest";
import { runStructuredImport, repairStructuredText } from "./structured.js";
import { isValidSyntaxRepairDecision } from "./syntax-repair-contract.js";
const load = (text: string) =>
  runStructuredImport({ bytes: new TextEncoder().encode(text), fileName: "test.json" });
const trip = {
  schema_version: "1.1.0",
  trip: {
    id: "trip_x",
    title: "https://x/#/a/*foo*/,”",
    default_currency: "CNY",
    start_date: "2026-01-01",
    end_date: "2026-01-01"
  },
  places: [],
  days: [{ id: "day_x", date: "2026-01-01", items: [] }]
};
describe("structured user input", () => {
  it("preserves strings and offsets across BOM, fences, comments, smart delimiters and trailing commas", async () => {
    const raw =
      "\uFEFF```json\n" +
      JSON.stringify(trip).replace('"trip"', "/* id */ “trip”").slice(0, -1) +
      ", // test\n}\n```";
    const decision = repairStructuredText(raw)!;
    expect(isValidSyntaxRepairDecision(decision)).toBe(true);
    const p = await load(raw);
    expect(p.status).toBe("recovered");
    expect(p.normalizedCandidate?.trip.title).toBe(trip.trip.title);
    expect(p.repairs.map((r) => r.code)).toEqual(
      expect.arrayContaining([
        "BOM",
        "SINGLE_FENCE",
        "JSON_COMMENT",
        "SMART_QUOTE",
        "TRAILING_COMMA"
      ])
    );
    expect(p.source.byteLength).toBe(new TextEncoder().encode(raw).length);
  });
  it("leaves YAML scalars and ordinary JSON strings intact", async () => {
    const raw = JSON.stringify({ ...trip, trip: { ...trip.trip, title: '" //foo,}' } });
    expect(repairStructuredText(raw)).toBeUndefined();
    expect(
      (
        await load(
          "```yaml\nschema_version: 1.1.0\ntrip: " +
            JSON.stringify(trip.trip) +
            "\nplaces: []\ndays: " +
            JSON.stringify(trip.days) +
            "\n```"
        )
      ).normalizedCandidate?.trip.title
    ).toBe(trip.trip.title);
  });
  it.each(["a\n```json\n{}\n```", "```\n{}\n```\n```\n{}\n```", "{“a“b”:1}", '{"a":1,/*', "{,}"])(
    "blocks ambiguous or invalid text %s",
    async (text) => {
      expect((await load(text)).status).toBe("blocked");
    }
  );
  it("keeps the original diagnostic line", async () => {
    const p = await load('```json\n{\n // ok\n"trip":@\n}\n```');
    expect(p.issues[0]?.params?.line).toBe(4);
  });
});
