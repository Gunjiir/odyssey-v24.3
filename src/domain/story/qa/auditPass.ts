import type { GenerationInputV1 } from "../../generation/generationInput.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import type { LLMProvider } from "../../../providers/llm/factory.js";
import { QA_MAX_PAGE_CHARS, QA_MAX_TOTAL_CHARS } from "./config.js";
import type { StoryQaIssue } from "./validators.js";

export type AuditIssue = {
  page: number;
  type: string;
  note: string;
  fixHint: string;
};

function clampPage(page: number) {
  return Math.max(1, Math.min(24, Math.trunc(page)));
}

function truncatePageText(text: string) {
  const normalized = String(text ?? "").replace(/\s+/g, " ").trim();
  return normalized.slice(0, QA_MAX_PAGE_CHARS);
}

function buildDeterministicAudit(issues: StoryQaIssue[]): AuditIssue[] {
  return issues.map((issue) => ({
    page: clampPage(issue.page),
    type: issue.code,
    note: issue.message,
    fixHint:
      issue.suggestion ??
      "Edit only this page: keep the current beat, remove flat reassurance, and preserve continuity."
  }));
}

function tryParseAudit(raw: string): AuditIssue[] | null {
  try {
    const parsed = JSON.parse(raw.trim()) as any;
    const entries = Array.isArray(parsed?.issues) ? parsed.issues : null;
    if (!entries) return null;
    const clean = entries
      .map((entry: any) => ({
        page: clampPage(Number(entry?.page ?? 0)),
        type: String(entry?.type ?? "UNKNOWN"),
        note: String(entry?.note ?? "").trim(),
        fixHint: String(entry?.fixHint ?? "").trim()
      }))
      .filter((entry: { page: number; fixHint: string }) => entry.page > 0 && entry.fixHint.length > 0);
    return clean.length ? clean : null;
  } catch {
    return null;
  }
}

export async function runAuditPass(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  pagesToFix: number[];
  localIssues: StoryQaIssue[];
  mode: "sim" | "live";
  llm?: LLMProvider;
}): Promise<{ issues: AuditIssue[]; mode: "deterministic" | "llm" }> {
  if (!params.localIssues.length || !params.pagesToFix.length) {
    return { issues: [], mode: "deterministic" };
  }

  if (params.mode === "sim" || !params.llm) {
    return { issues: buildDeterministicAudit(params.localIssues), mode: "deterministic" };
  }

  const pagesMap = new Map(params.story.pages.map((page) => [page.page, page.text ?? ""]));
  const pagePayload: Array<{ page: number; text: string }> = [];
  let totalChars = 0;
  for (const page of params.pagesToFix) {
    const text = truncatePageText(pagesMap.get(page) ?? "");
    totalChars += text.length;
    if (totalChars > QA_MAX_TOTAL_CHARS) break;
    pagePayload.push({ page, text });
  }

  const localIssuePayload = params.localIssues.map((issue) => ({
    page: clampPage(issue.page),
    code: issue.code,
    message: issue.message,
    suggestion: issue.suggestion ?? ""
  }));

  const prompt = [
    "Return JSON only.",
    "Audit the provided pages and return compact targeted fix hints.",
    "Do not suggest rewriting the whole story.",
    "Keep edits local to each page.",
    "Output schema:",
    '{"issues":[{"page":12,"type":"FLATNESS","note":"...","fixHint":"..."}]}',
    `Locale: ${params.generationInput.languages.primary ?? "fr"}`,
    `Age: ${params.generationInput.child.age}`,
    `Symbol: ${params.generationInput.symbolism.magicSymbol ?? "none"}`,
    `Pages to audit: ${JSON.stringify(pagePayload)}`,
    `Local validator issues: ${JSON.stringify(localIssuePayload)}`
  ].join("\n");

  try {
    const raw = await params.llm.generate({
      system: "You are a strict narrative QA auditor. Return valid JSON only.",
      user: prompt
    });
    const parsed = tryParseAudit(raw);
    if (parsed) return { issues: parsed, mode: "llm" };
    return { issues: buildDeterministicAudit(params.localIssues), mode: "deterministic" };
  } catch {
    return { issues: buildDeterministicAudit(params.localIssues), mode: "deterministic" };
  }
}
