import { z } from "zod";
import { type GenerationInputV1 } from "../generation/generationInput.js";
import { validateGenerationInput } from "../generation/validateGenerationInput.js";
import { createStoryOutputSchema, type StoryOutput } from "../generation/storyOutput.schema.js";
import {
  createImagePromptsOutputSchema,
  type ImagePromptsOutput
} from "../generation/imagePromptsOutput.schema.js";
import { workbookPlanSchema } from "../workbook/plan.schema.js";
import { workbookPromptOutputSchema } from "../workbook/generator.js";
import { STORY_IMAGE_PAGES_TOTAL } from "../../config/imagePlan.js";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asRecordArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Record<string, unknown> => !!item && typeof item === "object");
}

function asString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0);
}

function uniqueStrings(values: Iterable<string>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const key = value.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function joinUniqueText(parts: unknown[]): string {
  const values = uniqueStrings(parts.map((part) => asString(part) ?? ""));
  return values.join("\n\n");
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    const str = asString(value);
    if (str) return str;
  }
  return null;
}

function pickPrimaryPhysicalPageInPair(
  left: Record<string, unknown>,
  right: Record<string, unknown>
): [Record<string, unknown>, Record<string, unknown>] {
  // v13-style "24 physical pages" often encodes a text/image pair per spread.
  // For v12 compatibility we keep one narrative page per pair instead of concatenating both.
  const leftText = asString(left.text);
  const rightText = asString(right.text);
  if (leftText) return [left, right];
  if (rightText) return [right, left];
  if (Object.keys(left).length) return [left, right];
  return [right, left];
}

function collapseStoryPagePairs(
  pages: Record<string, unknown>[],
  expectedTotalPages: number
): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < expectedTotalPages; i += 1) {
    const left = asRecord(pages[i * 2]) ?? {};
    const right = asRecord(pages[i * 2 + 1]) ?? {};
    const [primary, secondary] = pickPrimaryPhysicalPageInPair(left, right);
    const text = pickString(primary.text, secondary.text) ?? "";
    const secondaryCharacters = uniqueStrings([
      ...asStringArray(left.secondaryCharacters),
      ...asStringArray(right.secondaryCharacters)
    ]);
    const base = Object.keys(primary).length ? primary : secondary;
    const next: Record<string, unknown> = {
      ...base,
      page: i + 1,
      beat_tag: pickString(primary.beat_tag, secondary.beat_tag, left.beat_tag, right.beat_tag) ?? "explore",
      sceneIntent:
        pickString(primary.sceneIntent, secondary.sceneIntent, left.sceneIntent, right.sceneIntent) ??
        undefined,
      secondary_echo: pickString(
        primary.secondary_echo,
        secondary.secondary_echo,
        left.secondary_echo,
        right.secondary_echo
      ),
      externalChallenge:
        pickString(
          primary.externalChallenge,
          secondary.externalChallenge,
          left.externalChallenge,
          right.externalChallenge
        ) ?? undefined,
      internalChallenge:
        pickString(
          primary.internalChallenge,
          secondary.internalChallenge,
          left.internalChallenge,
          right.internalChallenge
        ) ?? undefined,
      text
    };
    if (secondaryCharacters.length > 0) {
      next.secondaryCharacters = secondaryCharacters;
    } else if ("secondaryCharacters" in next) {
      next.secondaryCharacters = [];
    }
    out.push(next);
  }
  return out;
}

function collapseStorySummaryPairs(
  summaries: Record<string, unknown>[],
  expectedTotalPages: number
): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < expectedTotalPages; i += 1) {
    const left = asRecord(summaries[i * 2]) ?? {};
    const right = asRecord(summaries[i * 2 + 1]) ?? {};
    const [primary, secondary] = pickPrimaryPhysicalPageInPair(left, right);
    const mustInclude = uniqueStrings([
      ...asStringArray(left.must_include),
      ...asStringArray(right.must_include)
    ]);
    const base = Object.keys(primary).length ? primary : secondary;
    out.push({
      ...base,
      page: i + 1,
      beat_tag:
        pickString(primary.beat_tag, secondary.beat_tag, left.beat_tag, right.beat_tag) ?? "explore",
      short_summary:
        pickString(primary.short_summary, secondary.short_summary, left.short_summary, right.short_summary) ||
        "",
      must_include: mustInclude.length > 0 ? mustInclude : ["HERO"]
    });
  }
  return out;
}

function normalizePhysicalPageStoryToSpreadStory(
  data: Record<string, unknown>,
  expectedTotalPages: number,
  expectedClimaxPages: number[]
): Record<string, unknown> {
  const pages = asRecordArray(data.pages);
  const summaries = asRecordArray(data.page_summaries);
  const doubledPages = pages.length === expectedTotalPages * 2;
  const doubledSummaries = summaries.length === expectedTotalPages * 2;
  if (!doubledPages && !doubledSummaries) return data;

  const next: Record<string, unknown> = { ...data };
  if (doubledPages) {
    next.pages = collapseStoryPagePairs(pages, expectedTotalPages);
  }
  if (doubledSummaries) {
    next.page_summaries = collapseStorySummaryPairs(summaries, expectedTotalPages);
  }
  if (Array.isArray(data.climax_pages)) {
    next.climax_pages = [...expectedClimaxPages];
  }
  const book = asRecord(data.book);
  if (book) {
    next.book = {
      ...book,
      total_pages: expectedTotalPages
    };
  }
  return next;
}

export function assertGenerationInput(data: unknown): GenerationInputV1 {
  return validateGenerationInput(data);
}

export function assertStoryOutputForInput(
  data: unknown,
  input: GenerationInputV1
): StoryOutput {
  const expectedTotalPages = input.book.totalPages;
  const expectedClimaxCount = input.book.climaxPagesCount;
  const expectedClimaxStart = Math.max(1, expectedTotalPages - expectedClimaxCount + 1);
  const expectedClimaxPages = Array.from({ length: expectedClimaxCount }, (_, i) => expectedClimaxStart + i);
  const source =
    data && typeof data === "object" && !Array.isArray(data)
      ? normalizePhysicalPageStoryToSpreadStory(
          data as Record<string, unknown>,
          expectedTotalPages,
          expectedClimaxPages
        )
      : data;

  const candidate =
    source && typeof source === "object"
      ? ({
          ...(source as Record<string, unknown>),
          book:
            (source as any).book && typeof (source as any).book === "object"
              ? {
                  ...(source as any).book,
                  total_pages: expectedTotalPages,
                  climax_pages_count: expectedClimaxCount
                }
              : (source as any).book,
          climax_pages:
            Array.isArray((source as any).climax_pages) &&
            (source as any).climax_pages.length === expectedClimaxCount
              ? (source as any).climax_pages
              : expectedClimaxPages
        } as Record<string, unknown>)
      : source;

  return createStoryOutputSchema({
    totalPages: input.book.totalPages,
    climaxPagesCount: input.book.climaxPagesCount
  }).parse(candidate);
}

export function assertImagePromptsForInput(
  data: unknown,
  input: GenerationInputV1
): ImagePromptsOutput {
  const expectedPages = Math.min(input.book.totalPages, STORY_IMAGE_PAGES_TOTAL);
  return createImagePromptsOutputSchema({
    totalPages: expectedPages,
    climaxPagesCount: input.book.climaxPagesCount
  }).parse(data);
}

export function assertWorkbookPlan(data: unknown) {
  return workbookPlanSchema.parse(data);
}

const workbookPromptsEnvelopeSchema = z
  .object({
    promptTemplate: z.string().min(1),
    promptVersion: z.string().min(1),
    activities: z.array(workbookPromptOutputSchema),
    solutions: z.array(workbookPromptOutputSchema)
  })
  .strict();

export function assertWorkbookPromptsEnvelope(data: unknown) {
  return workbookPromptsEnvelopeSchema.parse(data);
}
