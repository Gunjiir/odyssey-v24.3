import { z } from "zod";
import {
  AURA_COLOR_IDS,
  FEAR_TO_SOLVE_IDS,
  FINAL_BADGE_IDS,
  MAGIC_SYMBOL_IDS,
  NARRATIVE_ARCHETYPE_IDS,
  PASSION_IDS
} from "../catalogs/story.js";
import { UNIVERSE_IDS } from "../catalogs/universe.js";
import { INCLUSION_POWER_IDS, INCLUSION_THEME_IDS, MAGICAL_TOOL_IDS } from "../catalogs/inclusion.js";
import { COMFORT_OBJECT_TYPE_IDS, PET_TYPE_IDS } from "../catalogs/anchors.js";
import { COLOR_PALETTE_IDS } from "../catalogs/style.js";
import { visualStyleIdSchema } from "../styles/visualStyles.js";
import { LANGUAGE_IDS } from "../catalogs/language.js";
import { EMOTIONAL_PROFILE_IDS } from "../catalogs/emotionalProfiles.js";

export const ENUMS = {
  AGING_MODE: ["COCON", "ACTION", "HEROIQUE"],
  PEGI_LEVEL: [3, 7],
  UNIVERSE_CATEGORY: UNIVERSE_IDS,
  NARRATIVE_ARCHETYPE: NARRATIVE_ARCHETYPE_IDS,
  PASSION: PASSION_IDS,
  FEAR_TO_SOLVE: FEAR_TO_SOLVE_IDS,
  AURA_COLOR: AURA_COLOR_IDS,
  MAGIC_SYMBOL: MAGIC_SYMBOL_IDS,
  FINAL_BADGE: FINAL_BADGE_IDS,
  INCLUSION_THEME: INCLUSION_THEME_IDS,
  INCLUSION_POWER: INCLUSION_POWER_IDS,
  MAGICAL_TOOL: MAGICAL_TOOL_IDS,
  EMOTIONAL_PROFILE: EMOTIONAL_PROFILE_IDS,
  COMFORT_OBJECT_TYPE: COMFORT_OBJECT_TYPE_IDS,
  PET_TYPE: PET_TYPE_IDS,
  COLOR_PALETTE: COLOR_PALETTE_IDS,
  LANGUAGE_PRIMARY: LANGUAGE_IDS
} as const;

const nonEmptyString = z.string().trim().min(1);
const nullableString = nonEmptyString.nullable();
const shortRequiredString = z.string().trim().min(1).max(32);

export const generationInputSchema = z
  .object({
    schemaVersion: z.literal(1),
    volumeNumber: z.number().int().min(1).max(6).default(1),
    child: z
      .object({
        name: shortRequiredString,
        age: z.number().int().min(3).max(12),
        gender: nullableString,
        avatarDescription: nullableString
      })
      .strict(),
    aging: z
      .object({
        mode: z.enum(ENUMS.AGING_MODE)
      })
      .strict(),
    anchors: z
      .object({
        comfortObject: z
          .object({
            name: nullableString,
            type: z.enum(ENUMS.COMFORT_OBJECT_TYPE).nullable()
          })
          .strict(),
        pet: z
          .object({
            name: nullableString,
            type: z.enum(ENUMS.PET_TYPE).nullable()
          })
          .strict(),
        parent: z
          .object({
            name: shortRequiredString,
            phraseRefuge: nullableString
          })
          .strict()
      })
      .strict(),
    inclusion: z
      .object({
        companionName: nullableString,
        theme: z.enum(ENUMS.INCLUSION_THEME).nullable(),
        magicalTool: z.enum(ENUMS.MAGICAL_TOOL).nullable(),
        power: z.enum(ENUMS.INCLUSION_POWER).nullable(),
        emotionalProfileId: z.enum(ENUMS.EMOTIONAL_PROFILE).nullable().optional()
      })
      .strict(),
    narrative: z
      .object({
        universeCategory: z.enum(ENUMS.UNIVERSE_CATEGORY).nullable(),
        archetype: z.enum(ENUMS.NARRATIVE_ARCHETYPE).nullable()
      })
      .strict(),
    passions: z
      .object({
        p1: z.enum(ENUMS.PASSION).nullable(),
        p2: z.enum(ENUMS.PASSION).nullable()
      })
      .strict(),
    fear: z
      .object({
        toSolve: z.enum(ENUMS.FEAR_TO_SOLVE).nullable()
      })
      .strict(),
    symbolism: z
      .object({
        auraColor: z.enum(ENUMS.AURA_COLOR).nullable(),
        magicSymbol: z.enum(ENUMS.MAGIC_SYMBOL).nullable(),
        finalBadge: z.enum(ENUMS.FINAL_BADGE).nullable()
      })
      .strict(),
    visual: z
      .object({
        style: visualStyleIdSchema.nullable(),
        colorPalette: z.enum(ENUMS.COLOR_PALETTE).nullable(),
        consistencyRef: nullableString
      })
      .strict(),
    languages: z
      .object({
        primary: z.enum(ENUMS.LANGUAGE_PRIMARY).nullable(),
        secondary: nullableString
      })
      .strict(),
    book: z
      .object({
        totalPages: z.literal(12),
        climaxPagesCount: z.number().int().positive()
      })
      .strict(),
    story: z
      .object({
        totalPages: z.literal(12)
      })
      .strict(),
    workbook: z
      .object({
        totalPages: z.literal(50)
      })
      .strict(),
    safety: z
      .object({
        pegiLevel: z.union([z.literal(3), z.literal(7)]),
        contentFilterStrict: z.boolean(),
        hallucinationGuard: z.boolean()
      })
      .strict()
  })
  .strict();

export type GenerationInputV1 = z.infer<typeof generationInputSchema>;

function formatIssues(issues: z.ZodIssue[]): string[] {
  return issues.map((issue) => {
    const path = issue.path.length ? issue.path.join(".") : "root";
    return `${path}: ${issue.message}`;
  });
}

export function validateGenerationInput(input: unknown): GenerationInputV1 {
  const parsed = generationInputSchema.safeParse(input);
  if (parsed.success) return parsed.data;
  const details = formatIssues(parsed.error.issues);
  const err = new Error(`INPUT_INVALID: ${details.join("; ")}`);
  (err as { details?: string[] }).details = details;
  throw err;
}
