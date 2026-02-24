import { z } from "zod";

const beatTag = z.enum(["intro", "explore", "challenge", "bond", "climax", "resolution"]);
const tokenEnum = z.enum([
  "HERO",
  "COMFORT_OBJECT",
  "PET",
  "INCLUSIVE_COMPANION",
  "MAGICAL_TOOL",
  "AURA_GLOW",
  "MAGIC_SYMBOL",
  "FEAR_CUE",
  "FINAL_BADGE",
  "UNIVERSE_FEATURE",
  "PASSION_1_CUE",
  "PASSION_2_CUE",
  "PARENT_PHRASE_REFUGE_MOMENT"
]);

const pageSchema = z
  .object({
    page: z.number().int().positive(),
    text: z.string(),
    secondary_echo: z.string().nullable(),
    beat_tag: beatTag,
    sceneIntent: z.string().optional(),
    secondaryCharacters: z.array(z.string()).optional(),
    externalChallenge: z.string().optional(),
    internalChallenge: z.string().optional()
  })
  .strict();

const pageSummarySchema = z
  .object({
    page: z.number().int().positive(),
    beat_tag: beatTag,
    short_summary: z.string(),
    must_include: z.array(tokenEnum).min(1)
  })
  .strict();

const baseStorySchema = z
  .object({
    type: z.literal("STORY_JSON"),
    title: z.string(),
    age_mode: z.enum(["COCON", "ACTION", "HEROIQUE"]),
    universe_category: z.string(),
    narrative_archetype: z.string(),
    hero: z
      .object({
        name: z.string(),
        age: z.number(),
        gender: z.enum(["M", "F", "Neutre", "Unknown"]),
        avatar_description: z.string(),
        aura_color: z.string(),
        magic_symbol: z.string()
      })
      .strict(),
    book: z
      .object({
        total_pages: z.number().int().positive(),
        climax_pages_count: z.number().int().positive(),
        pegi_level: z.union([z.literal(3), z.literal(7)])
      })
      .strict(),
    pages: z.array(pageSchema),
    climax_pages: z.array(z.number().int().positive()),
    final_badge: z.string(),
    closing_mantra: z.string(),
    page_summaries: z.array(pageSummarySchema),
    safety: z
      .object({
        content_filter_strict: z.boolean(),
        hallucination_guard: z.boolean(),
        notes: z.string()
      })
      .strict()
  })
  .strict();

function areConsecutive(values: number[]): boolean {
  if (!values.length) return false;
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] !== values[i - 1] + 1) return false;
  }
  return true;
}

export function createStoryOutputSchema(params: {
  totalPages: number;
  climaxPagesCount: number;
}) {
  return baseStorySchema.superRefine((val, ctx) => {
    if (val.pages.length !== params.totalPages) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `pages length must be ${params.totalPages}`
      });
    }
    if (val.page_summaries.length !== params.totalPages) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `page_summaries length must be ${params.totalPages}`
      });
    }
    if (val.climax_pages.length !== params.climaxPagesCount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `climax_pages length must be ${params.climaxPagesCount}`
      });
    }
    if (val.climax_pages.length && !areConsecutive(val.climax_pages)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "climax_pages must be consecutive"
      });
    }
  });
}

export type StoryOutput = z.infer<typeof baseStorySchema>;
