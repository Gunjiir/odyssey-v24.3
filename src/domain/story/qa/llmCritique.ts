import type { GenerationInputV1 } from "../../generation/generationInput.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import type { LLMProvider } from "../../../providers/llm/factory.js";
import {
  QA_CRITIQUE_MAX_OUTPUT_TOKENS,
  QA_CRITIQUE_MODEL,
  QA_EST_INPUT_TOKEN_COST_EUR,
  QA_EST_OUTPUT_TOKEN_COST_EUR,
  QA_MAX_PAGE_CHARS,
  QA_MAX_PAGES_TO_REFINE,
  QA_MAX_TOTAL_CHARS
} from "./config.js";
import type { LocalValidationIssue, StoryValidationReport } from "./localValidate.js";
import { selectPagesForRefine } from "./localValidate.js";

export type CritiqueIssue = {
  code: string;
  severity: "FAIL" | "WARN";
  pages: number[];
  reason: string;
  fix: {
    instruction: string;
    mustInclude: string[];
    mustAvoid: string[];
  };
};

export type LlmCritiqueResult = {
  ok: boolean;
  issues: CritiqueIssue[];
  refinePages: number[];
  mode: "deterministic" | "llm";
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostEur: number;
  };
};

function clampPage(page: number): number {
  return Math.max(1, Math.min(24, Math.trunc(page)));
}

function estimateTokens(text: string): number {
  return Math.ceil(String(text ?? "").length / 4);
}

function usageFor(prompt: string, output: string) {
  const inputTokens = estimateTokens(prompt);
  const outputTokens = estimateTokens(output);
  const estimatedCostEur =
    inputTokens * QA_EST_INPUT_TOKEN_COST_EUR + outputTokens * QA_EST_OUTPUT_TOKEN_COST_EUR;
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    estimatedCostEur
  };
}

function truncateText(text: string): string {
  return String(text ?? "").replace(/\s+/g, " ").trim().slice(0, QA_MAX_PAGE_CHARS);
}

function refinePagesFromIssues(issues: CritiqueIssue[]): number[] {
  const pages: number[] = [];
  const seen = new Set<number>();
  for (const issue of issues) {
    for (const page of issue.pages) {
      const safe = clampPage(page);
      if (seen.has(safe)) continue;
      seen.add(safe);
      pages.push(safe);
      if (pages.length >= QA_MAX_PAGES_TO_REFINE) return pages;
    }
  }
  return pages;
}

function fixForIssue(issue: LocalValidationIssue): CritiqueIssue["fix"] {
  if (issue.code.startsWith("REFUGE")) {
    return {
      instruction: "Place the refuge phrase on target beats as a grounding action cue.",
      mustInclude: ["Use the refuge phrase verbatim on required beat pages."],
      mustAvoid: ["Do not repeat refuge phrase on consecutive pages."]
    };
  }
  if (issue.code.startsWith("ANCHOR_ITALIC")) {
    return {
      instruction: "Keep imaginary voice lines short and calm in italics.",
      mustInclude: ["Use *...* format.", "Keep each italic line <= 8 words."],
      mustAvoid: ["No literal speaking creature.", "No problem-solving claim in voice lines."]
    };
  }
  if (issue.code === "FLAT_REASSURANCE_LOOP") {
    return {
      instruction: "Replace reassurance loops with action-based progression.",
      mustInclude: ["Keep uncertainty present and show a concrete action."],
      mustAvoid: ["tout ira bien", "n'aie pas peur", "everything will be fine"]
    };
  }
  if (issue.code === "META_TEXT_LEAK") {
    return {
      instruction: "Rewrite as pure in-world narrative prose only.",
      mustInclude: ["Keep only story action/perception on this page."],
      mustAvoid: ["No beat labels.", "No prompt/template instructions.", "No sceneIntent/externalChallenge/internalChallenge text."]
    };
  }
  if (issue.code === "LANGUAGE_LEAK_FR") {
    return {
      instruction: "Rewrite this page entirely in French.",
      mustInclude: ["Natural French prose only."],
      mustAvoid: ["No English words or mixed-language fragments."]
    };
  }
  if (issue.code === "BADGE_REWARD_LEAK") {
    return {
      instruction: "Remove badge/reward framing and keep nuanced emotional action.",
      mustInclude: ["Keep the scene grounded in actions/choices."],
      mustAvoid: ["badge", "medaille", "recompense", "coeur vaillant"]
    };
  }
  if (issue.code.startsWith("PASSION_") || issue.code.startsWith("FEAR_")) {
    return {
      instruction: "Integrate motifs through actions/objects/metaphors on target beats.",
      mustInclude: ["Add one motif-linked action on this page if relevant."],
      mustAvoid: ["Do not list motifs as keywords."]
    };
  }
  if (issue.code === "UNIVERSE_COHESION_WEAK") {
    return {
      instruction: "Strengthen universe cohesion with native sensory details and physical obstacles.",
      mustInclude: ["Add at least one world-specific cue tied to scene action."],
      mustAvoid: ["Do not use a neutral interchangeable setting."]
    };
  }
  if (issue.code === "ARCHETYPE_BEHAVIOR_GENERIC") {
    return {
      instruction: "Make behavior archetype-specific through concrete micro-actions and decision posture.",
      mustInclude: ["Add one archetype-aligned action on this page."],
      mustAvoid: ["Do not describe a generic neutral reaction."]
    };
  }
  if (issue.code.startsWith("SYMBOL_")) {
    return {
      instruction: "Adjust symbolic cues on this page only: subtle mention, no explanation, no repetition loop.",
      mustInclude: ["Keep symbol references suggestive and concise."],
      mustAvoid: ["Do not explain symbolism directly.", "No consecutive-page repetition."]
    };
  }
  return {
    instruction: "Refine only this page while preserving beat and continuity.",
    mustInclude: [],
    mustAvoid: ["Do not rewrite the whole story."]
  };
}

function deterministicCritique(report: StoryValidationReport): LlmCritiqueResult {
  const issues: CritiqueIssue[] = report.issues.map((issue) => ({
    code: issue.code,
    severity: issue.severity,
    pages: (issue.pages ?? [12]).map(clampPage),
    reason: issue.message,
    fix: fixForIssue(issue)
  }));
  return {
    ok: !issues.some((issue) => issue.severity === "FAIL"),
    issues,
    refinePages: selectPagesForRefine(report).slice(0, QA_MAX_PAGES_TO_REFINE),
    mode: "deterministic",
    usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostEur: 0 }
  };
}

function safeArray<T>(value: unknown, mapper: (item: unknown) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  const out: T[] = [];
  for (const item of value) {
    const mapped = mapper(item);
    if (mapped) out.push(mapped);
  }
  return out;
}

function parseCritiqueJson(raw: string): { issues: CritiqueIssue[]; refinePages: number[] } | null {
  try {
    const parsed = JSON.parse(String(raw ?? "").trim()) as any;
    const issues = safeArray(parsed?.issues, (item) => {
      const source = (item ?? {}) as Record<string, any>;
      const code = String(source.code ?? "").trim();
      if (!code) return null;
      const severity = String(source.severity ?? "WARN").toUpperCase() === "FAIL" ? "FAIL" : "WARN";
      const pages = safeArray(source.pages, (entry) => {
        const page = clampPage(Number(entry));
        return Number.isFinite(page) ? page : null;
      });
      const fix = (source.fix ?? {}) as Record<string, any>;
      const instruction = String(fix.instruction ?? "").trim();
      return {
        code,
        severity,
        pages: pages.length ? pages.slice(0, QA_MAX_PAGES_TO_REFINE) : [12],
        reason: String(source.reason ?? "").trim() || "Targeted quality issue detected.",
        fix: {
          instruction: instruction || "Apply a page-level targeted rewrite only.",
          mustInclude: safeArray(fix.mustInclude, (entry) => {
            const text = String(entry ?? "").trim();
            return text ? text : null;
          }),
          mustAvoid: safeArray(fix.mustAvoid, (entry) => {
            const text = String(entry ?? "").trim();
            return text ? text : null;
          })
        }
      } satisfies CritiqueIssue;
    });
    if (!issues.length) return null;
    const refinePages = safeArray(parsed?.refinePages, (entry) => {
      const page = clampPage(Number(entry));
      return Number.isFinite(page) ? page : null;
    }).slice(0, QA_MAX_PAGES_TO_REFINE);
    return { issues, refinePages: refinePages.length ? refinePages : refinePagesFromIssues(issues) };
  } catch {
    return null;
  }
}

export async function runLlmCritique(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  report: StoryValidationReport;
  mode: "sim" | "live";
  llm?: LLMProvider;
}): Promise<LlmCritiqueResult> {
  if (params.mode === "sim" || !params.llm) {
    return deterministicCritique(params.report);
  }

  const candidatePages = selectPagesForRefine(params.report);
  const pagesPayload: Array<{ page: number; text: string }> = [];
  let chars = 0;
  for (const pageNumber of candidatePages) {
    const page = params.story.pages.find((entry) => entry.page === pageNumber);
    if (!page) continue;
    const text = truncateText(page.text ?? "");
    chars += text.length;
    if (chars > QA_MAX_TOTAL_CHARS) break;
    pagesPayload.push({ page: pageNumber, text });
  }

  const prompt = [
    "Return JSON only.",
    "You are a strict story QA critic.",
    "Never propose full-book rewrites. Only page-level fixes.",
    "Output schema:",
    '{"ok":false,"issues":[{"code":"REFUGE_MISSING","severity":"FAIL","pages":[14],"reason":"...","fix":{"instruction":"...","mustInclude":["..."],"mustAvoid":["..."]}}],"refinePages":[14]}',
    `Locale: ${params.generationInput.languages.primary ?? "fr"}`,
    `Age: ${params.generationInput.child.age}`,
    `Universe: ${params.generationInput.narrative.universeCategory ?? "FOREST"}`,
    `Archetype: ${params.generationInput.narrative.archetype ?? "tiny_explorer"}`,
    `Candidate pages: ${JSON.stringify(pagesPayload)}`,
    `Local issues: ${JSON.stringify(
      params.report.issues.map((issue) => ({
        code: issue.code,
        severity: issue.severity,
        pages: issue.pages ?? [],
        message: issue.message
      }))
    )}`,
    "Rules: no reassurance loops, no moralizing, avoid restricted wording, child remains protagonist.",
    "Rules: no meta-template text in story prose, no beat labels in page text, no sceneIntent/externalChallenge/internalChallenge labels in prose.",
    "If locale is FR, enforce French-only prose.",
    `refinePages max: ${QA_MAX_PAGES_TO_REFINE}`
  ].join("\n");

  try {
    const raw = await params.llm.generate({
      system: "You are a precision narrative critic. Return strict JSON only.",
      user: prompt,
      model: QA_CRITIQUE_MODEL,
      temperature: 0.25,
      maxOutputTokens: QA_CRITIQUE_MAX_OUTPUT_TOKENS
    });
    const parsed = parseCritiqueJson(raw);
    if (!parsed) {
      return deterministicCritique(params.report);
    }
    const usage = usageFor(prompt, raw);
    return {
      ok: !parsed.issues.some((issue) => issue.severity === "FAIL"),
      issues: parsed.issues,
      refinePages: parsed.refinePages.slice(0, QA_MAX_PAGES_TO_REFINE),
      mode: "llm",
      usage
    };
  } catch {
    return deterministicCritique(params.report);
  }
}
