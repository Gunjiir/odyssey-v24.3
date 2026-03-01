import { z } from "zod";
import { imageDirectiveSchema } from "./imageDirectives.js";
import { visualCoherenceSchema } from "./visualCoherence.js";

export const beatTag = z.enum(["intro", "explore", "challenge", "bond", "climax", "resolution"]);
export const tokenEnum = z.enum([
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

export const storySceneSchema = z
  .object({
    spread: z.number().int().positive(),
    beat_tag: beatTag,
    blocks: z.array(z.string().min(1)).min(3).max(6),
    secondary_echo: z.string().nullable()
  })
  .strict();

export const storySceneSummarySchema = z
  .object({
    spread: z.number().int().positive(),
    beat_tag: beatTag,
    short_summary: z.string().min(1),
    must_include: z.array(tokenEnum).min(1)
  })
  .strict();

export const storyOutputV3Schema = z
  .object({
    type: z.literal("STORY_JSON_V3"),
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
        total_spreads: z.number().int().positive(),
        physical_pages: z.number().int().positive(),
        pegi_level: z.union([z.literal(3), z.literal(7)])
      })
      .strict(),
    scenes: z.array(storySceneSchema),
    climax_spreads: z.array(z.number().int().positive()),
    final_badge: z.string(),
    closing_mantra: z.string(),
    scene_summaries: z.array(storySceneSummarySchema),
    image_directives: z.array(imageDirectiveSchema).length(12).optional(),
    visual_coherence: visualCoherenceSchema.optional(),
    safety: z
      .object({
        content_filter_strict: z.boolean(),
        hallucination_guard: z.boolean(),
        notes: z.string()
      })
      .strict()
  })
  .strict();

export type StoryOutputV3Core = z.infer<typeof storyOutputV3Schema>;
export type StoryScene = z.infer<typeof storySceneSchema>;
export type StorySceneSummary = z.infer<typeof storySceneSummarySchema>;
