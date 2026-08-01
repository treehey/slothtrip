import { describe, expect, it } from "vitest";
import { checkByteLimit, checkDocumentLimits, IMPORT_LIMITS } from "./limits.js";
import { decodeAndParse, detectFormat } from "./parse.js";

const encoder = new TextEncoder();

describe("format detection and safe parsing", () => {
  it("detects format from content rather than the file hint", () => {
    expect(detectFormat('  {"schema_version":"1.1.0"}')).toBe("json");
    expect(detectFormat("schema_version: 1.1.0\n")).toBe("yaml");

    const parsed = decodeAndParse({
      fileName: "misleading.yaml",
      mediaType: "application/yaml",
      bytes: encoder.encode('{"schema_version":"1.1.0"}')
    });
    expect(parsed.detectedFormat).toBe("json");
    expect(parsed.issues).toEqual([]);
  });

  it("reports JSON syntax locations without exposing parser prose", () => {
    const result = decodeAndParse({
      fileName: "broken.json",
      bytes: encoder.encode('{\n  "trip": }')
    });
    expect(result.issues[0]).toMatchObject({
      code: "INVALID_JSON",
      severity: "fatal",
      messageKey: "import.parse.invalidJson",
      params: { line: 2 }
    });
  });

  it("parses YAML with the safe core schema and rejects excessive aliases", () => {
    const aliases = Array.from({ length: IMPORT_LIMITS.yamlAliases + 1 }, () => "  - *base").join(
      "\n"
    );
    const result = decodeAndParse({
      fileName: "aliases.yaml",
      bytes: encoder.encode(`base: &base { value: 1 }\nitems:\n${aliases}\n`)
    });
    expect(result.issues[0]?.code).toBe("YAML_ALIAS_LIMIT_EXCEEDED");
  });

  it("rejects invalid UTF-8", () => {
    const result = decodeAndParse({
      fileName: "invalid.json",
      bytes: new Uint8Array([0xc3, 0x28])
    });
    expect(result.issues[0]?.code).toBe("INVALID_UTF8");
  });
});

describe("frozen import limits", () => {
  it("blocks files larger than 10 MiB", () => {
    const issues = checkByteLimit(IMPORT_LIMITS.fileBytes + 1);
    expect(issues[0]).toMatchObject({ code: "FILE_SIZE_LIMIT_EXCEEDED", severity: "fatal" });
  });

  it("checks object depth, string length, and entity counts", () => {
    let nested: Record<string, unknown> = {};
    const root = nested;
    for (let index = 0; index < IMPORT_LIMITS.nestingDepth + 1; index += 1) {
      nested["child"] = {};
      nested = nested["child"] as Record<string, unknown>;
    }
    root["title"] = "x".repeat(IMPORT_LIMITS.stringCharacters + 1);
    root["days"] = Array.from({ length: IMPORT_LIMITS.days + 1 }, () => ({ items: [] }));

    const codes = checkDocumentLimits(root).map((issue) => issue.code);
    expect(codes).toContain("NESTING_DEPTH_LIMIT_EXCEEDED");
    expect(codes).toContain("STRING_LIMIT_EXCEEDED");
    expect(codes).toContain("DAYS_LIMIT_EXCEEDED");
  });

  it("checks every frozen collection limit", () => {
    const issues = checkDocumentLimits({
      places: Array.from({ length: IMPORT_LIMITS.places + 1 }, () => ({})),
      candidate_items: Array.from({ length: IMPORT_LIMITS.candidateItems + 1 }, () => ({})),
      days: [
        {
          items: Array.from({ length: IMPORT_LIMITS.itineraryItems + 1 }, () => ({
            sources: []
          }))
        }
      ],
      sources: Array.from({ length: IMPORT_LIMITS.sources + 1 }, () => ({}))
    });
    const codes = issues.map((issue) => issue.code);

    expect(codes).toEqual(
      expect.arrayContaining([
        "PLACES_LIMIT_EXCEEDED",
        "CANDIDATE_ITEMS_LIMIT_EXCEEDED",
        "ITINERARY_ITEMS_LIMIT_EXCEEDED",
        "SOURCES_LIMIT_EXCEEDED"
      ])
    );
  });

  it("counts repeated YAML alias values at every expanded location", () => {
    const aliasedDay = {
      items: Array.from({ length: Math.floor(IMPORT_LIMITS.itineraryItems / 2) + 1 }, () => ({}))
    };

    const codes = checkDocumentLimits({ days: [aliasedDay, aliasedDay] }).map(
      (issue) => issue.code
    );

    expect(codes).toContain("ITINERARY_ITEMS_LIMIT_EXCEEDED");
  });
});
