import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import { countLiteralOccurrences, pagesContainingLiteral } from "../refuge.js";
import type { FearMotif, PassionMotif } from "./normalize.js";
import type { MotifPlan } from "./plan.js";

export type MotifValidationIssue = {
  page: number;
  code:
    | "REFUGE_PHRASE_COUNT_INVALID"
    | "REFUGE_CONSECUTIVE"
    | "REFUGE_SEGMENT_MISSING"
    | "PARENT_NAME_COUNT_INVALID"
    | "ANCHOR_NAME_OVERUSED"
    | "ANCHOR_NAME_CONSECUTIVE"
    | "ANCHOR_ITALICS_COUNT_INVALID"
    | "ANCHOR_ITALIC_TOO_LONG"
    | "ANCHOR_ITALIC_TONE_DRIFT"
    | "ANCHOR_ITALIC_SOLVING_VERB"
    | "FEAR_TRIGGER_MISSING"
    | "FEAR_DECISION_ACTION_MISSING"
    | "PASSION_MOTIF_MISSING"
    | "PASSION_LABEL_OVERUSED";
  message: string;
  suggestion?: string;
};

export type StoryPageLike = Pick<StoryOutput["pages"][number], "page" | "text">;

function asPages(story: StoryOutput | StoryPageLike[]): StoryPageLike[] {
  if (Array.isArray(story)) return story;
  return story.pages;
}

function includesAnyPhrase(text: string, candidates: string[]): boolean {
  const normalized = String(text ?? "").toLowerCase();
  return candidates.some((candidate) => normalized.includes(String(candidate ?? "").toLowerCase()));
}

function countWords(text: string): number {
  const matches = String(text ?? "").match(/\p{L}[\p{L}'-]*/gu);
  return matches ? matches.length : 0;
}

function findItalicSpans(text: string): string[] {
  const source = String(text ?? "");
  const spans: string[] = [];
  const regex = /\*([^*\n]+)\*/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    const candidate = String(match[1] ?? "").trim();
    if (candidate) spans.push(candidate);
  }
  return spans;
}

function hasConsecutivePages(pages: number[]): boolean {
  for (let idx = 1; idx < pages.length; idx += 1) {
    if (pages[idx] === pages[idx - 1] + 1) return true;
  }
  return false;
}

export function validateRefugePhrase(
  story: StoryOutput | StoryPageLike[],
  refugePhrase?: string | null,
  targetPages?: number[] | null
): MotifValidationIssue[] {
  const phrase = String(refugePhrase ?? "").trim();
  if (!phrase) return [];
  const pages = asPages(story);
  const allText = pages.map((page) => page.text ?? "").join(" ");
  const count = countLiteralOccurrences(allText, phrase);
  const hitPages = pagesContainingLiteral(pages as Array<{ page: number; text?: string | null }>, phrase)
    .sort((a, b) => a - b);
  const expected = Array.isArray(targetPages) && targetPages.length ? targetPages : [8, 10, 12];
  const issues: MotifValidationIssue[] = [];

  if (count < 2 || count > 3) {
    issues.push({
      page: expected[0] ?? 8,
      code: "REFUGE_PHRASE_COUNT_INVALID",
      message: `Refuge phrase count must be 2..3 (got ${count})`,
      suggestion: "Use the refuge phrase near failure/decision, with optional resolution echo."
    });
  }

  if (hasConsecutivePages(hitPages)) {
    issues.push({
      page: hitPages.find((value, idx) => idx > 0 && value === hitPages[idx - 1] + 1) ?? expected[1] ?? 10,
      code: "REFUGE_CONSECUTIVE",
      message: "Refuge phrase cannot appear on consecutive pages",
      suggestion: "Keep at least one page gap between refuge phrase mentions."
    });
  }

  const hasFailureDecisionWindow = hitPages.some((page) => page >= 7 && page <= 10);
  if (!hasFailureDecisionWindow) {
    issues.push({
      page: expected[0] ?? 8,
      code: "REFUGE_SEGMENT_MISSING",
      message: "Refuge phrase must appear at least once in pages 7-10",
      suggestion: `Target pages: ${expected[0] ?? 8}, ${expected[1] ?? 10}`
    });
  }

  if (count === 3) {
    const hasResolution = hitPages.some((page) => page === 12);
    if (!hasResolution) {
      issues.push({
        page: expected[2] ?? 12,
        code: "REFUGE_SEGMENT_MISSING",
        message: "Third refuge phrase mention should appear on page 12",
        suggestion: `Place the third mention near page ${expected[2] ?? 12}.`
      });
    }
  }

  return issues;
}

export function validateParentName(
  story: StoryOutput | StoryPageLike[],
  parentName?: string | null
): MotifValidationIssue[] {
  const name = String(parentName ?? "").trim();
  if (!name) return [];
  const pages = asPages(story);
  const allText = pages.map((page) => page.text ?? "").join(" ");
  const count = countLiteralOccurrences(allText, name);
  const hitPages = pagesContainingLiteral(pages as Array<{ page: number; text?: string | null }>, name)
    .sort((a, b) => a - b);
  const issues: MotifValidationIssue[] = [];

  if (count < 1 || count > 2) {
    issues.push({
      page: 10,
      code: "PARENT_NAME_COUNT_INVALID",
      message: `Parent name count must be 1..2 (got ${count})`,
      suggestion: "Mention the parent name once, optionally twice, and keep it subtle."
    });
  }
  if (hasConsecutivePages(hitPages)) {
    issues.push({
      page: hitPages.find((value, idx) => idx > 0 && value === hitPages[idx - 1] + 1) ?? 10,
      code: "ANCHOR_NAME_CONSECUTIVE",
      message: "Parent name appears on consecutive pages",
      suggestion: "Space parent name mentions across non-consecutive pages."
    });
  }

  return issues;
}

export function validateAnchorName(
  story: StoryOutput | StoryPageLike[],
  anchorName?: string | null
): MotifValidationIssue[] {
  const name = String(anchorName ?? "").trim();
  if (!name) return [];
  const pages = asPages(story);
  const allText = pages.map((page) => page.text ?? "").join(" ");
  const count = countLiteralOccurrences(allText, name);
  const hitPages = pagesContainingLiteral(pages as Array<{ page: number; text?: string | null }>, name)
    .sort((a, b) => a - b);
  const issues: MotifValidationIssue[] = [];
  if (count > 3) {
    issues.push({
      page: hitPages[3] ?? 12,
      code: "ANCHOR_NAME_OVERUSED",
      message: `Anchor name appears too many times (${count} > 3)`,
      suggestion: "Keep anchor name mentions to three or fewer."
    });
  }
  if (hasConsecutivePages(hitPages)) {
    issues.push({
      page: hitPages.find((value, idx) => idx > 0 && value === hitPages[idx - 1] + 1) ?? 8,
      code: "ANCHOR_NAME_CONSECUTIVE",
      message: "Anchor name appears on consecutive pages",
      suggestion: "Space anchor name mentions across non-consecutive pages."
    });
  }
  return issues;
}

export function validateAnchorItalics(
  story: StoryOutput | StoryPageLike[],
  params: {
    anchorName?: string | null;
    allowedVoiceLines?: string[] | null;
  }
): MotifValidationIssue[] {
  const hasAnchor = Boolean(String(params.anchorName ?? "").trim());
  if (!hasAnchor) return [];
  const allowed = new Set((params.allowedVoiceLines ?? []).map((line) => String(line).toLowerCase().trim()));
  const solvingVerbPattern = /\b(fix|solve|done|regle|r[ée]gle|fini|i know|je sais|its done|c'est regle)\b/i;
  const voiceCuePattern = /dans son imagination|in imagination|echo interieur|inner echo/i;
  const spansByPage = asPages(story)
    .map((page) => ({ page: page.page, text: String(page.text ?? ""), spans: findItalicSpans(page.text ?? "") }))
    .filter((entry) => entry.spans.length > 0);
  const allSpans = spansByPage.flatMap((entry) =>
    entry.spans.map((text) => ({ page: entry.page, pageText: entry.text, text }))
  );
  const voiceSpans = allSpans.filter((span) => voiceCuePattern.test(span.pageText));
  const issues: MotifValidationIssue[] = [];

  if (voiceSpans.length > 3) {
    issues.push({
      page: spansByPage[0]?.page ?? 8,
      code: "ANCHOR_ITALICS_COUNT_INVALID",
      message: `Italic voice lines must be <=3 (got ${voiceSpans.length})`,
      suggestion: "Keep imaginary voice lines short and limited."
    });
  }

  for (const span of voiceSpans) {
    if (countWords(span.text) > 8) {
      issues.push({
        page: span.page,
        code: "ANCHOR_ITALIC_TOO_LONG",
        message: "Italic voice line exceeds 8 words",
        suggestion: "Keep each italic voice line brief (max 8 words)."
      });
    }
    if (allowed.size && !allowed.has(span.text.toLowerCase().trim())) {
      issues.push({
        page: span.page,
        code: "ANCHOR_ITALIC_TONE_DRIFT",
        message: "Italic voice line drifts from the planned constant tone",
        suggestion: "Use one of the approved gentle voice lines."
      });
    }
    if (solvingVerbPattern.test(span.text)) {
      issues.push({
        page: span.page,
        code: "ANCHOR_ITALIC_SOLVING_VERB",
        message: "Italic voice line should not claim to solve the conflict",
        suggestion: "Keep the voice as a gentle cue, not a solution."
      });
    }
  }

  return issues;
}

export function validateFearPassionIntegration(
  story: StoryOutput | StoryPageLike[],
  params: {
    fearMotif?: FearMotif | null;
    passionMotifs?: PassionMotif[] | null;
    motifPlan?: MotifPlan | null;
  }
): MotifValidationIssue[] {
  const pages = asPages(story);
  const issues: MotifValidationIssue[] = [];
  const fear = params.fearMotif;
  const passions = params.passionMotifs ?? [];
  const plan = params.motifPlan;

  if (fear) {
    const failureText = pages
      .filter((page) => page.page >= 7 && page.page <= 9)
      .map((page) => page.text ?? "")
      .join(" ");
    if (!includesAnyPhrase(failureText, [...fear.triggers, ...fear.microActions])) {
      issues.push({
        page: plan?.fear.failurePage ?? 8,
        code: "FEAR_TRIGGER_MISSING",
        message: "Fear trigger or first micro-action missing in failure segment",
        suggestion: "Show one trigger and one concrete micro-action in pages 7-9."
      });
    }

    const decisionText = pages
      .filter((page) => page.page >= 9 && page.page <= 11)
      .map((page) => page.text ?? "")
      .join(" ");
    if (!includesAnyPhrase(decisionText, fear.microActions)) {
      issues.push({
        page: plan?.fear.decisionPage ?? 10,
        code: "FEAR_DECISION_ACTION_MISSING",
        message: "Decision/climax segment lacks fear-linked micro-action",
        suggestion: "Use one chosen micro-action during decision or climax pages."
      });
    }
  }

  const fullText = pages.map((page) => page.text ?? "").join(" ");
  for (const passion of passions) {
    if (!includesAnyPhrase(fullText, [...passion.objects, ...passion.microActions, ...passion.metaphors])) {
      issues.push({
        page: 10,
        code: "PASSION_MOTIF_MISSING",
        message: `Passion motif missing for ${passion.label}`,
        suggestion: "Add one passion object, micro-action, or metaphor organically."
      });
    }
    const labelCount = countLiteralOccurrences(fullText, passion.label);
    if (labelCount > 2) {
      issues.push({
        page: 12,
        code: "PASSION_LABEL_OVERUSED",
        message: `Passion label overused for ${passion.label} (${labelCount} > 2)`,
        suggestion: "Reduce direct label repeats and rely on motif imagery/actions."
      });
    }
  }

  return issues;
}
