import type { GenerationInputV1 } from "../../generation/generationInput.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import type { LLMProvider } from "../../../providers/llm/factory.js";
import { getStrictOutline24 } from "../../generation/storyEngineV2.js";
import { generateCentralSymbol } from "../centralSymbol.js";
import { normalizeAnchors, normalizeFear, normalizePassions } from "../motifs/normalize.js";
import { planMotifs } from "../motifs/plan.js";
import { planAnchors } from "../motifs/anchorsPlan.js";
import { normalizeAnchorsFromGenerationInput } from "../inputs/normalizeAnchors.js";
import { applyDeterministicFallbackPatches } from "./fallbackPatch.js";
import {
  localValidateStory,
  reportToQaIssues,
  selectPagesForRefine
} from "./localValidate.js";
import { runLlmCritique } from "./llmCritique.js";
import { runRefinePages } from "./refinePages.js";
import { runRefinePass } from "./refinePass.js";
import {
  QA_MAX_CRITIQUE_CALLS,
  QA_MAX_ORDER_COST_EUR,
  QA_MAX_PAGES_TO_REFINE,
  QA_MAX_PASSES,
  QA_MAX_REFINE_CALLS,
  QA_EST_INPUT_TOKEN_COST_EUR,
  QA_EST_OUTPUT_TOKEN_COST_EUR
} from "./config.js";
import { type StoryQaIssue, validateStory } from "./validators.js";

function uniquePages(values: number[]): number[] {
  const next: number[] = [];
  const seen = new Set<number>();
  for (const value of values) {
    const page = Math.max(1, Math.min(24, Math.trunc(value)));
    if (seen.has(page)) continue;
    seen.add(page);
    next.push(page);
  }
  return next;
}

function normalizeIssuePageToStory(page: number, storyPageCount: number): number {
  const total = Math.max(1, Math.min(24, Math.trunc(storyPageCount || 12)));
  const safe = Math.max(1, Math.min(24, Math.trunc(page)));
  if (safe <= total) return safe;
  return Math.max(1, Math.min(total, Math.ceil((safe * total) / 24)));
}

function estimateTokens(text: string): number {
  return Math.ceil(String(text ?? "").length / 4);
}

function isTruthy(value: string | undefined): boolean {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function shouldRunSplitBatchRewrite(params: {
  mode: "sim" | "live";
  llm?: LLMProvider;
  story: StoryOutput;
}): boolean {
  if (params.mode !== "live" || !params.llm) return false;
  if (isTruthy(process.env.STORY_SPLIT_BATCH_REWRITE_DISABLED)) return false;
  return Array.isArray(params.story.pages) && params.story.pages.length >= 12;
}

async function runSplitBatchRewrite(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  mode: "sim" | "live";
  llm?: LLMProvider;
}): Promise<{
  story: StoryOutput;
  editedPages: number[];
  llmCalls: number;
  estimatedTokens: number;
  estimatedCostEur: number;
}> {
  if (!shouldRunSplitBatchRewrite(params)) {
    return { story: params.story, editedPages: [], llmCalls: 0, estimatedTokens: 0, estimatedCostEur: 0 };
  }

  let currentStory = params.story;
  const editedPages: number[] = [];
  let llmCalls = 0;
  let estimatedTokensUsed = 0;
  let estimatedCost = 0;
  const totalPages = Math.max(1, Math.min(24, Math.trunc(params.story.pages.length || 0)));
  const splitPoint = Math.max(1, Math.min(totalPages - 1, Math.ceil(totalPages / 2)));
  const pageBatches =
    totalPages <= 1
      ? [Array.from({ length: totalPages }, (_, i) => i + 1)]
      : [
          Array.from({ length: splitPoint }, (_, i) => i + 1),
          Array.from({ length: totalPages - splitPoint }, (_, i) => splitPoint + i + 1)
        ];

  for (const pagesToFix of pageBatches) {
    const existingPages = pagesToFix.filter((page) =>
      currentStory.pages.some((entry) => entry.page === page)
    );
    if (!existingPages.length) continue;

    const before = existingPages
      .map((page) => currentStory.pages.find((entry) => entry.page === page)?.text ?? "")
      .join("\n");

    const refined = await runRefinePass({
      story: currentStory,
      generationInput: params.generationInput,
      pagesToFix: existingPages,
      localIssues: [],
      auditIssues: [],
      mode: params.mode,
      llm: params.llm,
      deltaPercent: 35,
      maxPagesToFix: Math.max(1, existingPages.length),
      maxTotalChars: totalPages >= 24 ? 24000 : 16000,
      maxOutputTokens: totalPages >= 24 ? 4800 : 3200,
      temperature: 0.45
    });
    currentStory = refined.story;
    editedPages.push(...refined.editedPages);
    if (refined.mode === "llm") llmCalls += 1;

    const after = refined.editedPages
      .map((page) => currentStory.pages.find((entry) => entry.page === page)?.text ?? "")
      .join("\n");
    const inputTokens = estimateTokens(before);
    const outputTokens = estimateTokens(after);
    estimatedTokensUsed += inputTokens + outputTokens;
    estimatedCost +=
      inputTokens * QA_EST_INPUT_TOKEN_COST_EUR + outputTokens * QA_EST_OUTPUT_TOKEN_COST_EUR;
  }

  return {
    story: currentStory,
    editedPages: uniquePages(editedPages),
    llmCalls,
    estimatedTokens: estimatedTokensUsed,
    estimatedCostEur: Number(estimatedCost.toFixed(6))
  };
}

function mergeIssues(base: StoryQaIssue[], extra: StoryQaIssue[]): StoryQaIssue[] {
  const key = (issue: StoryQaIssue) => `${issue.code}@${issue.page}`;
  const map = new Map<string, StoryQaIssue>();
  for (const issue of [...base, ...extra]) {
    map.set(key(issue), issue);
  }
  return [...map.values()];
}

function mergeValidationIssues(
  storyIssues: StoryQaIssue[],
  localIssues: StoryQaIssue[]
): StoryQaIssue[] {
  return mergeIssues(storyIssues, localIssues);
}

function pagesFromStoryIssues(issues: StoryQaIssue[], storyPageCount: number): number[] {
  const pages = issues.map((issue) => normalizeIssuePageToStory(issue.page, storyPageCount));
  return uniquePages(pages).slice(0, QA_MAX_PAGES_TO_REFINE);
}

export type QaMetadataSummary = {
  qaComplete: boolean;
  passCount: number;
  critiqueCalls: number;
  refineCalls: number;
  refinedPages: number[];
  finalOk: boolean;
  remainingIssueCodes: string[];
  estimatedTokens: number;
  estimatedCostEur: number;
};

export type NarrativeQaLoopResult = {
  story: StoryOutput;
  metrics: {
    initialIssueCount: number;
    finalIssueCount: number;
    pagesRequested: number[];
    pagesEdited: number[];
    auditCalls: number;
    refineCalls: number;
    polishCalls: number;
    skipped: boolean;
    passCount: number;
    estimatedTokens: number;
    estimatedCostEur: number;
  };
  finalValidation: { ok: boolean; issues: StoryQaIssue[] };
  qaMetadata: QaMetadataSummary;
};

export async function runNarrativeQaLoop(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  mode: "sim" | "live";
  llm?: LLMProvider;
  existingQa?: Record<string, unknown> | null;
  force?: boolean;
}): Promise<NarrativeQaLoopResult> {
  const existingQa = params.existingQa && typeof params.existingQa === "object" ? params.existingQa : null;
  const existingComplete =
    existingQa &&
    (((existingQa as any).qaComplete === true || (existingQa as any).finalOk === true) &&
      !params.force);

  const symbol = generateCentralSymbol({
    universeId: params.generationInput.narrative.universeCategory,
    challengeId: params.generationInput.fear.toSolve,
    passions: [params.generationInput.passions.p1, params.generationInput.passions.p2],
    age: params.generationInput.child.age,
    locale: params.generationInput.languages.primary
  });
  const outline = getStrictOutline24(params.generationInput.book.climaxPagesCount, symbol);
  const fearMotif = normalizeFear(
    params.generationInput.fear.toSolve,
    params.generationInput.languages.primary
  );
  const passionMotifs = normalizePassions(
    [params.generationInput.passions.p1, params.generationInput.passions.p2],
    params.generationInput.languages.primary
  );
  const anchorMotif = normalizeAnchors({
    parentDisplayName: params.generationInput.anchors.parent.name,
    refugePhrase: params.generationInput.anchors.parent.phraseRefuge,
    anchorName:
      params.generationInput.anchors.comfortObject.name ??
      params.generationInput.anchors.pet.name ??
      null,
    anchorKind: params.generationInput.anchors.comfortObject.name
      ? String(params.generationInput.anchors.comfortObject.type ?? "")
      : String(params.generationInput.anchors.pet.type ?? ""),
    locale: params.generationInput.languages.primary
  });
  const motifPlan = planMotifs(
    outline.map((entry) => ({
      page: entry.page,
      narrativeBeat: entry.narrativeBeat,
      pace: entry.pace
    })),
    fearMotif,
    passionMotifs,
    anchorMotif
  );
  const normalizedAnchors = normalizeAnchorsFromGenerationInput({
    anchors: {
      parent: {
        name: params.generationInput.anchors.parent.name,
        phraseRefuge: params.generationInput.anchors.parent.phraseRefuge
      },
      comfortObject: { name: params.generationInput.anchors.comfortObject.name },
      pet: { name: params.generationInput.anchors.pet.name }
    },
    languages: { primary: params.generationInput.languages.primary }
  });
  const anchorsPlan = planAnchors(
    outline.map((entry) => ({ page: entry.page, narrativeBeat: entry.narrativeBeat }))
  );

  const validatorCtx = {
    age: params.generationInput.child.age,
    locale: params.generationInput.languages.primary ?? "fr",
    symbolName: symbol.symbolName,
    fearMotif,
    passionMotifs,
    motifPlan,
    refugePhrase: normalizedAnchors.refugePhrase ?? null,
    parentName: normalizedAnchors.parentName ?? null,
    doudouName: normalizedAnchors.doudouName ?? null,
    animalName: normalizedAnchors.animalName ?? null,
    refugePlanPages: anchorsPlan.refugePages.pages,
    anchorVoiceLines: anchorMotif.anchorVoiceLines
  };

  if (existingComplete) {
    const storyValidation = validateStory(params.story, validatorCtx);
    const localReport = localValidateStory({
      story: params.story,
      generationInput: params.generationInput
    });
    const mergedIssues = mergeValidationIssues(
      storyValidation.issues,
      reportToQaIssues(localReport, { includeWarnings: false })
    );
    const finalOk = storyValidation.ok && localReport.ok;
    return {
      story: params.story,
      metrics: {
        initialIssueCount: mergedIssues.length,
        finalIssueCount: mergedIssues.length,
        pagesRequested: [],
        pagesEdited: [],
        auditCalls: 0,
        refineCalls: 0,
        polishCalls: 0,
        skipped: true,
        passCount: 0,
        estimatedTokens: 0,
        estimatedCostEur: 0
      },
      finalValidation: { ok: finalOk, issues: mergedIssues },
      qaMetadata: {
        qaComplete: true,
        passCount: 0,
        critiqueCalls: 0,
        refineCalls: 0,
        refinedPages: [],
        finalOk,
        remainingIssueCodes: mergedIssues.map((issue) => issue.code),
        estimatedTokens: 0,
        estimatedCostEur: 0
      }
    };
  }

  let currentStory = params.story;
  let passCount = 1;
  let critiqueCalls = 0;
  let refineCalls = 0;
  let polishCalls = 0;
  let estimatedTokens = 0;
  let estimatedCostEur = 0;
  const editedPages: number[] = [];
  let pagesRequestedUsed: number[] = [];

  const splitRewrite = await runSplitBatchRewrite({
    story: currentStory,
    generationInput: params.generationInput,
    mode: params.mode,
    llm: params.llm
  });
  if (splitRewrite.editedPages.length) {
    currentStory = splitRewrite.story;
    editedPages.push(...splitRewrite.editedPages);
    polishCalls += splitRewrite.llmCalls;
    estimatedTokens += splitRewrite.estimatedTokens;
    estimatedCostEur += splitRewrite.estimatedCostEur;
  }

  const localInitial = localValidateStory({
    story: currentStory,
    generationInput: params.generationInput
  });
  const storyInitial = validateStory(currentStory, validatorCtx);
  const initialIssues = mergeValidationIssues(
    storyInitial.issues,
    reportToQaIssues(localInitial, { includeWarnings: false })
  );
  const initialOk = storyInitial.ok && localInitial.ok;

  if (!initialOk) {
    const critiqueAllowed = critiqueCalls < QA_MAX_CRITIQUE_CALLS && estimatedCostEur < QA_MAX_ORDER_COST_EUR;
    const critique = critiqueAllowed
      ? await runLlmCritique({
          story: currentStory,
          generationInput: params.generationInput,
          report: localInitial,
          mode: params.mode,
          llm: params.llm
        })
      : {
          ok: false,
          issues: [],
          refinePages: selectPagesForRefine(localInitial),
          mode: "deterministic" as const,
          usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostEur: 0 }
        };
    if (critiqueAllowed) critiqueCalls += 1;
    estimatedTokens += critique.usage.totalTokens;
    estimatedCostEur += critique.usage.estimatedCostEur;

    const fallbackPages = selectPagesForRefine(localInitial);
    const validatorPages = pagesFromStoryIssues(initialIssues, currentStory.pages.length);
    const pagesToRefine = validatorPages.length
      ? validatorPages.slice(0, QA_MAX_PAGES_TO_REFINE)
      : uniquePages([...critique.refinePages, ...fallbackPages]).slice(0, QA_MAX_PAGES_TO_REFINE);
    pagesRequestedUsed = pagesToRefine;

    const refineAllowed =
      refineCalls < QA_MAX_REFINE_CALLS &&
      pagesToRefine.length > 0 &&
      estimatedCostEur < QA_MAX_ORDER_COST_EUR;

    if (refineAllowed) {
      const refined = await runRefinePages({
        story: currentStory,
        generationInput: params.generationInput,
        symbolName: symbol.symbolName,
        pagesToRefine,
        localIssues: initialIssues,
        critique,
        mode: params.mode,
        llm: params.llm
      });
      currentStory = refined.story;
      refineCalls += 1;
      editedPages.push(...refined.editedPages);
      estimatedTokens += refined.usage.totalTokens;
      estimatedCostEur += refined.usage.estimatedCostEur;
    }
  }

  passCount = Math.min(QA_MAX_PASSES, 2);
  let localFinal = localValidateStory({
    story: currentStory,
    generationInput: params.generationInput
  });
  let storyFinal = validateStory(currentStory, validatorCtx);
  let finalIssues = mergeValidationIssues(
    storyFinal.issues,
    reportToQaIssues(localFinal, { includeWarnings: false })
  );

  if (!storyFinal.ok || !localFinal.ok) {
    const patched = applyDeterministicFallbackPatches({
      story: currentStory,
      generationInput: params.generationInput,
      issues: finalIssues
    });
    if (patched.patchedPages.length) {
      currentStory = patched.story;
      editedPages.push(...patched.patchedPages);
      localFinal = localValidateStory({
        story: currentStory,
        generationInput: params.generationInput
      });
      storyFinal = validateStory(currentStory, validatorCtx);
      finalIssues = mergeValidationIssues(
        storyFinal.issues,
        reportToQaIssues(localFinal, { includeWarnings: false })
      );
    }
  }

  const finalOk = storyFinal.ok && localFinal.ok;
  const uniqueEditedPages = uniquePages(editedPages);

  return {
    story: currentStory,
    metrics: {
      initialIssueCount: initialIssues.length,
      finalIssueCount: finalIssues.length,
      pagesRequested: pagesRequestedUsed,
      pagesEdited: uniqueEditedPages,
      auditCalls: critiqueCalls,
      refineCalls,
      polishCalls,
      skipped: false,
      passCount,
      estimatedTokens,
      estimatedCostEur: Number(estimatedCostEur.toFixed(6))
    },
    finalValidation: { ok: finalOk, issues: finalIssues },
    qaMetadata: {
      qaComplete: true,
      passCount,
      critiqueCalls,
      refineCalls,
      refinedPages: uniqueEditedPages,
      finalOk,
      remainingIssueCodes: [...new Set(finalIssues.map((issue) => issue.code))],
      estimatedTokens,
      estimatedCostEur: Number(estimatedCostEur.toFixed(6))
    }
  };
}
