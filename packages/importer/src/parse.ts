import { LineCounter, parseDocument } from "yaml";
import { createTripIssue } from "@slothtrip/core";
import { IMPORT_LIMITS } from "./limits.js";
import type { DetectedFormat, ImportRequest, TripIssue } from "./types.js";

export interface ParseResult {
  detectedFormat?: DetectedFormat;
  value?: unknown;
  issues: TripIssue[];
}

export function decodeAndParse(request: ImportRequest): ParseResult {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(request.bytes);
  } catch {
    return { issues: [parseIssue("INVALID_UTF8", "import.parse.invalidUtf8")] };
  }

  const normalizedText = text.startsWith("\uFEFF") ? text.slice(1) : text;
  if (normalizedText.trim().length === 0) {
    return { issues: [parseIssue("EMPTY_FILE", "import.parse.emptyFile")] };
  }

  const detectedFormat = detectFormat(normalizedText);
  return detectedFormat === "json"
    ? parseJson(normalizedText, detectedFormat)
    : parseYaml(normalizedText, detectedFormat);
}

export function detectFormat(text: string): DetectedFormat {
  const trimmed = text.trimStart();
  return trimmed.startsWith("{") || trimmed.startsWith("[") ? "json" : "yaml";
}

function parseJson(text: string, detectedFormat: DetectedFormat): ParseResult {
  try {
    const value: unknown = JSON.parse(text);
    return { detectedFormat, value, issues: [] };
  } catch (error) {
    const location = jsonErrorLocation(text, error);
    return {
      detectedFormat,
      issues: [
        parseIssue("INVALID_JSON", "import.parse.invalidJson", location, {
          format: detectedFormat
        })
      ]
    };
  }
}

function parseYaml(text: string, detectedFormat: DetectedFormat): ParseResult {
  const lineCounter = new LineCounter();
  const document = parseDocument(text, {
    lineCounter,
    prettyErrors: false,
    schema: "core",
    strict: true,
    uniqueKeys: true
  });
  const firstError = document.errors[0];
  if (firstError !== undefined) {
    const position = firstError.pos[0];
    const location = lineCounter.linePos(position);
    return {
      detectedFormat,
      issues: [
        parseIssue("INVALID_YAML", "import.parse.invalidYaml", location, {
          format: detectedFormat
        })
      ]
    };
  }

  try {
    const value: unknown = document.toJS({ maxAliasCount: IMPORT_LIMITS.yamlAliases });
    return { detectedFormat, value, issues: [] };
  } catch {
    return {
      detectedFormat,
      issues: [parseIssue("YAML_ALIAS_LIMIT_EXCEEDED", "import.parse.yamlAliasLimit")]
    };
  }
}

function parseIssue(
  code: string,
  messageKey: string,
  location?: { line: number; col: number },
  params?: Record<string, string | number>
): TripIssue {
  return createTripIssue({
    code,
    severity: "fatal",
    stage: "parse",
    messageKey,
    params: {
      ...(params ?? {}),
      ...(location === undefined ? {} : { line: location.line, column: location.col })
    }
  });
}

function jsonErrorLocation(
  text: string,
  error: unknown
): { line: number; col: number } | undefined {
  if (error instanceof SyntaxError) {
    const match = /position\s+(\d+)/iu.exec(error.message);
    if (match?.[1] !== undefined) {
      return offsetToLineColumn(text, Number(match[1]));
    }
  }

  const lineCounter = new LineCounter();
  const diagnostic = parseDocument(text, {
    lineCounter,
    prettyErrors: false,
    schema: "json",
    strict: true,
    uniqueKeys: true
  }).errors[0];
  return diagnostic === undefined ? undefined : lineCounter.linePos(diagnostic.pos[0]);
}

function offsetToLineColumn(text: string, offset: number): { line: number; col: number } {
  const before = text.slice(0, offset);
  const lines = before.split(/\r?\n/u);
  return { line: lines.length, col: (lines.at(-1)?.length ?? 0) + 1 };
}
