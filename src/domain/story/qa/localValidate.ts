import type { GenerationInputV1 } from "../../generation/generationInput.js";
import { getStrictOutline24 } from "../../generation/storyEngineV2.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import { generateCentralSymbol } from "../centralSymbol.js";
import { normalizeAnchorsFromGenerationInput } from "../inputs/normalizeAnchors.js";
import {
  normalizeAnchors as normalizeAnchorMotif,
  normalizeFear,
  normalizePassions
} from "../motifs/normalize.js";
import { planAnchors } from "../motifs/anchorsPlan.js";
import { planMotifs } from "../motifs/plan.js";
import { planSymbolUsage } from "../symbols/planSymbolUsage.js";
import { validateSymbols } from "../symbols/validateSymbols.js";
import {
  validateAnchorItalics,
  validateAnchorName,
  validateFearPassionIntegration,
  validateParentName,
  validateRefugePhrase
} from "../motifs/validate.js";
import {
  hasBadgeLeak,
  hasEnglishLeak,
  hasMetaLeak,
  sanitizeNarrativeText
} from "../sanitize/sanitizePageText.js";
import { ageProfile } from "../ageProfile.js";
import { countLiteralOccurrences } from "../refuge.js";
import {
  findArchetypeActionMatches,
  findUniverseCueMatches,
  getArchetypeBehaviorProfile,
  getUniverseCohesionProfile
} from "../universeArchetypeBinding.js";
import { validateStoryTitle } from "../title.js";
import type { StoryQaIssue } from "./validators.js";
import { QA_MAX_PAGES_TO_REFINE } from "./config.js";

export type ValidationSeverity = "WARN" | "FAIL";

export type LocalValidationIssue = {
  code: string;
  severity: ValidationSeverity;
  pages?: number[];
  message: string;
  data?: unknown;
};

type DensityOutOfRangeData = {
  min: number;
  max: number;
  entries?: Array<{ page: number; wordCount?: number; words?: number }>;
};

export type StoryValidationReport = {
  ok: boolean;
  issues: LocalValidationIssue[];
  stats: {
    wordsPerPage: number[];
    refugePhraseCount?: number;
    parentNameCount?: number;
    anchorNameCounts?: { doudou?: number; animal?: number };
    italicLineCount?: number;
  };
};

const REASSURANCE_PATTERNS = [
  /\btout ira bien\b/gi,
  /\bn'?aie pas peur\b/gi,
  /\bca va aller\b/gi,
  /\beverything will be fine\b/gi
];

function countWords(text: string): number {
  const matches = String(text ?? "").match(/\p{L}[\p{L}'-]*/gu);
  return matches ? matches.length : 0;
}

function normalizePages(story: StoryOutput) {
  return Array.isArray(story.pages) ? story.pages : [];
}

function ageWordBounds(age: number): { min: number; max: number } {
  const profile = ageProfile(age);
  return {
    min: profile.minWordsPerSpread,
    max: profile.maxWordsPerSpread
  };
}

function extractSentenceStarts(text: string): string[] {
  const sentences = String(text ?? "")
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return sentences.map((sentence) => {
    const words = sentence.toLowerCase().match(/\p{L}[\p{L}'-]*/gu) ?? [];
    return words.slice(0, 2).join(" ");
  });
}

function findItalicSpans(text: string): string[] {
  const spans: string[] = [];
  const regex = /\*([^*\n]+)\*/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(String(text ?? ""))) !== null) {
    const value = String(match[1] ?? "").trim();
    if (value) spans.push(value);
  }
  return spans;
}

function clampPage(page: number): number {
  return Math.max(1, Math.min(24, Math.trunc(page)));
}

function pagesFromIssues(issues: LocalValidationIssue[]): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const issue of issues) {
    for (const page of issue.pages ?? []) {
      const safe = clampPage(page);
      if (seen.has(safe)) continue;
      seen.add(safe);
      out.push(safe);
      if (out.length >= QA_MAX_PAGES_TO_REFINE) return out;
    }
  }
  return out;
}

export function selectPagesForRefine(report: StoryValidationReport): number[] {
  const failIssues = report.issues.filter((issue) => issue.severity === "FAIL");
  const warnIssues = report.issues.filter((issue) => issue.severity === "WARN");
  const pages =
    failIssues.length > 0
      ? pagesFromIssues(failIssues)
      : [...pagesFromIssues(failIssues), ...pagesFromIssues(warnIssues)];
  return [...new Set(pages)].slice(0, QA_MAX_PAGES_TO_REFINE);
}

export function reportToQaIssues(
  report: StoryValidationReport,
  options?: { includeWarnings?: boolean }
): StoryQaIssue[] {
  const includeWarnings = options?.includeWarnings ?? false;
  const out: StoryQaIssue[] = [];
  for (const issue of report.issues) {
    if (issue.severity === "WARN" && !includeWarnings) continue;
    const pages = issue.pages?.length ? issue.pages : [12];
    for (const page of pages.slice(0, 6)) {
      const densityData =
        issue.data && typeof issue.data === "object" ? (issue.data as DensityOutOfRangeData) : null;
      const densityEntry = densityData?.entries?.find((entry) => entry.page === page);
      const wordCountFromEntry =
        typeof densityEntry?.wordCount === "number"
          ? densityEntry.wordCount
          : typeof densityEntry?.words === "number"
          ? densityEntry.words
          : null;
      const wordCount =
        typeof wordCountFromEntry === "number"
          ? wordCountFromEntry
          : issue.data && typeof issue.data === "object" && (issue.data as any).wordCount
          ? Number((issue.data as any).wordCount)
          : null;
      if (issue.code === "AGING_DENSITY_OUT_OF_RANGE") {
        out.push({
          page,
          code:
            typeof wordCount === "number" &&
            issue.data &&
            typeof issue.data === "object" &&
            wordCount < Number((issue.data as DensityOutOfRangeData).min ?? 0)
              ? "WORD_UNDER_MIN"
              : "WORD_OVER_MAX",
          message: issue.message,
          suggestion: "Adjust page density to target age range."
        });
        continue;
      }
      const mapped: StoryQaIssue["code"] | null =
        issue.code === "FLAT_REASSURANCE_LOOP"
          ? "BANNED_REASSURANCE"
          : issue.code === "SYMBOL_OBSTACLE_COUNT_INVALID"
          ? "SYMBOL_LOW_OCCURRENCE"
          : issue.code === "SYMBOL_DIRECTION_COUNT_INVALID"
          ? "SYMBOL_LOW_OCCURRENCE"
          : issue.code === "SYMBOL_OBSTACLE_CONSECUTIVE"
          ? "SYMBOL_CONSECUTIVE"
          : issue.code === "SYMBOL_DIRECTION_CONSECUTIVE"
          ? "SYMBOL_CONSECUTIVE"
          : issue.code === "SYMBOL_DIRECTION_LATE_MISSING"
          ? "SYMBOL_DIRECTION_LATE_MISSING"
          : issue.code === "SYMBOL_ENDING_ECHO_MISSING"
          ? "SYMBOL_ENDING_ECHO_MISSING"
          : issue.code === "SYMBOL_EXPLAINED"
          ? "SYMBOL_EXPLAINED"
          : issue.code === "REFUGE_PHRASE_COUNT_INVALID"
          ? "REFUGE_PHRASE_COUNT_INVALID"
          : issue.code === "REFUGE_CONSECUTIVE"
          ? "REFUGE_CONSECUTIVE"
          : issue.code === "REFUGE_SEGMENT_MISSING"
          ? "REFUGE_SEGMENT_MISSING"
          : issue.code === "PARENT_NAME_COUNT_INVALID"
          ? "PARENT_NAME_COUNT_INVALID"
          : issue.code === "ANCHOR_NAME_OVERUSED"
          ? "ANCHOR_NAME_OVERUSED"
          : issue.code === "ANCHOR_NAME_CONSECUTIVE"
          ? "ANCHOR_NAME_CONSECUTIVE"
          : issue.code === "ANCHOR_ITALICS_COUNT_INVALID"
          ? "ANCHOR_ITALICS_COUNT_INVALID"
          : issue.code === "ANCHOR_ITALIC_TOO_LONG"
          ? "ANCHOR_ITALIC_TOO_LONG"
          : issue.code === "ANCHOR_ITALIC_TONE_DRIFT"
          ? "ANCHOR_ITALIC_TONE_DRIFT"
          : issue.code === "ANCHOR_ITALIC_SOLVING_VERB"
          ? "ANCHOR_ITALIC_SOLVING_VERB"
          : issue.code === "META_TEXT_LEAK"
          ? "META_TEXT_LEAK"
          : issue.code === "LANGUAGE_LEAK_FR"
          ? "LANGUAGE_LEAK_FR"
          : issue.code === "BADGE_REWARD_LEAK"
          ? "BADGE_REWARD_LEAK"
          : issue.code === "FEAR_TRIGGER_MISSING"
          ? "FEAR_TRIGGER_MISSING"
          : issue.code === "FEAR_DECISION_ACTION_MISSING"
          ? "FEAR_DECISION_ACTION_MISSING"
          : issue.code === "PASSION_MOTIF_MISSING"
          ? "PASSION_MOTIF_MISSING"
          : issue.code === "PASSION_LABEL_OVERUSED"
          ? "PASSION_LABEL_OVERUSED"
          : issue.code === "UNIVERSE_COHESION_WEAK"
          ? "UNIVERSE_COHESION_WEAK"
          : issue.code === "ARCHETYPE_BEHAVIOR_GENERIC"
          ? "ARCHETYPE_BEHAVIOR_GENERIC"
          : null;
      if (!mapped) continue;
      out.push({
        page,
        code: mapped,
        message: issue.message,
        suggestion: "Refine this page while preserving continuity."
      });
    }
  }
  return out;
}

export function localValidateStory(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
}): StoryValidationReport {
  const pages = normalizePages(params.story);
  const storyPageCount = Math.max(1, Math.min(24, pages.length || 12));
  const toStoryPage = (page: number) => {
    const safe = clampPage(page);
    if (safe <= storyPageCount) return safe;
    return Math.max(1, Math.min(storyPageCount, Math.ceil((safe * storyPageCount) / 24)));
  };
  const mapPagesToStory = (pageList: number[]) =>
    [...new Set(pageList.map((page) => toStoryPage(page)))].sort((a, b) => a - b);
  const issues: LocalValidationIssue[] = [];
  const wordsPerPage = pages.map((page) => countWords(page.text ?? ""));
  const { min, max } = ageWordBounds(params.generationInput.child.age);

  if (pages.length !== 12) {
    issues.push({
      code: "STRUCTURE_PAGE_COUNT",
      severity: "FAIL",
      message: `Story must have exactly 12 pages (got ${pages.length}).`
    });
  }

  const emptyPages = pages.filter((page) => !String(page.text ?? "").trim()).map((page) => page.page);
  if (emptyPages.length) {
    issues.push({
      code: "STRUCTURE_EMPTY_PAGE",
      severity: "FAIL",
      pages: emptyPages,
      message: "One or more pages have empty text."
    });
  }

  const outOfRangePages = pages
    .map((page, index) => ({ page: page.page, words: wordsPerPage[index] ?? 0 }))
    .filter((entry) => entry.words < min || entry.words > max);
  if (outOfRangePages.length) {
    const severity: ValidationSeverity = outOfRangePages.length / Math.max(1, pages.length) > 0.2 ? "FAIL" : "WARN";
    issues.push({
      code: "AGING_DENSITY_OUT_OF_RANGE",
      severity,
      pages: outOfRangePages.map((entry) => entry.page),
      message: `${outOfRangePages.length} pages are outside age density bounds (${min}-${max} words/page).`,
      data: { min, max, entries: outOfRangePages }
    });
  }

  const reassurancePages: number[] = [];
  for (const page of pages) {
    const text = String(page.text ?? "");
    if (
      REASSURANCE_PATTERNS.some((pattern) => new RegExp(pattern.source, "i").test(text))
    ) {
      reassurancePages.push(page.page);
    }
  }
  if (reassurancePages.length) {
    issues.push({
      code: "FLAT_REASSURANCE_LOOP",
      severity: reassurancePages.length >= 2 ? "FAIL" : "WARN",
      pages: reassurancePages,
      message: "Detected reassurance-loop phrasing that flattens emotional progression."
    });
  }

  const locale = String(params.generationInput.languages.primary ?? "fr");
  const titleValidation = validateStoryTitle(params.story.title, locale);
  if (!titleValidation.ok) {
    issues.push({
      code: "TITLE_INVALID",
      severity: "WARN",
      pages: [1],
      message: `Story title does not meet premium constraints: ${titleValidation.reasons.join(", ")}.`
    });
  }
  for (const page of pages) {
    const text = String(page.text ?? "");
    const sanitized = sanitizeNarrativeText(text, locale);
    if (hasMetaLeak(text) || sanitized.removedRatio > 0.3) {
      issues.push({
        code: "META_TEXT_LEAK",
        severity: "FAIL",
        pages: [page.page],
        message: "Meta/template leakage detected in page narrative."
      });
    }
    if (hasEnglishLeak(text, locale)) {
      issues.push({
        code: "LANGUAGE_LEAK_FR",
        severity: "FAIL",
        pages: [page.page],
        message: "French story includes English leakage tokens."
      });
    }
    if (hasBadgeLeak(text)) {
      issues.push({
        code: "BADGE_REWARD_LEAK",
        severity: "FAIL",
        pages: [page.page],
        message: "Badge/reward wording is forbidden in story prose."
      });
    }
    if (sanitized.text.length < 25) {
      issues.push({
        code: "META_TEXT_LEAK",
        severity: "FAIL",
        pages: [page.page],
        message: "Page text is too short after sanitization."
      });
    }
  }

  const starts = new Map<string, number>();
  const startPages = new Map<string, number[]>();
  for (const page of pages) {
    for (const start of extractSentenceStarts(page.text ?? "")) {
      if (!start) continue;
      starts.set(start, (starts.get(start) ?? 0) + 1);
      if (!startPages.has(start)) startPages.set(start, []);
      startPages.get(start)!.push(page.page);
    }
  }
  const repeatedStart = [...starts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (repeatedStart && repeatedStart[1] >= 8) {
    issues.push({
      code: "REPETITIVE_SENTENCE_START",
      severity: "WARN",
      pages: [...new Set(startPages.get(repeatedStart[0]) ?? [])],
      message: "Sentence openings are too repetitive."
    });
  }

  const anchors = normalizeAnchorsFromGenerationInput({
    anchors: {
      parent: {
        name: params.generationInput.anchors.parent.name,
        phraseRefuge: params.generationInput.anchors.parent.phraseRefuge
      },
      comfortObject: { name: params.generationInput.anchors.comfortObject.name },
      pet: { name: params.generationInput.anchors.pet.name }
    },
    languages: { primary: locale }
  });
  const symbol = generateCentralSymbol({
    universeId: params.generationInput.narrative.universeCategory,
    challengeId: params.generationInput.fear.toSolve,
    passions: [params.generationInput.passions.p1, params.generationInput.passions.p2],
    age: params.generationInput.child.age,
    locale
  });
  const outline = getStrictOutline24(params.generationInput.book.climaxPagesCount, symbol);
  const anchorPlan = planAnchors(
    outline.map((entry) => ({ page: entry.page, narrativeBeat: entry.narrativeBeat }))
  );
  const motifAnchor = normalizeAnchorMotif({
    parentDisplayName: anchors.parentName ?? null,
    refugePhrase: anchors.refugePhrase ?? null,
    anchorName: anchors.doudouName ?? anchors.animalName ?? null,
    anchorKind: anchors.doudouName ? "doudou" : anchors.animalName ? "animal" : null,
    locale
  });
  const fearMotif = normalizeFear(params.generationInput.fear.toSolve, locale);
  const passionMotifs = normalizePassions(
    [params.generationInput.passions.p1, params.generationInput.passions.p2],
    locale
  );
  const motifPlan = planMotifs(
    outline.map((entry) => ({ page: entry.page, narrativeBeat: entry.narrativeBeat, pace: entry.pace })),
    fearMotif,
    passionMotifs,
    motifAnchor
  );

  const motifIssues = [
    ...validateRefugePhrase(pages, anchors.refugePhrase, anchorPlan.refugePages.pages),
    ...validateParentName(pages, anchors.parentName),
    ...validateAnchorName(pages, anchors.doudouName),
    ...validateAnchorName(pages, anchors.animalName),
    ...validateAnchorItalics(pages, {
      anchorName: anchors.doudouName ?? anchors.animalName,
      allowedVoiceLines: motifAnchor.anchorVoiceLines
    }),
    ...validateFearPassionIntegration(pages, {
      fearMotif,
      passionMotifs,
      motifPlan
    })
  ];
  for (const issue of motifIssues) {
    issues.push({
      code: issue.code,
      severity: "FAIL",
      pages: [toStoryPage(issue.page)],
      message: issue.message
    });
  }

  const universeProfile = getUniverseCohesionProfile({
    universeId: params.generationInput.narrative.universeCategory,
    locale
  });
  const archetypeProfile = getArchetypeBehaviorProfile({
    archetypeId: params.generationInput.narrative.archetype,
    locale
  });
  const matchedUniverseCues = new Set<string>();
  const pagesWithUniverseCue = new Set<number>();
  for (const page of pages) {
    const matches = findUniverseCueMatches(page.text ?? "", universeProfile);
    if (!matches.length) continue;
    pagesWithUniverseCue.add(page.page);
    for (const cue of matches) {
      matchedUniverseCues.add(cue.toLowerCase());
    }
  }
  if (matchedUniverseCues.size < 3) {
    const targetPages = mapPagesToStory([4, 8, 14, 20, 24]).filter(
      (page) => !pagesWithUniverseCue.has(page)
    );
    issues.push({
      code: "UNIVERSE_COHESION_WEAK",
      severity: "FAIL",
      pages: targetPages.length ? targetPages : mapPagesToStory([8, 14, 20]),
      message: `Universe cohesion is too weak: only ${matchedUniverseCues.size} distinct universe cues detected (min 3).`,
      data: { matchedCues: [...matchedUniverseCues].slice(0, 8) }
    });
  }

  const allStoryText = pages.map((page) => page.text ?? "").join(" ");
  const archetypeMatches = findArchetypeActionMatches(allStoryText, archetypeProfile);
  const decisionWindowStart = toStoryPage(17);
  const decisionWindowEnd = toStoryPage(18);
  const decisionText = pages
    .filter((page) => page.page >= decisionWindowStart && page.page <= decisionWindowEnd)
    .map((page) => page.text ?? "")
    .join(" ");
  const decisionAligned = findArchetypeActionMatches(decisionText, archetypeProfile).length > 0;
  if (!archetypeMatches.length || !decisionAligned) {
    issues.push({
      code: "ARCHETYPE_BEHAVIOR_GENERIC",
      severity: "FAIL",
      pages: decisionAligned ? mapPagesToStory([14, 20]) : mapPagesToStory([17, 18]),
      message: !archetypeMatches.length
        ? "Archetype behavior is generic: no aligned micro-action detected."
        : "Decision pages are not aligned with archetype-specific behavior."
    });
  }

  const symbolPair = {
    obstacleSymbol: String(symbol.obstacleSymbol ?? symbol.symbolName).trim() || symbol.symbolName,
    directionSymbol: String(symbol.directionSymbol ?? symbol.symbolName).trim() || symbol.symbolName,
    variationNotes: {
      allowedAlternates: Array.isArray(symbol.allowedAlternates)
        ? symbol.allowedAlternates.filter(Boolean)
        : [],
      avoidPhrases: []
    }
  };
  const symbolUsagePlan = symbol.usagePlan ??
    planSymbolUsage(outline.map((entry) => ({ page: entry.page, narrativeBeat: entry.narrativeBeat })));
  const symbolIssues = validateSymbols({
    story: pages,
    symbolPair,
    usagePlan: symbolUsagePlan
  });
  for (const issue of symbolIssues) {
    issues.push({
      code: issue.code,
      severity: "FAIL",
      pages: [toStoryPage(issue.page)],
      message: issue.message
    });
  }

  const allItalicSpans = pages.flatMap((page) => findItalicSpans(page.text ?? ""));
  const hasImaginaryAnchor = Boolean(anchors.doudouName || anchors.animalName);
  if (hasImaginaryAnchor && (allItalicSpans.length < 2 || allItalicSpans.length > 3)) {
    issues.push({
      code: "ANCHOR_ITALICS_COUNT_INVALID",
      severity: "FAIL",
      pages: mapPagesToStory([15, 19]),
      message: `Imaginary voice italic lines must be 2..3 total (got ${allItalicSpans.length}).`
    });
  }

  const fullText = allStoryText;
  const refugePhraseCount = anchors.refugePhrase
    ? countLiteralOccurrences(fullText, anchors.refugePhrase)
    : undefined;
  const parentNameCount = anchors.parentName
    ? countLiteralOccurrences(fullText, anchors.parentName)
    : undefined;
  const doudouCount = anchors.doudouName
    ? countLiteralOccurrences(fullText, anchors.doudouName)
    : undefined;
  const animalCount = anchors.animalName
    ? countLiteralOccurrences(fullText, anchors.animalName)
    : undefined;

  return {
    ok: !issues.some((issue) => issue.severity === "FAIL"),
    issues,
    stats: {
      wordsPerPage,
      refugePhraseCount,
      parentNameCount,
      anchorNameCounts: {
        ...(typeof doudouCount === "number" ? { doudou: doudouCount } : {}),
        ...(typeof animalCount === "number" ? { animal: animalCount } : {})
      },
      italicLineCount: allItalicSpans.length
    }
  };
}
