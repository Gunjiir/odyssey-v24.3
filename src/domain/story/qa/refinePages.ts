import type { GenerationInputV1 } from "../../generation/generationInput.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import type { LLMProvider } from "../../../providers/llm/factory.js";
import {
  QA_EST_INPUT_TOKEN_COST_EUR,
  QA_EST_OUTPUT_TOKEN_COST_EUR,
  QA_MAX_PAGES_TO_REFINE,
  QA_REFINE_MAX_OUTPUT_TOKENS,
  QA_REFINE_MODEL
} from "./config.js";
import type { LlmCritiqueResult } from "./llmCritique.js";
import { runRefinePass } from "./refinePass.js";
import type { StoryQaIssue } from "./validators.js";

function clampPage(page: number): number {
  return Math.max(1, Math.min(24, Math.trunc(page)));
}

function normalizePageToStory(page: number, storyPageCount: number): number {
  const total = Math.max(1, Math.min(24, Math.trunc(storyPageCount || 12)));
  const safe = clampPage(page);
  if (safe <= total) return safe;
  return Math.max(1, Math.min(total, Math.ceil((safe * total) / 24)));
}

function estimateTokens(text: string): number {
  return Math.ceil(String(text ?? "").length / 4);
}

export async function runRefinePages(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  symbolName: string;
  pagesToRefine: number[];
  localIssues: StoryQaIssue[];
  critique: LlmCritiqueResult;
  mode: "sim" | "live";
  llm?: LLMProvider;
}): Promise<{
  story: StoryOutput;
  editedPages: number[];
  mode: "deterministic" | "llm";
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostEur: number;
  };
}> {
  const storyPageCount = params.story.pages.length;
  const pagesToFix = [
    ...new Set(params.pagesToRefine.map((page) => normalizePageToStory(page, storyPageCount)))
  ].slice(0, QA_MAX_PAGES_TO_REFINE);
  if (!pagesToFix.length) {
    return {
      story: params.story,
      editedPages: [],
      mode: "deterministic",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostEur: 0 }
    };
  }

  const critiqueIssuesByPage = params.critique.issues.flatMap((issue) =>
    issue.pages.map((page) => ({
      page: normalizePageToStory(page, storyPageCount),
      type: issue.code,
      note: issue.reason,
      fixHint: issue.fix.instruction
    }))
  );

  const beforeText = pagesToFix
    .map((page) => params.story.pages.find((entry) => entry.page === page)?.text ?? "")
    .join("\n");

  const refined = await runRefinePass({
    story: params.story,
    generationInput: params.generationInput,
    symbolName: params.symbolName,
    pagesToFix,
    localIssues: params.localIssues,
    auditIssues: critiqueIssuesByPage,
    mode: params.mode,
    llm: params.llm,
    maxOutputTokens: QA_REFINE_MAX_OUTPUT_TOKENS,
    model: QA_REFINE_MODEL,
    temperature: 0.5
  });

  const afterText = refined.editedPages
    .map((page) => refined.story.pages.find((entry) => entry.page === page)?.text ?? "")
    .join("\n");
  const inputTokens = estimateTokens(beforeText);
  const outputTokens = estimateTokens(afterText);
  const estimatedCostEur =
    inputTokens * QA_EST_INPUT_TOKEN_COST_EUR + outputTokens * QA_EST_OUTPUT_TOKEN_COST_EUR;

  return {
    story: refined.story,
    editedPages: refined.editedPages,
    mode: refined.mode,
    usage: {
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      estimatedCostEur
    }
  };
}
