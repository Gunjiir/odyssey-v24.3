import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import type { SelectedSymbolPair } from "./selectSymbols.js";
import type { SymbolUsagePlan } from "./planSymbolUsage.js";

export type SymbolValidationIssue = {
  code:
    | "SYMBOL_OBSTACLE_COUNT_INVALID"
    | "SYMBOL_DIRECTION_COUNT_INVALID"
    | "SYMBOL_OBSTACLE_CONSECUTIVE"
    | "SYMBOL_DIRECTION_CONSECUTIVE"
    | "SYMBOL_DIRECTION_LATE_MISSING"
    | "SYMBOL_ENDING_ECHO_MISSING"
    | "SYMBOL_EXPLAINED";
  page: number;
  message: string;
};

type PageLike = { page: number; text?: string | null };

function toPages(story: StoryOutput | PageLike[]): PageLike[] {
  return Array.isArray(story) ? story : story.pages;
}

function normalizePageToStory(page: number, totalPages: number): number {
  const total = Math.max(1, Math.min(24, Math.trunc(totalPages || 12)));
  const safe = Math.max(1, Math.min(24, Math.trunc(page)));
  if (safe <= total) return safe;
  return Math.max(1, Math.min(total, Math.ceil((safe * total) / 24)));
}

function countWords(text: string): number {
  const matches = String(text ?? "").match(/\p{L}[\p{L}'-]*/gu);
  return matches ? matches.length : 0;
}

function pagesContaining(pages: PageLike[], token: string): number[] {
  const clean = String(token ?? "").trim().toLowerCase();
  if (!clean) return [];
  return pages
    .filter((page) => String(page.text ?? "").toLowerCase().includes(clean))
    .map((page) => page.page)
    .sort((a, b) => a - b);
}

function hasConsecutivePages(values: number[]): boolean {
  for (let index = 1; index < values.length; index += 1) {
    if (values[index] === values[index - 1] + 1) return true;
  }
  return false;
}

function endingItalicSpans(pages: PageLike[]): string[] {
  const totalPages = Math.max(1, Math.min(24, pages.length || 24));
  const endingStart = Math.max(1, normalizePageToStory(23, totalPages));
  const endingText = pages
    .filter((page) => page.page >= endingStart)
    .map((page) => String(page.text ?? ""))
    .join(" ");
  const spans: string[] = [];
  const regex = /\*([^*\n]+)\*/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(endingText)) !== null) {
    const value = String(match[1] ?? "").trim();
    if (value) spans.push(value);
  }
  return spans;
}

export function validateSymbols(params: {
  story: StoryOutput | PageLike[];
  symbolPair: SelectedSymbolPair;
  usagePlan: SymbolUsagePlan;
}): SymbolValidationIssue[] {
  const pages = toPages(params.story);
  const totalPages = Math.max(1, Math.min(24, pages.length || 24));
  const obstaclePlanPages = params.usagePlan.obstaclePages.map((page) =>
    normalizePageToStory(page, totalPages)
  );
  const directionPlanPages = params.usagePlan.directionPages.map((page) =>
    normalizePageToStory(page, totalPages)
  );
  const lateStart = normalizePageToStory(17, totalPages);
  const lateEnd = normalizePageToStory(24, totalPages);
  const endingPage = lateEnd;
  const issues: SymbolValidationIssue[] = [];
  const obstaclePages = pagesContaining(pages, params.symbolPair.obstacleSymbol);
  const directionPages = pagesContaining(pages, params.symbolPair.directionSymbol);
  const directionAlternates = params.symbolPair.variationNotes.allowedAlternates.map((item) =>
    item.toLowerCase()
  );

  if (obstaclePages.length < 1 || obstaclePages.length > 3) {
    issues.push({
      code: "SYMBOL_OBSTACLE_COUNT_INVALID",
      page: obstaclePlanPages[1] ?? normalizePageToStory(14, totalPages),
      message: `Obstacle symbol must appear 1-3 times (got ${obstaclePages.length}).`
    });
  }
  if (directionPages.length < 1 || directionPages.length > 3) {
    issues.push({
      code: "SYMBOL_DIRECTION_COUNT_INVALID",
      page: directionPlanPages[1] ?? normalizePageToStory(18, totalPages),
      message: `Direction symbol must appear 1-3 times (got ${directionPages.length}).`
    });
  }

  if (hasConsecutivePages(obstaclePages)) {
    issues.push({
      code: "SYMBOL_OBSTACLE_CONSECUTIVE",
      page:
        obstaclePages.find((value, index) => index > 0 && value === obstaclePages[index - 1] + 1) ??
        (obstaclePlanPages[1] ?? normalizePageToStory(14, totalPages)),
      message: "Obstacle symbol cannot appear on consecutive pages."
    });
  }
  if (hasConsecutivePages(directionPages)) {
    issues.push({
      code: "SYMBOL_DIRECTION_CONSECUTIVE",
      page:
        directionPages.find((value, index) => index > 0 && value === directionPages[index - 1] + 1) ??
        (directionPlanPages[1] ?? normalizePageToStory(18, totalPages)),
      message: "Direction symbol cannot appear on consecutive pages."
    });
  }

  if (!directionPages.some((page) => page >= lateStart && page <= lateEnd)) {
    issues.push({
      code: "SYMBOL_DIRECTION_LATE_MISSING",
      page: directionPlanPages[1] ?? normalizePageToStory(18, totalPages),
      message: `Direction symbol must appear at least once in pages ${lateStart}-${lateEnd}.`
    });
  }

  const endingItalics = endingItalicSpans(pages);
  const endingText = pages
    .filter((page) => page.page >= lateStart)
    .map((page) => String(page.text ?? "").toLowerCase())
    .join(" ");
  const endingHasSymbolEcho = endingItalics.some((span) => {
    const lower = span.toLowerCase();
    return (
      lower.includes(params.symbolPair.directionSymbol.toLowerCase()) ||
      directionAlternates.some((alternate) => lower.includes(alternate))
    );
  }) || endingText.includes(params.symbolPair.directionSymbol.toLowerCase()) ||
    directionAlternates.some((alternate) => endingText.includes(alternate));
  const endingHasLongItalic = endingItalics.some((span) => countWords(span) > 6);
  if (!endingHasSymbolEcho || endingHasLongItalic) {
    issues.push({
      code: "SYMBOL_ENDING_ECHO_MISSING",
      page: endingPage,
      message:
        "Ending italic line must echo direction symbol (or alternate) and stay within 6 words."
    });
  }

  const explainedPattern = /\bsymbolise|symbolize|represente|represents|signifie|means\b/i;
  for (const page of pages) {
    if (explainedPattern.test(String(page.text ?? ""))) {
      issues.push({
        code: "SYMBOL_EXPLAINED",
        page: page.page,
        message: "Symbol usage must stay suggestive and never be explained directly."
      });
    }
  }

  return issues;
}
