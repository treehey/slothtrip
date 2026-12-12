import { createTripIssue } from "@slothtrip/core";
import { createRepairPrompt } from "@slothtrip/prompts";
import { IMPORT_LIMITS } from "./limits.js";
import { runImport } from "./pipeline.js";
import { createImportSummary } from "./summary.js";
import type { SyntaxRepairAction, SyntaxRepairDecision } from "./syntax-repair-contract.js";
import type { ImportPreview, ImportRequest, RepairAction } from "./types.js";

type Reason = Extract<SyntaxRepairDecision, { status: "blocked" }>["reason"];

// Keep every newline and UTF-16 column in place. JSON.parse and the YAML parser
// can report positions in the original paste, including a surrounding code fence.
export function repairStructuredText(originalText: string): SyntaxRepairDecision | undefined {
  const text = originalText;
  const blocked = (reason: Reason): SyntaxRepairDecision => ({
    status: "blocked",
    originalText,
    reason
  });
  const repairs: SyntaxRepairAction[] = [];
  function replace(
    start: number,
    end: number,
    code: SyntaxRepairAction["code"],
    context: SyntaxRepairAction["evidence"]["context"],
    replacement?: string
  ) {
    repairs.push({
      id: "syntax_" + start,
      code,
      originalRange: { start, end },
      replacement: replacement ?? text.slice(start, end).replace(/[^\r\n]/g, " "),
      evidence: { context, structuralRange: { start, end } }
    });
  }
  let start = 0,
    end = text.length;
  if (text.startsWith("\uFEFF")) {
    replace(0, 1, "BOM", "bom");
    start = 1;
  }
  const fences: RegExpExecArray[] = [];
  for (const fence of text.slice(start).matchAll(/^[ \t]*```([^\r\n]*)/gm)) {
    if (fences.length >= 2) return blocked("multiple_fences");
    fence.index += start;
    fences.push(fence);
  }
  if (fences.length) {
    if (fences.length !== 2) return blocked("multiple_fences");
    const [open, close] = fences as [RegExpExecArray, RegExpExecArray];
    if (
      text.slice(0, open.index).trim() ||
      text.slice(close.index + close[0].length).trim() ||
      close[1]?.trim() ||
      !["", "json", "yaml", "yml"].includes(open[1]!.trim().toLowerCase())
    )
      return blocked("mixed_content");
    replace(open.index, open.index + open[0].length, "SINGLE_FENCE", "fence");
    start = open.index + open[0].length;
    end = close.index;
    replace(end, end + close[0].length, "SINGLE_FENCE", "fence");
  }
  const body = text.slice(start, end).trimStart();
  if (
    body.startsWith("{") ||
    body.startsWith("[") ||
    body.startsWith("//") ||
    body.startsWith("/*")
  ) {
    let comma = -1;
    let last = "";
    for (let i = start; i < end; i++) {
      if (repairs.length > 2000) return blocked("ambiguous");
      const char = text[i]!;
      if (" \t\n\r".includes(char)) continue;
      if (char === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
        const from = i;
        if (text[i + 1] === "/") {
          while (i < end && text[i] !== "\r" && text[i] !== "\n") i++;
        } else {
          const stop = text.indexOf("*/", i + 2);
          if (stop < 0 || stop >= end) return blocked("ambiguous");
          i = stop + 2;
        }
        replace(from, i, "JSON_COMMENT", "json-comment");
        i--;
        continue;
      }
      if (comma >= 0 && (char === "]" || char === "}"))
        replace(comma, comma + 1, "TRAILING_COMMA", "trailing-comma");
      comma = char === "," && !["", "[", "{", ","].includes(last) ? i : -1;
      if (char === '"' || char === "“" || char === "＂") {
        const close = char === "“" ? "”" : char;
        const smart = char !== '"';
        if (smart) {
          if (!["{", "[", ":", ","].includes(last)) return blocked("ambiguous");
          replace(i, i + 1, "SMART_QUOTE", "json-delimiter", '"');
        }
        while (++i < end) {
          if (text[i] === "\\") {
            i++;
            continue;
          }
          if (text[i] === close) break;
          if (smart && '“”＂"'.includes(text[i]!)) return blocked("ambiguous");
        }
        if (smart) {
          if (i >= end) return blocked("ambiguous");
          replace(i, i + 1, "SMART_QUOTE", "json-delimiter", '"');
        }
      }
      last = char;
    }
  }
  if (!repairs.length) return undefined;
  repairs.sort((a, b) => a.originalRange.start - b.originalRange.start);
  let cursor = 0;
  const chunks = repairs.map((r) => {
    const chunk = text.slice(cursor, r.originalRange.start) + r.replacement;
    cursor = r.originalRange.end;
    return chunk;
  });
  const repairedText = chunks.join("") + text.slice(cursor);
  return {
    status: "repaired",
    originalText,
    repairedText,
    repairs,
    // Syntax repairs are width-preserving. Allocate the optional map only for consumers that inspect it.
    get repairedToOriginalOffset() {
      return Array.from({ length: text.length + 1 }, (_, i) => i);
    }
  };
}

export async function runStructuredImport(request: ImportRequest): Promise<ImportPreview> {
  if (request.bytes.length > IMPORT_LIMITS.fileBytes) return runImport(request);
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(request.bytes);
  } catch {
    return runImport(request);
  }
  const result = repairStructuredText(text);
  if (!result) return runImport(request);
  if (result.status === "blocked") {
    const code = "SYNTAX_" + result.reason.toUpperCase();
    const issues = [
      createTripIssue({
        code,
        stage: "parse",
        severity: "fatal",
        messageKey: "import.syntax." + result.reason
      })
    ];
    return {
      id: "blocked_" + code,
      status: "blocked",
      source: {
        fileName: request.fileName,
        mediaType: request.mediaType,
        byteLength: request.bytes.length
      },
      issues,
      repairs: [],
      summary: createImportSummary(undefined, issues, []),
      repairPrompt: createRepairPrompt(code)
    };
  }
  const preview = await runImport({
    ...request,
    bytes: new TextEncoder().encode(result.repairedText)
  });
  let offset = 0,
    line = 1,
    lineStart = 0;
  const actions: RepairAction[] = result.repairs.map(
    ({ id, code, originalRange: { start, end }, replacement }) => {
      for (; offset < start; offset++)
        if (text[offset] === "\n") {
          line++;
          lineStart = offset + 1;
        }
      return {
        id,
        code,
        descriptionKey: "import.syntax." + code,
        documentPath: `L${line}:${1 + start - lineStart}`,
        before: text.slice(start, Math.min(end, start + 120)),
        after: replacement.trim(),
        requiresConfirmation: true
      };
    }
  );
  const repairs = [...actions, ...preview.repairs];
  return {
    ...preview,
    status: preview.status === "blocked" ? "blocked" : "recovered",
    source: { ...preview.source, byteLength: request.bytes.length },
    repairs,
    summary: { ...preview.summary, repairCount: repairs.length }
  };
}
