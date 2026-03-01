import type { GenerationInputV1 } from "../../generation/generationInput.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import {
  applyV3QualityFloor,
  syncCompatTextIntoScenes,
  withCompatMirrorsV3
} from "../../generation/storyOutput.schema.js";
import type { LLMProvider } from "../../../providers/llm/factory.js";
import { getStrictOutline24 } from "../../generation/storyEngineV2.js";
import { generateCentralSymbol } from "../centralSymbol.js";
import { normalizeAnchors, normalizeFear, normalizePassions } from "../motifs/normalize.js";
import { planMotifs } from "../motifs/plan.js";
import { planAnchors } from "../motifs/anchorsPlan.js";
import { normalizeAnchorsFromGenerationInput } from "../inputs/normalizeAnchors.js";
import {
  getArchetypeBehaviorProfile,
  findUniverseCueMatches,
  getUniverseCohesionProfile
} from "../universeArchetypeBinding.js";
import { applyDeterministicFallbackPatches } from "./fallbackPatch.js";
import { ageProfile } from "../ageProfile.js";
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
  QA_MAX_RESCUE_CALLS,
  QA_MAX_ORDER_COST_EUR,
  QA_MAX_PAGES_TO_REFINE,
  QA_MAX_PASSES,
  QA_MAX_REFINE_CALLS,
  QA_EST_INPUT_TOKEN_COST_EUR,
  QA_EST_OUTPUT_TOKEN_COST_EUR
} from "./config.js";
import { countWords, type StoryQaIssue, validateStory } from "./validators.js";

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

function isLocalProseExpansionEnabled(): boolean {
  const explicit = String(process.env.LOCAL_PROSE_EXPANSION_ENABLED ?? "")
    .trim()
    .toLowerCase();
  if (explicit === "true" || explicit === "1" || explicit === "yes" || explicit === "on") {
    return true;
  }
  return String(process.env.ODYSSEY_SIM_MODE ?? "")
    .trim()
    .toLowerCase() === "true";
}

function shouldRunSplitBatchRewrite(params: {
  mode: "sim" | "live";
  llm?: LLMProvider;
  story: StoryOutput;
}): boolean {
  if (params.mode !== "live" || !params.llm) return false;
  if (!isTruthy(process.env.STORY_SPLIT_BATCH_REWRITE)) return false;
  if (isTruthy(process.env.STORY_SPLIT_BATCH_REWRITE_DISABLED)) return false;
  return Array.isArray(params.story.pages) && params.story.pages.length >= 12;
}

const NON_BLOCKING_FINAL_QA_CODES = new Set<StoryQaIssue["code"]>([
  "ENDING_SUBTLE_OPENING_MISSING",
  "UNIVERSE_COHESION_WEAK",
  "ARCHETYPE_BEHAVIOR_GENERIC",
  "PASSION_LABEL_OVERUSED",
  "PASSION_MOTIF_MISSING",
  "SYMBOL_LOW_OCCURRENCE",
  "SYMBOL_CONSECUTIVE",
  "SYMBOL_DIRECTION_LATE_MISSING",
  "SYMBOL_ENDING_ECHO_MISSING",
  "SYMBOL_EXPLAINED"
]);

export function isBlockingQaIssue(issue: Pick<StoryQaIssue, "code">): boolean {
  return !NON_BLOCKING_FINAL_QA_CODES.has(issue.code);
}

function blockingQaIssues(issues: StoryQaIssue[]): StoryQaIssue[] {
  return issues.filter(isBlockingQaIssue);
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

function pagesFromPriorityNarrativeIssues(issues: StoryQaIssue[], storyPageCount: number): number[] {
  return uniquePages(
    issues
      .filter((issue) => PRIORITY_NARRATIVE_RESCUE_CODES.has(issue.code))
      .map((issue) => normalizeIssuePageToStory(issue.page, storyPageCount))
  );
}

type QaRescueBatch = {
  label: "decision" | "ending" | "middle" | "opening";
  pages: number[];
  issueCodes: StoryQaIssue["code"][];
};

function buildQaRescueExtraConstraints(batch: QaRescueBatch, locale: string): string[] {
  const fr = locale.startsWith("fr");
  const constraints: string[] = [
    fr
      ? `Rescue batch ${batch.label}: corrige uniquement les pages ${batch.pages.join(", ")}.`
      : `Rescue batch ${batch.label}: fix only pages ${batch.pages.join(", ")}.`
  ];
  const codes = new Set(batch.issueCodes);
  if (codes.has("BANNED_REASSURANCE")) {
    constraints.push(
      fr
        ? "Supprime toute reassurance interdite type 'ne t'inquiete pas' ou 'tout ira bien'. Remplace par une incertitude calme et concrete."
        : "Remove banned reassurance such as 'don't worry' or 'everything will be fine'. Replace it with calm concrete uncertainty."
    );
  }
  if (codes.has("MISSING_DECISION")) {
    constraints.push(
      fr
        ? "Page decision: montre explicitement que l'enfant choisit d'agir lui-meme, sans sauvetage exterieur."
        : "Decision page: show explicitly that the child chooses to act without outside rescue."
    );
  }
  if (codes.has("FEAR_TRIGGER_MISSING") || codes.has("FEAR_DECISION_ACTION_MISSING")) {
    constraints.push(
      fr
        ? "Ajoute un declencheur de peur concret et une micro-action concrete liee a la decision ou au climax."
        : "Add a concrete fear trigger and a concrete micro-action tied to decision or climax."
    );
  }
  if (codes.has("PASSION_MOTIF_MISSING")) {
    constraints.push(
      fr
        ? "Integre au moins un motif passion concret et utile dans la scene, sans repeter le label de passion comme un slogan."
        : "Integrate at least one concrete, useful passion motif in the scene, without repeating the passion label like a slogan."
    );
  }
  if (
    codes.has("SYMBOL_MISSING_EARLY") ||
    codes.has("SYMBOL_LOW_OCCURRENCE") ||
    codes.has("SYMBOL_DIRECTION_LATE_MISSING") ||
    codes.has("SYMBOL_ENDING_ECHO_MISSING")
  ) {
    constraints.push(
      fr
        ? "Fais revenir le symbole comme repere naturel dans l'action, jamais comme explication meta."
        : "Bring back the symbol as a natural landmark in the action, never as meta explanation."
    );
  }
  constraints.push(
    fr
      ? "Garde la prose premium, 100% diégétique, sans meta, sans listes, sans directives."
      : "Keep the prose premium, fully in-world, with no meta, no lists, no directives."
  );
  return constraints;
}

function logQaRescueEvent(payload: Record<string, unknown>) {
  try {
    console.log(JSON.stringify({ event: "story_qa_rescue", ...payload }));
  } catch {
    // best effort only
  }
}

const RESCUE_BATCH_ORDER: Array<{ label: QaRescueBatch["label"]; range: [number, number] }> = [
  { label: "decision", range: [9, 10] },
  { label: "ending", range: [11, 12] },
  { label: "middle", range: [5, 8] },
  { label: "opening", range: [1, 4] }
];

const CROSS_PAGE_RESCUE_CODES = new Set<StoryQaIssue["code"]>([
  "SYMBOL_LOW_OCCURRENCE",
  "SYMBOL_MISSING_EARLY",
  "SYMBOL_DIRECTION_LATE_MISSING",
  "PASSION_MOTIF_MISSING",
  "UNIVERSE_COHESION_WEAK",
  "ARCHETYPE_BEHAVIOR_GENERIC",
  "ENDING_SUBTLE_OPENING_MISSING",
  "SYMBOL_ENDING_ECHO_MISSING"
]);

const PRIORITY_NARRATIVE_RESCUE_CODES = new Set<StoryQaIssue["code"]>([
  "BANNED_REASSURANCE",
  "MISSING_DECISION",
  "FEAR_TRIGGER_MISSING",
  "FEAR_DECISION_ACTION_MISSING",
  "PASSION_MOTIF_MISSING",
  "SYMBOL_MISSING_EARLY",
  "SYMBOL_LOW_OCCURRENCE",
  "SYMBOL_DIRECTION_LATE_MISSING",
  "SYMBOL_ENDING_ECHO_MISSING"
]);

function pagesForRescueRange(range: [number, number], storyPageCount: number): number[] {
  const [rawStart, rawEnd] = range;
  const start = normalizeIssuePageToStory(rawStart, storyPageCount);
  const end = normalizeIssuePageToStory(rawEnd, storyPageCount);
  const low = Math.max(1, Math.min(start, end));
  const high = Math.max(low, Math.max(start, end));
  return Array.from({ length: high - low + 1 }, (_, index) => low + index).filter(
    (page) => page >= 1 && page <= storyPageCount
  );
}

function selectIssuesForRescueBatch(
  issues: StoryQaIssue[],
  pages: number[],
  storyPageCount: number
): StoryQaIssue[] {
  const pageSet = new Set(pages);
  return issues.filter((issue) => {
    const normalizedPage = normalizeIssuePageToStory(issue.page, storyPageCount);
    return pageSet.has(normalizedPage) || CROSS_PAGE_RESCUE_CODES.has(issue.code);
  });
}

export function buildQaRescueBatches(issues: StoryQaIssue[], storyPageCount: number): QaRescueBatch[] {
  const normalizedIssues = issues.map((issue) => ({
    ...issue,
    page: normalizeIssuePageToStory(issue.page, storyPageCount)
  }));
  const batches: QaRescueBatch[] = [];
  for (const bucket of RESCUE_BATCH_ORDER) {
    const pages = pagesForRescueRange(bucket.range, storyPageCount);
    const pageSet = new Set(pages);
    const bucketIssues = normalizedIssues.filter((issue) => pageSet.has(issue.page));
    if (!bucketIssues.length) continue;
    batches.push({
      label: bucket.label,
      pages,
      issueCodes: [...new Set(bucketIssues.map((issue) => issue.code))]
    });
  }
  return batches.slice(0, QA_MAX_RESCUE_CALLS);
}

function rescueLabelForPage(page: number): QaRescueBatch["label"] {
  if (page <= 4) return "opening";
  if (page <= 8) return "middle";
  if (page <= 10) return "decision";
  return "ending";
}

export function buildExactQaRescueBatches(
  issues: StoryQaIssue[],
  storyPageCount: number
): QaRescueBatch[] {
  const normalizedIssues = issues
    .filter((issue) => PRIORITY_NARRATIVE_RESCUE_CODES.has(issue.code))
    .map((issue) => ({
      ...issue,
      page: normalizeIssuePageToStory(issue.page, storyPageCount)
    }));
  const byPage = new Map<number, StoryQaIssue[]>();
  for (const issue of normalizedIssues) {
    const list = byPage.get(issue.page) ?? [];
    list.push(issue);
    byPage.set(issue.page, list);
  }
  return [...byPage.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([page, pageIssues]) => ({
      label: rescueLabelForPage(page),
      pages: [page],
      issueCodes: [...new Set(pageIssues.map((issue) => issue.code))]
    }))
    .slice(0, QA_MAX_RESCUE_CALLS);
}

function ensureEndPunctuation(text: string): string {
  const next = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!next) return next;
  return /[.!?]$/.test(next) ? next : `${next}.`;
}

function trimToWordLimit(text: string, maxWords: number): string {
  if (maxWords <= 0) return "";
  const words = String(text ?? "").match(/\p{L}[\p{L}'-]*/gu) ?? [];
  if (words.length <= maxWords) return ensureEndPunctuation(String(text ?? ""));
  return ensureEndPunctuation(words.slice(0, maxWords).join(" "));
}

function escapeRegex(text: string): string {
  return String(text ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripLiteral(text: string, literal: string): string {
  const clean = String(literal ?? "").trim();
  if (!clean) return ensureEndPunctuation(text);
  return ensureEndPunctuation(
    String(text ?? "")
      .replace(new RegExp(escapeRegex(clean), "gi"), " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function countLiteralInPages(
  pages: Array<{ page: number; text: string }>,
  literal: string
): number {
  const clean = String(literal ?? "").trim();
  if (!clean) return 0;
  const regex = new RegExp(escapeRegex(clean), "gi");
  return pages.reduce((sum, page) => sum + ((String(page.text ?? "").match(regex) ?? []).length), 0);
}

function normalizeCueKey(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function buildUniverseCueLine(locale: string, cue: string): string {
  if (locale.startsWith("fr")) {
    return `Autour, ${cue} garde le monde concret.`;
  }
  return `Around them, ${cue} keeps the world concrete.`;
}

function buildUniverseCueBundleLine(locale: string, cues: string[]): string {
  const picked = cues.map((cue) => String(cue ?? "").trim()).filter(Boolean).slice(0, 2);
  if (!picked.length) return "";
  if (picked.length === 1) return buildUniverseCueLine(locale, picked[0]!);
  if (locale.startsWith("fr")) {
    return `Autour, ${picked[0]} et ${picked[1]} gardent le monde concret.`;
  }
  return `Around them, ${picked[0]} and ${picked[1]} keep the world concrete.`;
}

function normalizePagesToWordRange(params: {
  pages: Array<{ page: number; text: string }>;
  targetPages: Iterable<number>;
  profile: ReturnType<typeof ageProfile>;
  fillerPool: string[];
  endingPage?: number | null;
  endingLine?: string | null;
}): number[] {
  const targets = new Set<number>();
  for (const page of params.targetPages) {
    const safe = Math.max(1, Math.min(24, Math.trunc(page)));
    targets.add(safe);
  }
  if (!targets.size) return [];

  const changedPages = new Set<number>();
  const endingLine = String(params.endingLine ?? "").trim();
  const endingLineWords = endingLine ? countWords(endingLine) : 0;
  const endingPage = typeof params.endingPage === "number" ? params.endingPage : null;

  for (const page of params.pages) {
    if (!targets.has(page.page)) continue;
    const before = page.text;
    let nextText = ensureEndPunctuation(page.text);
    const reserveEndingWords = endingPage === page.page && endingLine ? endingLineWords : 0;
    const maxBaseWords = Math.max(1, params.profile.maxWordsPerSpread - reserveEndingWords);
    const hasEndingLine =
      endingPage === page.page &&
      endingLine &&
      nextText.toLowerCase().includes(endingLine.toLowerCase());

    let guard = 0;
    while (countWords(nextText) < params.profile.minWordsPerSpread && guard < params.fillerPool.length * 3) {
      const filler = params.fillerPool[guard % params.fillerPool.length]!;
      const remaining = params.profile.minWordsPerSpread - countWords(nextText);
      const candidate = trimToWordLimit(filler, remaining);
      const merged = ensureEndPunctuation(`${nextText} ${candidate}`);
      if (merged === nextText) break;
      nextText = merged;
      guard += 1;
    }

    if (countWords(nextText) > params.profile.maxWordsPerSpread) {
      if (hasEndingLine) {
        const withoutEnding = stripLiteral(nextText, endingLine);
        nextText = ensureEndPunctuation(
          `${trimToWordLimit(withoutEnding, maxBaseWords)} ${endingLine}`
        );
      } else {
        nextText = trimToWordLimit(nextText, params.profile.maxWordsPerSpread);
      }
    }

    if (page.text !== nextText) {
      page.text = nextText;
      changedPages.add(page.page);
    }
  }

  return [...changedPages].sort((a, b) => a - b);
}

function normalizePageToStory(page: number, storyPageCount: number): number {
  const total = Math.max(1, Math.min(24, Math.trunc(storyPageCount || 12)));
  const safe = Math.max(1, Math.min(24, Math.trunc(page)));
  if (safe <= total) return safe;
  return Math.max(1, Math.min(total, Math.ceil((safe * total) / 24)));
}

function ensureLastMileSymbolPlan(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  issues: StoryQaIssue[];
}): { story: StoryOutput; changedPages: number[] } {
  const issueCodes = new Set(params.issues.map((issue) => issue.code));
  const needsSymbolFix =
    issueCodes.has("SYMBOL_LOW_OCCURRENCE") ||
    issueCodes.has("SYMBOL_CONSECUTIVE") ||
    issueCodes.has("SYMBOL_ENDING_ECHO_MISSING") ||
    issueCodes.has("ENDING_SUBTLE_OPENING_MISSING");
  if (!needsSymbolFix) {
    return { story: params.story, changedPages: [] };
  }

  const locale = String(params.generationInput.languages.primary ?? "fr").toLowerCase();
  const profile = ageProfile(params.generationInput.child.age);
  const symbol = generateCentralSymbol({
    universeId: params.generationInput.narrative.universeCategory,
    challengeId: params.generationInput.fear.toSolve,
    passions: [params.generationInput.passions.p1, params.generationInput.passions.p2],
    age: params.generationInput.child.age,
    locale
  });
  const directionSymbol =
    String(symbol.directionSymbol ?? symbol.symbolName ?? "").trim() || "symbole";
  const directionTargets = [4, 18, 24]
    .map((page) => normalizePageToStory(page, params.story.pages.length))
    .filter((page, index, arr) => page >= 1 && page <= params.story.pages.length && arr.indexOf(page) === index);
  const lastPage = directionTargets[directionTargets.length - 1] ?? params.story.pages.length;
  const subtleOpeningLine = locale.startsWith("fr")
    ? "Au loin, une autre aube laisse encore quelque chose a apprendre."
    : "Beyond this moment, another dawn leaves more to learn.";
  const endingTail = `${subtleOpeningLine} *${directionSymbol}*`;
  const endingTailWords = countWords(endingTail);
  const directionLead = (page: number) =>
    locale.startsWith("fr")
      ? page === lastPage
        ? `${directionSymbol} guide encore le pas.`
        : `${directionSymbol} revient comme un repere discret.`
      : page === lastPage
      ? `${directionSymbol} still guides the next step.`
      : `${directionSymbol} returns as a quiet landmark.`;

  const nextPages = params.story.pages.map((page) => ({ ...page }));
  const changedPages = new Set<number>();

  for (const page of nextPages) {
    const before = page.text;
    page.text = stripLiteral(page.text, directionSymbol);
    if (Array.isArray(symbol.allowedAlternates)) {
      for (const alternate of symbol.allowedAlternates) {
        page.text = stripLiteral(page.text, alternate);
      }
    }
    page.text = page.text
      .replace(/\*([^*\n]+)\*/g, (_match, content) => String(content ?? "").trim())
      .replace(/\bEn echo final,[^.?!]*[.?!]/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    page.text = ensureEndPunctuation(page.text);
    if (page.text !== before) changedPages.add(page.page);
  }

  for (const targetPage of directionTargets) {
    const page = nextPages.find((entry) => entry.page === targetPage);
    if (!page) continue;
    const before = page.text;
    page.text = ensureEndPunctuation(`${directionLead(targetPage)} ${page.text}`);
    if (targetPage === lastPage) {
      const baseBudget = Math.max(1, profile.maxWordsPerSpread - endingTailWords);
      const baseText = countWords(page.text) > baseBudget ? trimToWordLimit(page.text, baseBudget) : page.text;
      page.text = ensureEndPunctuation(`${baseText} ${endingTail}`);
    }
    if (countWords(page.text) < profile.minWordsPerSpread) {
      const filler = locale.startsWith("fr")
        ? "Le lieu garde une lumiere et un rythme qui rendent le pas suivant plus lisible."
        : "The place keeps a light and a rhythm that make the next step easier to read.";
      while (countWords(page.text) < profile.minWordsPerSpread) {
        const remaining = profile.minWordsPerSpread - countWords(page.text);
        const candidate = trimToWordLimit(filler, remaining);
        const merged = ensureEndPunctuation(`${page.text} ${candidate}`);
        if (merged === page.text) break;
        page.text = merged;
      }
    }
    if (countWords(page.text) > profile.maxWordsPerSpread) {
      if (targetPage === lastPage) {
        const maxBase = Math.max(1, profile.maxWordsPerSpread - endingTailWords);
        page.text = ensureEndPunctuation(`${trimToWordLimit(page.text, maxBase)} ${endingTail}`);
      } else {
        page.text = trimToWordLimit(page.text, profile.maxWordsPerSpread);
      }
    }
    if (page.text !== before) changedPages.add(page.page);
  }

  if (!changedPages.size) {
    return { story: params.story, changedPages: [] };
  }

  return {
    story: syncCompatTextIntoScenes({ ...params.story, pages: nextPages }),
    changedPages: [...changedPages].sort((a, b) => a - b)
  };
}

function ensureLastMileAnchorItalics(params: {
  story: StoryOutput;
  issues: StoryQaIssue[];
  locale: string;
  targetPages: number[];
  approvedLines: string[];
}): { story: StoryOutput; changedPages: number[] } {
  const needsAnchorFix = params.issues.some((issue) => issue.code === "ANCHOR_ITALICS_COUNT_INVALID");
  if (!needsAnchorFix || !params.targetPages.length || !params.approvedLines.length) {
    return { story: params.story, changedPages: [] };
  }

  const nextPages = params.story.pages.map((page) => ({ ...page }));
  const changedPages = new Set<number>();

  for (const page of nextPages) {
    const before = page.text;
    page.text = ensureEndPunctuation(
      String(page.text ?? "")
        .replace(/\*([^*\n]+)\*/g, (_match, content) => String(content ?? "").trim())
        .replace(/\s+/g, " ")
        .trim()
    );
    if (page.text !== before) changedPages.add(page.page);
  }

  params.targetPages.slice(0, 2).forEach((pageNo, index) => {
    const page = nextPages.find((entry) => entry.page === pageNo);
    if (!page) return;
    const before = page.text;
    const voiceLine = params.approvedLines[index % params.approvedLines.length] ?? params.approvedLines[0];
    page.text = ensureEndPunctuation(`Dans son imagination, *${voiceLine}*. ${page.text}`);
    if (page.text !== before) changedPages.add(page.page);
  });

  if (!changedPages.size) {
    return { story: params.story, changedPages: [] };
  }

  return {
    story: syncCompatTextIntoScenes({ ...params.story, pages: nextPages }),
    changedPages: [...changedPages].sort((a, b) => a - b)
  };
}

function applyLastMileQaNormalization(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  issues: StoryQaIssue[];
}): { story: StoryOutput; changedPages: number[] } {
  const issueCodes = new Set(params.issues.map((issue) => issue.code));
  const supported = new Set<StoryQaIssue["code"]>([
    "WORD_UNDER_MIN",
    "WORD_OVER_MAX",
    "ENDING_SUBTLE_OPENING_MISSING",
    "SYMBOL_LOW_OCCURRENCE",
    "SYMBOL_CONSECUTIVE",
    "SYMBOL_ENDING_ECHO_MISSING",
    "PASSION_LABEL_OVERUSED",
    "UNIVERSE_COHESION_WEAK",
    "ARCHETYPE_BEHAVIOR_GENERIC"
  ]);
  const hasTargetIssue = params.issues.some((issue) => supported.has(issue.code));
  if (!params.issues.length || !hasTargetIssue) {
    return { story: params.story, changedPages: [] };
  }

  const locale = String(params.generationInput.languages.primary ?? "fr").toLowerCase();
  const profile = ageProfile(params.generationInput.child.age);
  const passionMotifs = normalizePassions(
    [params.generationInput.passions.p1, params.generationInput.passions.p2],
    locale
  );
  const passionLabels = passionMotifs
    .map((motif) => String(motif.label ?? "").trim())
    .filter(Boolean);
  const universeProfile = getUniverseCohesionProfile({
    universeId: params.generationInput.narrative.universeCategory,
    locale
  });
  const endingLine = locale.startsWith("fr")
    ? "Au loin, une autre aube laisse encore quelque chose a apprendre."
    : "Beyond this moment, another dawn leaves more to learn.";
  const fillerPool = locale.startsWith("fr")
    ? [
        "Le lieu garde pourtant une lumiere, un son et un rythme qui rendent le prochain geste plus lisible.",
        "L'enfant avance sans brusquer la scene, en observant un detail concret qui change vraiment la suite.",
        "Rien ne devient simple d'un coup, mais un appui discret aide a choisir le pas suivant avec plus de calme."
      ]
    : [
        "The place still keeps a light, a sound, and a rhythm that make the next move easier to read.",
        "The child moves without rushing the scene, watching one concrete detail that changes what comes next.",
        "Nothing becomes simple all at once, yet a quiet foothold helps the next step feel steadier."
      ];

  const issuePages = new Set(params.issues.map((issue) => normalizeIssuePageToStory(issue.page, params.story.pages.length)));
  const changedPages = new Set<number>();
  const nextPages = params.story.pages.map((page) => ({ ...page }));
  const lastPage = nextPages[nextPages.length - 1]?.page ?? 12;
  const universeRepairPages = new Set<number>();
  const archetypeRepairPages = new Set<number>();

  if (issueCodes.has("PASSION_LABEL_OVERUSED") && passionLabels.length) {
    const passionIssuePages = uniquePages(
      params.issues
        .filter((issue) => issue.code === "PASSION_LABEL_OVERUSED")
        .map((issue) => normalizeIssuePageToStory(issue.page, params.story.pages.length))
    );
    for (const label of passionLabels) {
      let total = countLiteralInPages(nextPages, label);
      if (total <= 2) continue;
      const targetPages = [
        ...passionIssuePages,
        ...nextPages.map((page) => page.page).sort((a, b) => b - a)
      ];
      for (const pageNo of targetPages) {
        if (total <= 2) break;
        const page = nextPages.find((entry) => entry.page === pageNo);
        if (!page) continue;
        const before = page.text;
        page.text = stripLiteral(page.text, label);
        if (page.text !== before) {
          changedPages.add(page.page);
          total = countLiteralInPages(nextPages, label);
        }
      }
    }
  }

  if (issueCodes.has("UNIVERSE_COHESION_WEAK")) {
    const collectMatchedCues = () => {
      const matches = new Set<string>();
      for (const page of nextPages) {
        for (const cue of findUniverseCueMatches(page.text ?? "", universeProfile)) {
          matches.add(normalizeCueKey(cue));
        }
      }
      return matches;
    };

    let matchedCues = collectMatchedCues();
    const universeIssuePages = uniquePages(
      params.issues
        .filter((issue) => issue.code === "UNIVERSE_COHESION_WEAK")
        .map((issue) => normalizeIssuePageToStory(issue.page, params.story.pages.length))
    );
    const universeSegment = uniquePages([
      ...universeIssuePages.flatMap((page) => [page - 1, page, page + 1]),
      normalizeIssuePageToStory(7, params.story.pages.length),
      normalizeIssuePageToStory(8, params.story.pages.length),
      normalizeIssuePageToStory(10, params.story.pages.length),
      normalizeIssuePageToStory(11, params.story.pages.length),
      lastPage
    ]).filter((page) => page >= 1 && page <= nextPages.length);
    for (const page of universeSegment) {
      universeRepairPages.add(page);
      issuePages.add(page);
    }
    const universeTargets = uniquePages([
      ...universeIssuePages,
      ...universeSegment,
      normalizeIssuePageToStory(10, params.story.pages.length),
      normalizeIssuePageToStory(11, params.story.pages.length),
      lastPage
    ]);
    for (const pageNo of universeTargets) {
      if (matchedCues.size >= 3) break;
      const page = nextPages.find((entry) => entry.page === pageNo);
      if (!page) continue;
      let innerGuard = 0;
      while (matchedCues.size < 3 && innerGuard < universeProfile.sensoryCues.length) {
        const missingCues = universeProfile.sensoryCues.filter(
          (cue) => !matchedCues.has(normalizeCueKey(cue))
        );
        if (!missingCues.length) break;
        const pageCueKeys = new Set(
          findUniverseCueMatches(page.text ?? "", universeProfile).map((cue) => normalizeCueKey(cue))
        );
        const cue = missingCues.find((entry) => !pageCueKeys.has(normalizeCueKey(entry)));
        if (!cue) break;
        const line = buildUniverseCueLine(locale, cue);
        const before = page.text;
        const baseLimit = Math.max(1, profile.maxWordsPerSpread - countWords(line));
        const baseText =
          countWords(page.text) > baseLimit ? trimToWordLimit(page.text, baseLimit) : ensureEndPunctuation(page.text);
        page.text = ensureEndPunctuation(`${baseText} ${line}`);
        matchedCues = collectMatchedCues();
        if (page.text !== before) {
          changedPages.add(page.page);
          issuePages.add(page.page);
        } else {
          break;
        }
        innerGuard += 1;
      }
    }
    if (matchedCues.size < 3) {
      for (const pageNo of universeTargets) {
        if (matchedCues.size >= 3) break;
        const page = nextPages.find((entry) => entry.page === pageNo);
        if (!page) continue;
        const missingCues = universeProfile.sensoryCues.filter(
          (cue) => !matchedCues.has(normalizeCueKey(cue))
        );
        const bundle = buildUniverseCueBundleLine(locale, missingCues);
        if (!bundle) continue;
        const before = page.text;
        const baseLimit = Math.max(1, profile.maxWordsPerSpread - countWords(bundle));
        const baseText =
          countWords(page.text) > baseLimit ? trimToWordLimit(page.text, baseLimit) : ensureEndPunctuation(page.text);
        page.text = ensureEndPunctuation(`${baseText} ${bundle}`);
        matchedCues = collectMatchedCues();
        if (page.text !== before) {
          changedPages.add(page.page);
          issuePages.add(page.page);
        }
      }
    }
  }

  if (issueCodes.has("ARCHETYPE_BEHAVIOR_GENERIC")) {
    const archetypeProfile = getArchetypeBehaviorProfile({
      archetypeId: params.generationInput.narrative.archetype,
      locale
    });
    const archetypeIssuePages = uniquePages(
      params.issues
        .filter((issue) => issue.code === "ARCHETYPE_BEHAVIOR_GENERIC")
        .map((issue) => normalizeIssuePageToStory(issue.page, params.story.pages.length))
    );
    const decisionTargets = uniquePages([
      ...archetypeIssuePages,
      normalizeIssuePageToStory(17, params.story.pages.length),
      normalizeIssuePageToStory(18, params.story.pages.length),
      normalizeIssuePageToStory(19, params.story.pages.length)
    ]);
    const actionLine = locale.startsWith("fr")
      ? `L'enfant ${archetypeProfile.decisionAction}.`
      : `The child ${archetypeProfile.decisionAction}.`;

    for (const pageNo of decisionTargets) {
      const safePage = Math.max(1, Math.min(nextPages.length, pageNo));
      archetypeRepairPages.add(safePage);
      issuePages.add(safePage);
    }

    const decisionPage = decisionTargets[0];
    if (decisionPage) {
      const page = nextPages.find((entry) => entry.page === decisionPage);
      if (page) {
        const lower = String(page.text ?? "").toLowerCase();
        const actionTokens = [
          archetypeProfile.decisionAction,
          archetypeProfile.microActions[0],
          archetypeProfile.climaxAction
        ]
          .filter(Boolean)
          .map((value) => String(value).toLowerCase());
        if (!actionTokens.some((token) => lower.includes(token))) {
          const before = page.text;
          const baseLimit = Math.max(1, profile.maxWordsPerSpread - countWords(actionLine));
          const baseText =
            countWords(page.text) > baseLimit ? trimToWordLimit(page.text, baseLimit) : ensureEndPunctuation(page.text);
          page.text = ensureEndPunctuation(`${baseText} ${actionLine}`);
          if (page.text !== before) {
            changedPages.add(page.page);
          }
        }
      }
    }
  }

  for (const changedPage of changedPages) {
    issuePages.add(changedPage);
  }

  for (const page of nextPages) {
    if (!issuePages.has(page.page) && !(page.page === lastPage && issueCodes.has("ENDING_SUBTLE_OPENING_MISSING"))) {
      continue;
    }
    let nextText = ensureEndPunctuation(page.text);
    if (page.page === lastPage && issueCodes.has("ENDING_SUBTLE_OPENING_MISSING")) {
      const lower = nextText.toLowerCase();
      if (!lower.includes("une autre aube") && !lower.includes("encore a apprendre")) {
        const baseLimit = Math.max(1, profile.maxWordsPerSpread - countWords(endingLine));
        nextText = ensureEndPunctuation(
          `${countWords(nextText) > baseLimit ? trimToWordLimit(nextText, baseLimit) : nextText} ${endingLine}`
        );
      }
    }
    let guard = 0;
    while (countWords(nextText) < profile.minWordsPerSpread && guard < fillerPool.length * 2) {
      const filler = fillerPool[guard % fillerPool.length]!;
      const remaining = profile.minWordsPerSpread - countWords(nextText);
      const candidate = trimToWordLimit(filler, remaining);
      nextText = ensureEndPunctuation(`${nextText} ${candidate}`);
      guard += 1;
    }
    if (countWords(nextText) > profile.maxWordsPerSpread) {
      nextText = trimToWordLimit(nextText, profile.maxWordsPerSpread);
    }
    if (nextText !== page.text) {
      page.text = nextText;
      changedPages.add(page.page);
    }
  }

  const normalizedWordPages = normalizePagesToWordRange({
    pages: nextPages,
    targetPages: uniquePages([...changedPages, ...universeRepairPages, ...archetypeRepairPages]),
    profile,
    fillerPool,
    endingPage: issueCodes.has("ENDING_SUBTLE_OPENING_MISSING") ? lastPage : null,
    endingLine: issueCodes.has("ENDING_SUBTLE_OPENING_MISSING") ? endingLine : null
  });
  for (const page of normalizedWordPages) {
    changedPages.add(page);
  }

  if (!changedPages.size) {
    return ensureLastMileSymbolPlan(params);
  }

  const normalized = {
    story: syncCompatTextIntoScenes({ ...params.story, pages: nextPages }),
    changedPages: [...changedPages].sort((a, b) => a - b)
  };
  const symbolNormalized = ensureLastMileSymbolPlan({
    story: normalized.story,
    generationInput: params.generationInput,
    issues: params.issues
  });
  if (!symbolNormalized.changedPages.length) {
    return normalized;
  }
  return {
    story: symbolNormalized.story,
    changedPages: uniquePages([...normalized.changedPages, ...symbolNormalized.changedPages])
  };
}

function applyV3QaFloorLastMile(params: {
  story: StoryOutput;
  issues: StoryQaIssue[];
}): { story: StoryOutput; changedPages: number[] } {
  const hasTargetIssue = params.issues.some(
    (issue) => issue.code === "WORD_UNDER_MIN" || issue.code === "ENDING_SUBTLE_OPENING_MISSING"
  );
  if (!hasTargetIssue || !Array.isArray(params.story.scenes) || !params.story.scenes.length) {
    return { story: params.story, changedPages: [] };
  }

  const synced = syncCompatTextIntoScenes(params.story);
  const core = {
    type: synced.type,
    title: synced.title,
    age_mode: synced.age_mode,
    universe_category: synced.universe_category,
    narrative_archetype: synced.narrative_archetype,
    hero: synced.hero,
    book: {
      total_spreads: synced.book.total_spreads,
      physical_pages: synced.book.physical_pages,
      pegi_level: synced.book.pegi_level
    },
    scenes: synced.scenes,
    climax_spreads: synced.climax_spreads,
    final_badge: synced.final_badge,
    closing_mantra: synced.closing_mantra,
    scene_summaries: synced.scene_summaries,
    safety: synced.safety
  } as const;

  const floored = withCompatMirrorsV3(applyV3QualityFloor(core));
  const changedPages = floored.pages
    .filter((page, index) => page.text !== synced.pages[index]?.text)
    .map((page) => page.page);

  return {
    story: floored,
    changedPages
  };
}

export type QaMetadataSummary = {
  qaComplete: boolean;
  passCount: number;
  critiqueCalls: number;
  refineCalls: number;
  rescueCalls?: number;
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
    rescueCalls: number;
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
  const anchorVoicePages = [
    ...new Set(
      anchorsPlan.imaginaryVoice.pages.map((page) =>
        normalizeIssuePageToStory(page, params.story.pages.length || 12)
      )
    )
  ].filter((page) => page >= 1 && page <= params.story.pages.length);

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
    const blockingIssues = blockingQaIssues(mergedIssues);
    const finalOk = blockingIssues.length === 0;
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
        rescueCalls: 0,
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
        rescueCalls: 0,
        refinedPages: [],
        finalOk,
        remainingIssueCodes: blockingIssues.map((issue) => issue.code),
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
  let rescueCalls = 0;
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

  if ((!storyFinal.ok || !localFinal.ok) && isLocalProseExpansionEnabled()) {
    for (let patchPass = 0; patchPass < 2; patchPass += 1) {
      const patched = applyDeterministicFallbackPatches({
        story: currentStory,
        generationInput: params.generationInput,
        issues: finalIssues
      });
      if (!patched.patchedPages.length) break;
      currentStory = syncCompatTextIntoScenes(patched.story);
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
      if (storyFinal.ok && localFinal.ok) break;
    }
  }

  if (!storyFinal.ok || !localFinal.ok) {
    for (let lastMilePass = 0; lastMilePass < 3; lastMilePass += 1) {
      const lastMile = applyLastMileQaNormalization({
        story: currentStory,
        generationInput: params.generationInput,
        issues: finalIssues
      });
      if (!lastMile.changedPages.length) break;
      currentStory = lastMile.story;
      editedPages.push(...lastMile.changedPages);
      localFinal = localValidateStory({
        story: currentStory,
        generationInput: params.generationInput
      });
      storyFinal = validateStory(currentStory, validatorCtx);
      finalIssues = mergeValidationIssues(
        storyFinal.issues,
        reportToQaIssues(localFinal, { includeWarnings: false })
      );
      if (storyFinal.ok && localFinal.ok) break;
    }
  }

  if (!storyFinal.ok || !localFinal.ok) {
    const v3Floor = applyV3QaFloorLastMile({
      story: currentStory,
      issues: finalIssues
    });
    if (v3Floor.changedPages.length) {
      currentStory = v3Floor.story;
      editedPages.push(...v3Floor.changedPages);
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

  if (!storyFinal.ok || !localFinal.ok) {
    const symbolLastMile = ensureLastMileSymbolPlan({
      story: currentStory,
      generationInput: params.generationInput,
      issues: finalIssues
    });
    if (symbolLastMile.changedPages.length) {
      currentStory = symbolLastMile.story;
      editedPages.push(...symbolLastMile.changedPages);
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

  if (!storyFinal.ok || !localFinal.ok) {
    const anchorLastMile = ensureLastMileAnchorItalics({
      story: currentStory,
      issues: finalIssues,
      locale: String(params.generationInput.languages.primary ?? "fr").toLowerCase(),
      targetPages: anchorVoicePages.slice(0, 2),
      approvedLines: anchorMotif.anchorVoiceLines.length
        ? anchorMotif.anchorVoiceLines
        : ["un pas doux suffit", "garde ton rythme, doucement"]
    });
    if (anchorLastMile.changedPages.length) {
      currentStory = anchorLastMile.story;
      editedPages.push(...anchorLastMile.changedPages);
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

  if (!storyFinal.ok || !localFinal.ok) {
    const densitySweep = applyLastMileQaNormalization({
      story: currentStory,
      generationInput: params.generationInput,
      issues: finalIssues.filter(
        (issue) =>
          issue.code === "WORD_UNDER_MIN" ||
          issue.code === "WORD_OVER_MAX" ||
          issue.code === "ENDING_SUBTLE_OPENING_MISSING"
      )
    });
    if (densitySweep.changedPages.length) {
      currentStory = densitySweep.story;
      editedPages.push(...densitySweep.changedPages);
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

  if (!storyFinal.ok || !localFinal.ok) {
    const priorityRescueIssues = finalIssues.filter((issue) =>
      PRIORITY_NARRATIVE_RESCUE_CODES.has(issue.code)
    );
    const locale = String(params.generationInput.languages.primary ?? "fr").toLowerCase();
    const exactPriorityBatches = buildExactQaRescueBatches(
      priorityRescueIssues,
      currentStory.pages.length
    );
    for (const batch of exactPriorityBatches) {
      if (rescueCalls >= QA_MAX_RESCUE_CALLS) break;
      if (params.mode !== "live" || !params.llm) break;
      const rescueIssues = selectIssuesForRescueBatch(
        priorityRescueIssues,
        batch.pages,
        currentStory.pages.length
      ).filter((issue) => normalizeIssuePageToStory(issue.page, currentStory.pages.length) === batch.pages[0]);
      if (!rescueIssues.length) continue;
      logQaRescueEvent({
        lane: "exact",
        label: batch.label,
        mode: "before",
        pages: batch.pages,
        issueCodes: [...new Set(rescueIssues.map((issue) => issue.code))],
        issueCountBefore: finalIssues.length,
        blockingCountBefore: blockingQaIssues(finalIssues).length,
        rescueCalls
      });
      const rescued = await runRefinePass({
        story: currentStory,
        generationInput: params.generationInput,
        pagesToFix: batch.pages,
        localIssues: rescueIssues,
        auditIssues: [],
        mode: params.mode,
        llm: params.llm,
        deltaPercent: 28,
        maxPagesToFix: 1,
        maxTotalChars: 5000,
        maxOutputTokens: 1800,
        temperature: 0.2,
        extraConstraints: [
          ...buildQaRescueExtraConstraints(batch, locale),
          locale.startsWith("fr")
            ? `Corrige uniquement la page ${batch.pages[0]}. Ne touche a aucune autre page.`
            : `Fix only page ${batch.pages[0]}. Do not touch any other page.`,
          locale.startsWith("fr")
            ? "Fais disparaitre exactement les issues listees sur cette page, sans raccourcir le texte."
            : "Remove exactly the listed issues on this page, without shortening the text."
        ]
      });
      logQaRescueEvent({
        lane: "exact",
        label: batch.label,
        mode: rescued.mode,
        pages: batch.pages,
        editedPages: rescued.editedPages,
        issueCodes: [...new Set(rescueIssues.map((issue) => issue.code))]
      });
      if (rescued.mode === "llm") rescueCalls += 1;
      if (!rescued.editedPages.length) continue;
      currentStory = rescued.story;
      editedPages.push(...rescued.editedPages);
      localFinal = localValidateStory({
        story: currentStory,
        generationInput: params.generationInput
      });
      storyFinal = validateStory(currentStory, validatorCtx);
      finalIssues = mergeValidationIssues(
        storyFinal.issues,
        reportToQaIssues(localFinal, { includeWarnings: false })
      );
      logQaRescueEvent({
        lane: "exact",
        label: batch.label,
        mode: "after",
        editedPages: rescued.editedPages,
        issueCountAfter: finalIssues.length,
        blockingCountAfter: blockingQaIssues(finalIssues).length,
        finalOk: storyFinal.ok && localFinal.ok
      });
      if (storyFinal.ok && localFinal.ok) break;
    }
  }

  if (!storyFinal.ok || !localFinal.ok) {
    const priorityRescueIssues = finalIssues.filter((issue) =>
      PRIORITY_NARRATIVE_RESCUE_CODES.has(issue.code)
    );
    const locale = String(params.generationInput.languages.primary ?? "fr").toLowerCase();
    const priorityRescueBatches = buildQaRescueBatches(priorityRescueIssues, currentStory.pages.length);
    for (const batch of priorityRescueBatches) {
      if (rescueCalls >= QA_MAX_RESCUE_CALLS) break;
      if (params.mode !== "live" || !params.llm) break;
      const rescueIssues = selectIssuesForRescueBatch(
        priorityRescueIssues,
        batch.pages,
        currentStory.pages.length
      );
      if (!rescueIssues.length) continue;
      logQaRescueEvent({
        lane: "priority",
        label: batch.label,
        mode: "before",
        pages: batch.pages,
        issueCodes: [...new Set(rescueIssues.map((issue) => issue.code))],
        issueCountBefore: finalIssues.length,
        blockingCountBefore: blockingQaIssues(finalIssues).length,
        rescueCalls
      });
      const rescued = await runRefinePass({
        story: currentStory,
        generationInput: params.generationInput,
        pagesToFix: batch.pages,
        localIssues: rescueIssues,
        auditIssues: [],
        mode: params.mode,
        llm: params.llm,
        deltaPercent: 45,
        maxPagesToFix: batch.pages.length,
        maxTotalChars: batch.pages.length <= 2 ? 8000 : 12000,
        maxOutputTokens: batch.pages.length <= 2 ? 2600 : 3600,
        temperature: 0.3,
        extraConstraints: [
          ...buildQaRescueExtraConstraints(batch, locale),
          locale.startsWith("fr")
            ? "Cette passe est prioritaire: resous les issues narrative/fear/symbol/passion indiquees avant toute autre retouche."
            : "This pass is priority: resolve the listed narrative/fear/symbol/passion issues before any other edits."
        ]
      });
      logQaRescueEvent({
        lane: "priority",
        label: batch.label,
        mode: rescued.mode,
        pages: batch.pages,
        editedPages: rescued.editedPages,
        issueCodes: [...new Set(rescueIssues.map((issue) => issue.code))]
      });
      if (rescued.mode === "llm") rescueCalls += 1;
      if (!rescued.editedPages.length) continue;
      currentStory = rescued.story;
      editedPages.push(...rescued.editedPages);
      localFinal = localValidateStory({
        story: currentStory,
        generationInput: params.generationInput
      });
      storyFinal = validateStory(currentStory, validatorCtx);
      finalIssues = mergeValidationIssues(
        storyFinal.issues,
        reportToQaIssues(localFinal, { includeWarnings: false })
      );
      logQaRescueEvent({
        lane: "priority",
        label: batch.label,
        mode: "after",
        editedPages: rescued.editedPages,
        issueCountAfter: finalIssues.length,
        blockingCountAfter: blockingQaIssues(finalIssues).length,
        finalOk: storyFinal.ok && localFinal.ok
      });
      if (storyFinal.ok && localFinal.ok) break;
    }
  }

  if (!storyFinal.ok || !localFinal.ok) {
    const rescueBatches = buildQaRescueBatches(finalIssues, currentStory.pages.length);
    const locale = String(params.generationInput.languages.primary ?? "fr").toLowerCase();
    for (const batch of rescueBatches) {
      if (rescueCalls >= QA_MAX_RESCUE_CALLS) break;
      if (params.mode !== "live" || !params.llm) break;
      if (estimatedCostEur >= QA_MAX_ORDER_COST_EUR) break;
      const rescueIssues = selectIssuesForRescueBatch(finalIssues, batch.pages, currentStory.pages.length);
      if (!rescueIssues.length) continue;
      logQaRescueEvent({
        lane: "general",
        label: batch.label,
        mode: "before",
        pages: batch.pages,
        issueCodes: [...new Set(rescueIssues.map((issue) => issue.code))],
        issueCountBefore: finalIssues.length,
        blockingCountBefore: blockingQaIssues(finalIssues).length,
        rescueCalls
      });
      const rescued = await runRefinePass({
        story: currentStory,
        generationInput: params.generationInput,
        pagesToFix: batch.pages,
        localIssues: rescueIssues,
        auditIssues: [],
        mode: params.mode,
        llm: params.llm,
        deltaPercent: 35,
        maxPagesToFix: batch.pages.length,
        maxTotalChars: batch.pages.length <= 2 ? 7000 : 11000,
        maxOutputTokens: batch.pages.length <= 2 ? 2200 : 3200,
        temperature: 0.35,
        extraConstraints: buildQaRescueExtraConstraints(batch, locale)
      });
      logQaRescueEvent({
        lane: "general",
        label: batch.label,
        mode: rescued.mode,
        pages: batch.pages,
        editedPages: rescued.editedPages,
        issueCodes: [...new Set(rescueIssues.map((issue) => issue.code))]
      });
      if (rescued.mode === "llm") rescueCalls += 1;
      if (!rescued.editedPages.length) continue;
      currentStory = rescued.story;
      editedPages.push(...rescued.editedPages);
      localFinal = localValidateStory({
        story: currentStory,
        generationInput: params.generationInput
      });
      storyFinal = validateStory(currentStory, validatorCtx);
      finalIssues = mergeValidationIssues(
        storyFinal.issues,
        reportToQaIssues(localFinal, { includeWarnings: false })
      );
      logQaRescueEvent({
        lane: "general",
        label: batch.label,
        mode: "after",
        editedPages: rescued.editedPages,
        issueCountAfter: finalIssues.length,
        blockingCountAfter: blockingQaIssues(finalIssues).length,
        finalOk: storyFinal.ok && localFinal.ok
      });
      if (storyFinal.ok && localFinal.ok) break;
    }
  }

  if (!storyFinal.ok || !localFinal.ok) {
    const finalPriorityIssues = finalIssues.filter((issue) =>
      PRIORITY_NARRATIVE_RESCUE_CODES.has(issue.code)
    );
    const finalPriorityPages = pagesFromPriorityNarrativeIssues(
      finalPriorityIssues,
      currentStory.pages.length
    );
    if (
      finalPriorityIssues.length &&
      finalPriorityPages.length &&
      rescueCalls < QA_MAX_RESCUE_CALLS &&
      params.mode === "live" &&
      params.llm
    ) {
      const locale = String(params.generationInput.languages.primary ?? "fr").toLowerCase();
      logQaRescueEvent({
        lane: "mandatory",
        label: "final",
        mode: "before",
        pages: finalPriorityPages,
        issueCodes: [...new Set(finalPriorityIssues.map((issue) => issue.code))],
        issueCountBefore: finalIssues.length,
        blockingCountBefore: blockingQaIssues(finalIssues).length,
        rescueCalls
      });
      const rescued = await runRefinePass({
        story: currentStory,
        generationInput: params.generationInput,
        pagesToFix: finalPriorityPages,
        localIssues: finalPriorityIssues,
        auditIssues: [],
        mode: params.mode,
        llm: params.llm,
        deltaPercent: 55,
        maxPagesToFix: finalPriorityPages.length,
        maxTotalChars: 16000,
        maxOutputTokens: 4200,
        temperature: 0.25,
        extraConstraints: [
          locale.startsWith("fr")
            ? `Derniere passe obligatoire: corrige exactement les pages ${finalPriorityPages.join(
                ", "
              )} pour faire disparaitre toutes les issues restantes.`
            : `Final mandatory pass: fix exactly pages ${finalPriorityPages.join(
                ", "
              )} so all remaining issues disappear.`,
          locale.startsWith("fr")
            ? "Ne laisse aucune issue narrative/fear/symbol/passion restante sur ces pages."
            : "Leave no remaining narrative/fear/symbol/passion issue on these pages.",
          locale.startsWith("fr")
            ? "Ne reecris pas les autres pages."
            : "Do not rewrite the other pages."
        ]
      });
      logQaRescueEvent({
        lane: "mandatory",
        label: "final",
        mode: rescued.mode,
        pages: finalPriorityPages,
        editedPages: rescued.editedPages,
        issueCodes: [...new Set(finalPriorityIssues.map((issue) => issue.code))]
      });
      if (rescued.mode === "llm") rescueCalls += 1;
      if (rescued.editedPages.length) {
        currentStory = rescued.story;
        editedPages.push(...rescued.editedPages);
        localFinal = localValidateStory({
          story: currentStory,
          generationInput: params.generationInput
        });
        storyFinal = validateStory(currentStory, validatorCtx);
        finalIssues = mergeValidationIssues(
          storyFinal.issues,
          reportToQaIssues(localFinal, { includeWarnings: false })
        );
        logQaRescueEvent({
          lane: "mandatory",
          label: "final",
          mode: "after",
          editedPages: rescued.editedPages,
          issueCountAfter: finalIssues.length,
          blockingCountAfter: blockingQaIssues(finalIssues).length,
          finalOk: storyFinal.ok && localFinal.ok
        });
      }
    }
  }

  const blockingIssues = blockingQaIssues(finalIssues);
  const finalOk = blockingIssues.length === 0;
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
      rescueCalls,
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
      rescueCalls,
      refinedPages: uniqueEditedPages,
      finalOk,
      remainingIssueCodes: [...new Set(blockingIssues.map((issue) => issue.code))],
      estimatedTokens,
      estimatedCostEur: Number(estimatedCostEur.toFixed(6))
    }
  };
}
