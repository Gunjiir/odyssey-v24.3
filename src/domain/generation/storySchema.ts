import { z } from "zod";
import { imageDirectiveSchema } from "./imageDirectives.js";
import { visualCoherenceSchema } from "./visualCoherence.js";

export const storySchema = z
  .object({
    type: z.literal("STORY_JSON_V3"),
    title: z.string().min(1),
    age_mode: z.enum(["COCON", "ACTION", "HEROIQUE"]),
    universe_category: z.string().min(1),
    narrative_archetype: z.string().min(1),
    hero: z
      .object({
        name: z.string().min(1),
        age: z.number().int().nonnegative(),
        gender: z.enum(["M", "F", "Neutre", "Unknown"]),
        avatar_description: z.string().min(1),
        aura_color: z.string().min(1),
        magic_symbol: z.string().min(1)
      })
      .strict(),
    book: z
      .object({
        total_spreads: z.number().int().positive(),
        physical_pages: z.number().int().positive(),
        pegi_level: z.union([z.literal(3), z.literal(7)])
      })
      .strict(),
    scenes: z
      .array(
        z
          .object({
            spread: z.number().int().positive(),
            blocks: z.array(z.string().min(1)).min(3).max(6),
            secondary_echo: z.string().nullable(),
            beat_tag: z.enum(["intro", "explore", "challenge", "bond", "climax", "resolution"])
          })
          .strict()
      )
      .length(12),
    climax_spreads: z.array(z.number().int().positive()).min(1),
    final_badge: z.string().min(1),
    closing_mantra: z.string().min(1),
    scene_summaries: z
      .array(
        z
          .object({
            spread: z.number().int().positive(),
            beat_tag: z.enum(["intro", "explore", "challenge", "bond", "climax", "resolution"]),
            short_summary: z.string().min(1),
            must_include: z
              .array(
                z.enum([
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
                ])
              )
              .min(1)
          })
          .strict()
      )
      .length(12),
    image_directives: z.array(imageDirectiveSchema).length(12).optional(),
    visual_coherence: visualCoherenceSchema.optional(),
    safety: z
      .object({
        content_filter_strict: z.boolean(),
        hallucination_guard: z.boolean(),
        notes: z.string().min(1)
      })
      .strict()
  })
  .strict();

export type StoryJson = z.infer<typeof storySchema>;
