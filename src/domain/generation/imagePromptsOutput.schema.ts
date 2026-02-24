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

const imagePageSchema = z
  .object({
    page: z.number().int().positive(),
    beat_tag: beatTag,
    short_summary: z.string(),
    must_include: z.array(tokenEnum).min(1),
    illustration_prompt: z.string(),
    reference_block: z.string().optional()
  })
  .strict();

const identitySchema = z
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
  .strict();

const baseImagePromptsSchema = z
  .object({
    type: z.literal("IMAGE_PROMPTS_JSON"),
    visual_style: z.string(),
    color_palette: z.string(),
    consistency_ref_used: z.boolean(),
    pages: z.array(imagePageSchema),
    climax_pages: z.array(z.number().int().positive()),
    identity: identitySchema.optional(),
    qa_hints: z.array(z.string()).optional(),
    safety: z
      .object({
        pegi_level: z.union([z.literal(3), z.literal(7)]),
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

export function createImagePromptsOutputSchema(params: {
  totalPages: number;
  climaxPagesCount: number;
}) {
  return baseImagePromptsSchema.superRefine((val, ctx) => {
    if (val.pages.length !== params.totalPages) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `pages length must be ${params.totalPages}`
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

export type ImagePromptsOutput = z.infer<typeof baseImagePromptsSchema>;
