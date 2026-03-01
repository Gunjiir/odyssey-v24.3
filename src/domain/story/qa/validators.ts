import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import { ageProfile, storyWordWindowForProfile } from "../ageProfile.js";
import {
  countLiteralOccurrences,
  planRefugeInsertions
} from "../refuge.js";
import type { FearMotif, PassionMotif } from "../motifs/normalize.js";
import type { MotifPlan } from "../motifs/plan.js";
import {
  validateAnchorItalics,
  validateAnchorName as validateAnchorNameMotif,
  validateFearPassionIntegration as validateFearPassionIntegrationMotif,
  validateParentName as validateParentNameMotif,
  validateRefugePhrase as validateRefugePhraseMotif
} from "../motifs/validate.js";
import {
  hasBadgeLeak,
  hasEnglishLeak,
  hasMetaLeak,
  sanitizeNarrativeText
} from "../sanitize/sanitizePageText.js";
import { QA_MAX_PAGES_TO_FIX } from "./config.js";

export type StoryQaIssue = {
  page: number;
  code:
    | "WORD_UNDER_MIN"
    | "WORD_OVER_MAX"
    | "BANNED_REASSURANCE"
    | "MISSING_FAILED_ATTEMPT"
    | "MISSING_DECISION"
    | "ENDING_FEAR_ERASED"
    | "ENDING_SUBTLE_OPENING_MISSING"
    | "SYMBOL_MISSING_EARLY"
    | "SYMBOL_LOW_OCCURRENCE"
    | "SYMBOL_CONSECUTIVE"
    | "SYMBOL_DIRECTION_LATE_MISSING"
    | "SYMBOL_ENDING_ECHO_MISSING"
    | "SYMBOL_EXPLAINED"
    | "FEAR_TRIGGER_MISSING"
    | "FEAR_DECISION_ACTION_MISSING"
    | "PASSION_MOTIF_MISSING"
    | "PASSION_LABEL_OVERUSED"
    | "UNIVERSE_COHESION_WEAK"
    | "ARCHETYPE_BEHAVIOR_GENERIC"
    | "REFUGE_PHRASE_COUNT_INVALID"
    | "REFUGE_PHRASE_OVERUSED"
    | "PARENT_NAME_COUNT_INVALID"
    | "PARENT_NAME_OVERUSED"
    | "REFUGE_CONSECUTIVE"
    | "REFUGE_SEGMENT_MISSING"
    | "ANCHOR_NAME_OVERUSED"
    | "ANCHOR_NAME_CONSECUTIVE"
    | "ANCHOR_ITALICS_COUNT_INVALID"
    | "ANCHOR_ITALIC_TOO_LONG"
    | "ANCHOR_ITALIC_TONE_DRIFT"
    | "ANCHOR_ITALIC_SOLVING_VERB"
    | "META_TEXT_LEAK"
    | "LANGUAGE_LEAK_FR"
    | "BADGE_REWARD_LEAK";
  message: string;
  suggestion?: string;
};

export type StoryQaValidationResult = {
  ok: boolean;
  issues: StoryQaIssue[];
};

const BANNED_PATTERNS_BY_LOCALE: Record<string, RegExp[]> = {
  fr: [
    /\bn'aie pas peur\b/gi,
    /\bne t'?inqui(?:e|\u00e8)te pas\b/gi,
    /\btout ira bien\b/gi
  ],
  en: [/\beverything will be fine\b/gi, /\bdon'?t worry\b/gi],
  de: [/\balles wird gut\b/gi, /\bkeine angst\b/gi, /\bmach dir keine sorgen\b/gi],
  es: [/\btodo ira bien\b/gi, /\bno tengas miedo\b/gi, /\bno te preocupes\b/gi]
};

const GLOBAL_BANNED_PATTERNS: RegExp[] = [
  /\beverything will be fine\b/gi,
  /\bdon'?t worry\b/gi
];

const ENDING_FEAR_ERASED_PATTERNS: RegExp[] = [
  /\bno longer afraid\b/gi,
  /\bfear (is )?gone\b/gi,
  /\bplus peur\b/gi,
  /\bpeur a disparu\b/gi,
  /\bya no tiene miedo\b/gi,
  /\bkeine angst mehr\b/gi
];

const SUBTLE_OPENING_MARKERS = [
  "another dawn",
  "more to learn",
  "still learning",
  "une autre aube",
  "encore a apprendre",
  "vers l'horizon",
  "vers horizon",
  "plus loin",
  "ouvre encore la route",
  "todavia por aprender",
  "noch zu lernen"
];

const HESITATION_FAILURE_MARKERS = [
  "failed attempt",
  "first attempt fails",
  "wanted to stop",
  "wants to stop",
  "hesitated",
  "premiere tentative echoue",
  "veut arreter",
  "hesite"
];

const DECISION_MARKERS = [
  "decides to act",
  "chooses to act",
  "decide d'agir",
  "choisit d'agir",
  "decide actuar",
  "entscheidet zu handeln"
];

function localeKey(locale: string | null | undefined): "fr" | "en" | "de" | "es" {
  const raw = String(locale ?? "fr").toLowerCase();
  if (raw.startsWith("en")) return "en";
  if (raw.startsWith("de")) return "de";
  if (raw.startsWith("es")) return "es";
  return "fr";
}

function toCaseInsensitivePattern(pattern: RegExp): RegExp {
  const flags = pattern.flags.replace(/g/g, "");
  return new RegExp(pattern.source, flags);
}

export function countWords(text: string): number {
  const matches = String(text ?? "").match(/\p{L}[\p{L}'-]*/gu);
  return matches ? matches.length : 0;
}

export function detectBannedPhrases(text: string, locale: string | null | undefined): string[] {
  const localePatterns =
    BANNED_PATTERNS_BY_LOCALE[localeKey(locale)] ?? BANNED_PATTERNS_BY_LOCALE.fr;
  const patterns = [...localePatterns, ...GLOBAL_BANNED_PATTERNS];
  const hits: string[] = [];
  for (const pattern of patterns) {
    const safePattern = toCaseInsensitivePattern(pattern);
    if (safePattern.test(text)) {
      hits.push(pattern.source);
    }
  }
  return hits;
}

export function replaceBannedPhrases(text: string, locale: string | null | undefined): string {
  const localePatterns =
    BANNED_PATTERNS_BY_LOCALE[localeKey(locale)] ?? BANNED_PATTERNS_BY_LOCALE.fr;
  const patterns = [...localePatterns, ...GLOBAL_BANNED_PATTERNS];
  let next = String(text ?? "");
  for (const pattern of patterns) {
    next = next.replace(pattern, "the uncertainty remains, and the child keeps moving with care");
  }
  return next.replace(/\s+/g, " ").trim();
}

function hasMarker(text: string, markers: string[]): boolean {
  const normalized = String(text ?? "").toLowerCase();
  return markers.some((marker) => normalized.includes(marker));
}

function includesAnyPhrase(text: string, candidates: string[]): boolean {
  const normalized = String(text ?? "").toLowerCase();
  return candidates.some((candidate) =>
    normalized.includes(String(candidate ?? "").toLowerCase())
  );
}

function normalizePageToStory(page: number, storyPageCount: number): number {
  const total = Math.max(1, Math.min(24, Math.trunc(storyPageCount || 12)));
  const safe = Math.max(1, Math.min(24, Math.trunc(page)));
  if (safe <= total) return safe;
  return Math.max(1, Math.min(total, Math.ceil((safe * total) / 24)));
}

function validateWordRanges(
  story: StoryOutput,
  age: number,
  issues: StoryQaIssue[]
): void {
  const profile = ageProfile(age);
  const window = storyWordWindowForProfile(profile, { softNarrative: age <= 6 });
  for (const page of story.pages) {
    const words = countWords(page.text ?? "");
    if (words < window.hardMin) {
      issues.push({
        page: page.page,
        code: "WORD_UNDER_MIN",
        message: `Page ${page.page} below hard min words (${words} < ${window.hardMin}, target ${window.targetMin})`,
        suggestion: "Expand with concrete sensory details and action."
      });
    } else if (words > window.hardMax) {
      issues.push({
        page: page.page,
        code: "WORD_OVER_MAX",
        message: `Page ${page.page} above hard max words (${words} > ${window.hardMax}, target ${window.targetMax})`,
        suggestion: "Trim repeated wording and keep only core beat actions."
      });
    }
  }
}

function validateFlatnessAndEnding(
  story: StoryOutput,
  locale: string | null | undefined,
  issues: StoryQaIssue[]
): void {
  for (const page of story.pages) {
    const banned = detectBannedPhrases(page.text ?? "", locale);
    if (banned.length) {
      issues.push({
        page: page.page,
        code: "BANNED_REASSURANCE",
        message: `Page ${page.page} uses banned reassurance phrasing`,
        suggestion: "Keep emotional uncertainty and progress through action."
      });
    }
  }

  const hesitationRange = story.pages.filter((page) => page.page >= 7 && page.page <= 9);
  const hasFailure = hesitationRange.some(
    (page) =>
      page.beat_tag === "challenge" || hasMarker(page.text ?? "", HESITATION_FAILURE_MARKERS)
  );
  if (!hasFailure) {
    issues.push({
      page: 8,
      code: "MISSING_FAILED_ATTEMPT",
      message: "Missing hesitation or failed-attempt beat in pages 7-9",
      suggestion: "Add one concrete failed attempt before recovery."
    });
  }

  const decisionRange = story.pages.filter((page) => page.page >= 9 && page.page <= 10);
  const hasDecision = decisionRange.some(
    (page) =>
      page.beat_tag === "bond" || hasMarker(page.text ?? "", DECISION_MARKERS)
  );
  if (!hasDecision) {
    issues.push({
      page: 10,
      code: "MISSING_DECISION",
      message: "Missing explicit decision beat in pages 9-10",
      suggestion: "Show a voluntary choice that drives the climax."
    });
  }

  const endingPages = story.pages.filter((page) => page.page >= 12 && page.page <= 12);
  for (const endingPage of endingPages) {
    if (ENDING_FEAR_ERASED_PATTERNS.some((pattern) => toCaseInsensitivePattern(pattern).test(endingPage.text ?? ""))) {
      issues.push({
        page: endingPage.page,
        code: "ENDING_FEAR_ERASED",
        message: "Ending erases fear instead of transforming it",
        suggestion: "Keep fear present but integrated in a nuanced way."
      });
    }
  }

  const endingText = endingPages.map((page) => page.text ?? "").join(" ").toLowerCase();
  if (!SUBTLE_OPENING_MARKERS.some((marker) => endingText.includes(marker))) {
    issues.push({
      page: 12,
      code: "ENDING_SUBTLE_OPENING_MISSING",
      message: "Ending needs a subtle opening toward future growth",
      suggestion: "Add a short non-cliche line suggesting continued growth."
    });
  }
}

function validateNoMetaLeak(
  story: StoryOutput,
  locale: string | null | undefined,
  issues: StoryQaIssue[]
): void {
  const normalizedLocale = String(locale ?? "fr").toLowerCase();
  for (const page of story.pages) {
    const text = String(page.text ?? "");
    const sanitized = sanitizeNarrativeText(text, normalizedLocale);
    if (hasMetaLeak(text) || sanitized.removedRatio > 0.3) {
      issues.push({
        page: page.page,
        code: "META_TEXT_LEAK",
        message: `Page ${page.page} contains meta/template leakage in narrative text.`,
        suggestion: "Rewrite as pure in-world prose without labels or instruction fragments."
      });
    }
    if (hasEnglishLeak(text, normalizedLocale)) {
      issues.push({
        page: page.page,
        code: "LANGUAGE_LEAK_FR",
        message: `Page ${page.page} contains English leakage while locale is FR.`,
        suggestion: "Rewrite this page entirely in French."
      });
    }
    if (hasBadgeLeak(text)) {
      issues.push({
        page: page.page,
        code: "BADGE_REWARD_LEAK",
        message: `Page ${page.page} references badge/reward wording in narrative.`,
        suggestion: "Remove reward framing and keep the ending grounded in action."
      });
    }
    if (sanitized.text.length < 25) {
      issues.push({
        page: page.page,
        code: "META_TEXT_LEAK",
        message: `Page ${page.page} is too short after sanitization.`,
        suggestion: "Regenerate the page with full narrative content only."
      });
    }
  }
}

function validateSymbol(
  story: StoryOutput,
  symbolName: string | null | undefined,
  issues: StoryQaIssue[]
): void {
  const cleanSymbol = String(symbolName ?? "").trim();
  if (!cleanSymbol) return;
  const symbolLower = cleanSymbol.toLowerCase();
  const totalPages = Math.max(1, Math.min(24, story.pages.length || 12));
  const pagesWithSymbol = story.pages.filter((page) =>
    String(page.text ?? "").toLowerCase().includes(symbolLower)
  );

  if (!pagesWithSymbol.some((page) => page.page <= 4)) {
    issues.push({
      page: 1,
      code: "SYMBOL_MISSING_EARLY",
      message: "Central symbol must appear in pages 1-4",
      suggestion: `Mention ${cleanSymbol} subtly in an early scene.`
    });
  }
  if (pagesWithSymbol.length < 3) {
    for (const targetPage of [12, 19, 24].map((page) => normalizePageToStory(page, totalPages))) {
      issues.push({
        page: targetPage,
        code: "SYMBOL_LOW_OCCURRENCE",
        message: `Central symbol appears only ${pagesWithSymbol.length} times`,
        suggestion: "Reintroduce the symbol at least three times across the arc."
      });
    }
  }
}

function validateFearIntegration(
  story: StoryOutput,
  ctx: { fearMotif?: FearMotif | null; motifPlan?: MotifPlan | null },
  locale: string | null | undefined,
  issues: StoryQaIssue[]
): void {
  const fear = ctx.fearMotif;
  if (!fear) return;
  const totalPages = Math.max(1, Math.min(24, story.pages.length || 12));
  const plan = ctx.motifPlan?.fear ?? {
    failurePage: 14,
    decisionPage: 17,
    climaxPage: 21,
    resolutionPage: 24
  };
  const failureStart = normalizePageToStory(13, totalPages);
  const failureEnd = normalizePageToStory(16, totalPages);
  const actionDecisionStart = normalizePageToStory(17, totalPages);
  const actionDecisionEnd = normalizePageToStory(18, totalPages);
  const actionClimaxStart = normalizePageToStory(19, totalPages);
  const actionClimaxEnd = normalizePageToStory(22, totalPages);

  const failurePages = story.pages.filter((page) => page.page >= failureStart && page.page <= failureEnd);
  const failureText = failurePages.map((page) => page.text ?? "").join(" ");
  if (!includesAnyPhrase(failureText, [...fear.triggers, ...fear.microActions])) {
    issues.push({
      page: normalizePageToStory(plan.failurePage, totalPages),
      code: "FEAR_TRIGGER_MISSING",
      message: "Fear trigger/micro-action is missing in failure segment",
      suggestion: "Show a concrete trigger and one grounding micro-action."
    });
  }

  const actionPages = story.pages.filter(
    (page) =>
      (page.page >= actionDecisionStart && page.page <= actionDecisionEnd) ||
      (page.page >= actionClimaxStart && page.page <= actionClimaxEnd)
  );
  const actionText = actionPages.map((page) => page.text ?? "").join(" ");
  if (!includesAnyPhrase(actionText, fear.microActions)) {
    issues.push({
      page: normalizePageToStory(plan.decisionPage, totalPages),
      code: "FEAR_DECISION_ACTION_MISSING",
      message: "Fear is not transformed through a decision-linked action",
      suggestion: "Add one chosen action in decision or climax pages."
    });
  }

  const allText = story.pages.map((page) => page.text ?? "").join(" ");
  if (includesAnyPhrase(allText, fear.avoidPhrases)) {
    issues.push({
      page: normalizePageToStory(plan.resolutionPage, totalPages),
      code: "BANNED_REASSURANCE",
      message: "Fear integration uses reassurance cliches",
      suggestion: "Keep uncertainty and focus on action instead of reassurance loops."
    });
  }
}

function validatePassionIntegration(
  story: StoryOutput,
  ctx: { passionMotifs?: PassionMotif[] | null },
  issues: StoryQaIssue[]
): void {
  const motifs = Array.isArray(ctx.passionMotifs) ? ctx.passionMotifs : [];
  if (!motifs.length) return;
  const totalPages = Math.max(1, Math.min(24, story.pages.length || 12));
  const fullText = story.pages.map((page) => page.text ?? "").join(" ");
  for (const motif of motifs) {
    if (
      !includesAnyPhrase(fullText, [...motif.objects, ...motif.microActions, ...motif.metaphors])
    ) {
      issues.push({
        page: 12,
        code: "PASSION_MOTIF_MISSING",
        message: `Passion motif for ${motif.label} is not integrated through objects/actions/metaphors`,
        suggestion: "Add a subtle object, micro-action, or metaphor linked to this passion."
      });
    }
    const labelCount = countLiteralOccurrences(fullText, motif.label);
    if (labelCount > 2) {
      issues.push({
        page: normalizePageToStory(24, totalPages),
        code: "PASSION_LABEL_OVERUSED",
        message: `Passion label overused for ${motif.label} (${labelCount} > 2)`,
        suggestion: "Reduce explicit label mentions and rely on motif details."
      });
    }
  }
}

function validateRefugeUsage(
  story: StoryOutput,
  ctx: {
    refugePhrase?: string | null;
    parentName?: string | null;
    doudouName?: string | null;
    animalName?: string | null;
    refugePlanPages?: number[] | null;
    anchorVoiceLines?: string[] | null;
  },
  issues: StoryQaIssue[]
): void {
  const plan = Array.isArray(ctx.refugePlanPages) && ctx.refugePlanPages.length
    ? ctx.refugePlanPages
    : planRefugeInsertions(null).pages;
  const refugeIssues = validateRefugePhraseMotif(story, ctx.refugePhrase, plan);
  const parentIssues = validateParentNameMotif(story, ctx.parentName);
  const doudouIssues = validateAnchorNameMotif(story, ctx.doudouName);
  const animalIssues = validateAnchorNameMotif(story, ctx.animalName);
  const anchorItalicIssues = validateAnchorItalics(story, {
    anchorName: ctx.doudouName ?? ctx.animalName,
    allowedVoiceLines: ctx.anchorVoiceLines
  });
  for (const issue of [
    ...refugeIssues,
    ...parentIssues,
    ...doudouIssues,
    ...animalIssues,
    ...anchorItalicIssues
  ]) {
    const mappedCode =
      issue.code === "REFUGE_PHRASE_COUNT_INVALID"
        ? "REFUGE_PHRASE_COUNT_INVALID"
        : issue.code === "PARENT_NAME_COUNT_INVALID"
        ? "PARENT_NAME_COUNT_INVALID"
        : (issue.code as StoryQaIssue["code"]);
    issues.push({
      page: issue.page,
      code: mappedCode,
      message: issue.message,
      suggestion: issue.suggestion
    });
  }
}

export function validateStory(
  story: StoryOutput,
  ctx: {
    age: number;
    locale?: string | null;
    symbolName?: string | null;
    fearMotif?: FearMotif | null;
    passionMotifs?: PassionMotif[] | null;
    motifPlan?: MotifPlan | null;
    refugePhrase?: string | null;
    parentName?: string | null;
    doudouName?: string | null;
    animalName?: string | null;
    refugePlanPages?: number[] | null;
    anchorVoiceLines?: string[] | null;
  }
): StoryQaValidationResult {
  const issues: StoryQaIssue[] = [];
  if (story.pages.length !== 12) {
    issues.push({
      page: 12,
      code: "WORD_UNDER_MIN",
      message: `Story must contain 12 pages (got ${story.pages.length})`
    });
    return { ok: false, issues };
  }
  validateWordRanges(story, ctx.age, issues);
  validateNoMetaLeak(story, ctx.locale, issues);
  validateFlatnessAndEnding(story, ctx.locale, issues);
  validateFearIntegration(story, { fearMotif: ctx.fearMotif, motifPlan: ctx.motifPlan }, ctx.locale, issues);
  validatePassionIntegration(story, { passionMotifs: ctx.passionMotifs }, issues);
  for (const issue of validateFearPassionIntegrationMotif(story, {
    fearMotif: ctx.fearMotif,
    passionMotifs: ctx.passionMotifs,
    motifPlan: ctx.motifPlan
  })) {
    if (issues.some((existing) => existing.page === issue.page && existing.code === issue.code)) {
      continue;
    }
    issues.push({
      page: issue.page,
      code: issue.code as StoryQaIssue["code"],
      message: issue.message,
      suggestion: issue.suggestion
    });
  }
  validateSymbol(story, ctx.symbolName, issues);
  validateRefugeUsage(
    story,
    {
      refugePhrase: ctx.refugePhrase,
      parentName: ctx.parentName,
      doudouName: ctx.doudouName,
      animalName: ctx.animalName,
      refugePlanPages: ctx.refugePlanPages,
      anchorVoiceLines: ctx.anchorVoiceLines
    },
    issues
  );
  return { ok: issues.length === 0, issues };
}

const ISSUE_PRIORITY: Record<StoryQaIssue["code"], number> = {
  BANNED_REASSURANCE: 1,
  SYMBOL_MISSING_EARLY: 2,
  SYMBOL_LOW_OCCURRENCE: 3,
  SYMBOL_CONSECUTIVE: 4,
  SYMBOL_DIRECTION_LATE_MISSING: 5,
  SYMBOL_ENDING_ECHO_MISSING: 6,
  SYMBOL_EXPLAINED: 7,
  ENDING_FEAR_ERASED: 8,
  ENDING_SUBTLE_OPENING_MISSING: 9,
  FEAR_TRIGGER_MISSING: 10,
  FEAR_DECISION_ACTION_MISSING: 11,
  PASSION_MOTIF_MISSING: 12,
  PASSION_LABEL_OVERUSED: 13,
  UNIVERSE_COHESION_WEAK: 14,
  ARCHETYPE_BEHAVIOR_GENERIC: 15,
  REFUGE_SEGMENT_MISSING: 16,
  REFUGE_PHRASE_COUNT_INVALID: 17,
  REFUGE_CONSECUTIVE: 18,
  REFUGE_PHRASE_OVERUSED: 19,
  PARENT_NAME_COUNT_INVALID: 20,
  PARENT_NAME_OVERUSED: 21,
  ANCHOR_NAME_OVERUSED: 22,
  ANCHOR_NAME_CONSECUTIVE: 23,
  ANCHOR_ITALICS_COUNT_INVALID: 24,
  ANCHOR_ITALIC_TOO_LONG: 25,
  ANCHOR_ITALIC_TONE_DRIFT: 26,
  ANCHOR_ITALIC_SOLVING_VERB: 27,
  META_TEXT_LEAK: 28,
  LANGUAGE_LEAK_FR: 29,
  BADGE_REWARD_LEAK: 30,
  MISSING_FAILED_ATTEMPT: 31,
  MISSING_DECISION: 32,
  WORD_UNDER_MIN: 33,
  WORD_OVER_MAX: 34
};

export function selectPagesToFix(
  issues: StoryQaIssue[],
  options?: { maxPagesToFix?: number }
): number[] {
  const cap = Math.max(1, options?.maxPagesToFix ?? QA_MAX_PAGES_TO_FIX);
  const sorted = [...issues].sort((a, b) => {
    const pa = ISSUE_PRIORITY[a.code] ?? 99;
    const pb = ISSUE_PRIORITY[b.code] ?? 99;
    if (pa !== pb) return pa - pb;
    return a.page - b.page;
  });
  const uniquePages: number[] = [];
  const seen = new Set<number>();
  for (const issue of sorted) {
    const page = Math.max(1, Math.min(24, Math.trunc(issue.page)));
    if (seen.has(page)) continue;
    seen.add(page);
    uniquePages.push(page);
    if (uniquePages.length >= cap) break;
  }
  return uniquePages;
}
