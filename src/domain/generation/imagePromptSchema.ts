import { z } from "zod";

export const imagePromptSchema = z
  .object({
    type: z.literal("IMAGE_PROMPTS_JSON"),
    visual_style: z.string().min(1),
    color_palette: z.string().min(1),
    consistency_ref_used: z.boolean(),
    pages: z
      .array(
        z
          .object({
            page: z.number().int().positive(),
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
              .min(1),
            illustration_prompt: z.string().min(1)
          })
          .strict()
      )
      .min(1),
    climax_pages: z.array(z.number().int().positive()).min(1),
    identity: z
      .object({
        likeness_target: z.enum(["standard", "high"]),
        reference_assets: z
          .array(
            z
              .object({
                kind: z.string(),
                assetId: z.string()
              })
              .strict()
          )
          .default([])
      })
      .strict()
      .optional(),
    qa_hints: z.array(z.string()).optional(),
    safety: z
      .object({
        pegi_level: z.union([z.literal(3), z.literal(7)]),
        notes: z.string().min(1)
      })
      .strict()
  })
  .strict();

export type ImagePromptsJson = z.infer<typeof imagePromptSchema>;
