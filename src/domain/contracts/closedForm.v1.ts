import { z } from "zod";
import { CHILD_AGE_IDS, childGenderSchema } from "../catalogs/child.js";
import {
  comfortObjectTypeSchema,
  petTypeSchema,
  refugePhrasePresetSchema
} from "../catalogs/anchors.js";
import {
  inclusionThemeSchema,
  inclusiveCompanionNamePresetSchema,
  magicalToolSchema,
  inclusionPowerSchema
} from "../catalogs/inclusion.js";
import { emotionalProfileSchema } from "../catalogs/emotionalProfiles.js";
import {
  narrativeArchetypeSchema,
  passionSchema,
  fearToSolveSchema,
  auraColorSchema,
  magicSymbolSchema,
  finalBadgeSchema
} from "../catalogs/story.js";
import { universeSchema } from "../catalogs/universe.js";
import {
  hairStyleSchema,
  hairColorSchema,
  eyeColorSchema,
  skinToneSchema,
  glassesSchema,
  hearingAidSchema,
  mobilitySchema,
  signatureMarkSchema
} from "../catalogs/avatar.js";
import { languageSchema } from "../catalogs/language.js";
import { visualStyleCatalogSchema, colorPaletteSchema } from "../catalogs/style.js";
import { pegiLevelSchema, contentFilterStrictSchema, hallucinationGuardSchema } from "../catalogs/safety.js";
import {
  workbookLineArtStyleSchema,
  workbookZoneEcritureLangueSchema,
  answerSheetModeSchema,
  workbookCorrectionPolicySchema
} from "../catalogs/workbook.js";
import { seasonSchema } from "../catalogs/season.js";
import { deriveAgingModeFromAge, deriveClimaxPagesCount } from "./derive.js";

export const SCHEMA_VERSION = 1 as const;

const textShort = z.string().min(1).max(20);
const textOptional = z.string().min(1).max(20).optional();
const textRefuge = z.string().min(1).max(60);
const assetIdSchema = z.string().min(1).max(128);

const childAgeSchema = z.number().int().min(3).max(12).refine((v) => CHILD_AGE_IDS.includes(v as any), {
  message: "childAge must be between 3 and 12"
});

const agingModeSchema = z.enum(["COCON", "ACTION", "HEROIQUE"]);
const uploadModeSchema = z.enum(["none", "upload"]);
const uploadItemSchema = z
  .object({
    mode: uploadModeSchema,
    assetId: assetIdSchema.optional()
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.mode === "upload" && !val.assetId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["assetId"],
        message: "assetId required when mode=upload"
      });
    }
    if (val.mode === "none" && val.assetId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["assetId"],
        message: "assetId must be empty when mode=none"
      });
    }
  });

const uploadsSchema = z
  .object({
    childPhoto: uploadItemSchema,
    parentPhoto: uploadItemSchema.optional(),
    comfortObjectPhoto: uploadItemSchema.optional(),
    petPhoto: uploadItemSchema.optional()
  })
  .strict();

const identitySchema = z
  .object({
    likenessTarget: z.enum(["standard", "high"]),
    consentConfirmed: z.boolean()
  })
  .strict();

const closedBookBaseSchema = z
  .object({
    childName: textShort,
    childAge: childAgeSchema,
    childGender: childGenderSchema,
    avatar: z
      .object({
        hairStyle: hairStyleSchema,
        hairColor: hairColorSchema,
        eyeColor: eyeColorSchema,
        skinTone: skinToneSchema,
        glasses: glassesSchema,
        hearingAid: hearingAidSchema,
        mobility: mobilitySchema,
        signatureMark: signatureMarkSchema
      })
      .strict()
      .optional(),
    agingMode: agingModeSchema.optional().nullable(),
    uploads: uploadsSchema.default({ childPhoto: { mode: "none" } }),
    identity: identitySchema.optional(),
    comfortObject: z
      .object({
        type: comfortObjectTypeSchema,
        name: textOptional
      })
      .strict(),
    pet: z
      .object({
        type: petTypeSchema,
        name: textOptional
      })
      .strict(),
    parentName: textOptional,
    refugePhrase: z
      .object({
        presetId: refugePhrasePresetSchema,
        customText: textRefuge.optional()
      })
      .strict(),
    inclusion: z
      .object({
        theme: inclusionThemeSchema,
        emotionalProfileId: emotionalProfileSchema.optional(),
        companionNamePreset: inclusiveCompanionNamePresetSchema,
        companionCustomName: textOptional,
        magicalTool: magicalToolSchema,
        inclusionPower: inclusionPowerSchema
      })
      .strict(),
    universe: universeSchema,
    narrativeArchetype: narrativeArchetypeSchema,
    passions: z.array(passionSchema).min(1).max(3),
    fearToSolve: fearToSolveSchema,
    auraColor: auraColorSchema,
    magicSymbol: magicSymbolSchema,
    finalBadge: finalBadgeSchema,
    visualStyleId: visualStyleCatalogSchema,
    colorPalette: colorPaletteSchema,
    languages: z
      .object({
        primary: languageSchema,
        secondary: languageSchema.optional()
      })
      .strict(),
    season: z
      .object({
        seasonId: seasonSchema.default("NONE")
      })
      .strict()
      .default({ seasonId: "NONE" }),
    volumeNumber: z.number().int().min(1).max(6).default(1),
    dashboard: z
      .object({
        enabled: z.boolean().default(true),
        qrPlacement: z.enum(["end", "inside_cover", "both"]).default("end")
      })
      .strict()
      .default({ enabled: true, qrPlacement: "end" }),
    totalPages: z.literal(12),
    climaxPagesCount: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    safety: z
      .object({
        pegiLevel: pegiLevelSchema,
        contentFilterStrict: contentFilterStrictSchema,
        hallucinationGuard: hallucinationGuardSchema
      })
      .strict()
  })
  .strict();

const applyClosedFormRefinements = <T extends z.ZodTypeAny>(schema: T) =>
  schema.superRefine((data: any, ctx) => {
    const uploads = data.uploads ?? { childPhoto: { mode: "none" } };
    const anyUpload = Boolean(
      uploads.childPhoto?.mode === "upload" ||
        uploads.parentPhoto?.mode === "upload" ||
        uploads.comfortObjectPhoto?.mode === "upload" ||
        uploads.petPhoto?.mode === "upload"
    );
    if (uploads.childPhoto?.mode !== "upload" && !data.avatar) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["avatar"],
        message: "avatar is required when childPhoto.mode=none"
      });
    }
    if (anyUpload && !data.identity?.consentConfirmed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["identity", "consentConfirmed"],
        message: "consentConfirmed must be true when uploads are provided"
      });
    }
    if (data.languages?.secondary && data.languages.secondary === data.languages.primary) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["languages", "secondary"],
        message: "secondaryLanguage must differ from primary"
      });
    }
    if (data.refugePhrase?.presetId === "custom" && !data.refugePhrase.customText) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["refugePhrase", "customText"],
        message: "customText required when presetId=custom"
      });
    }
    if (data.refugePhrase?.presetId !== "custom" && data.refugePhrase?.customText) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["refugePhrase", "customText"],
        message: "customText must be empty unless presetId=custom"
      });
    }
    if (data.inclusion?.companionNamePreset === "custom" && !data.inclusion.companionCustomName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["inclusion", "companionCustomName"],
        message: "companionCustomName required when companionNamePreset=custom"
      });
    }
    if (data.inclusion?.companionNamePreset !== "custom" && data.inclusion?.companionCustomName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["inclusion", "companionCustomName"],
        message: "companionCustomName must be empty unless preset=custom"
      });
    }
  });

export const closedBookFormSchemaV1 = applyClosedFormRefinements(closedBookBaseSchema);

export const closedWorkbookFormSchemaV1 = applyClosedFormRefinements(
  closedBookBaseSchema.extend({
    universe: universeSchema.optional(),
    workbook: z
      .object({
        totalPages: z.literal(50),
        correctionPolicy: workbookCorrectionPolicySchema.default("auto_by_aging"),
        answerSheetMode: answerSheetModeSchema.optional(),
        separateCorrectionsPdf: z.boolean().optional(),
        lineArtStyle: workbookLineArtStyleSchema,
        zoneEcritureLangue: workbookZoneEcritureLangueSchema,
        planMode: z.literal("auto"),
        pointAndClickEnabled: z.boolean()
      })
      .strict()
  }).strict()
);

export type ClosedBookFormV1 = z.infer<typeof closedBookFormSchemaV1>;
export type ClosedWorkbookFormV1 = z.infer<typeof closedWorkbookFormSchemaV1>;

export function buildClosedBookExample(): ClosedBookFormV1 {
  const age = 7;
  const agingMode = deriveAgingModeFromAge(age);
  return closedBookFormSchemaV1.parse({
    childName: "Mila",
    childAge: age,
    childGender: "neutral",
    avatar: {
      hairStyle: "short",
      hairColor: "brown",
      eyeColor: "hazel",
      skinTone: "medium",
      glasses: "none",
      hearingAid: "none",
      mobility: "none",
      signatureMark: "freckles"
    },
    agingMode,
    uploads: { childPhoto: { mode: "none" } },
    identity: { likenessTarget: "standard", consentConfirmed: false },
    comfortObject: { type: "teddy", name: "Mallow" },
    pet: { type: "cat", name: "Nova" },
    parentName: "Alex",
    refugePhrase: { presetId: "preset_2" },
    inclusion: {
      theme: "none",
      emotionalProfileId: "explorer_energetic",
      companionNamePreset: "Lumi",
      magicalTool: "calm_compass",
      inclusionPower: "calming_light"
    },
    universe: "FOREST",
    narrativeArchetype: "tiny_explorer",
    passions: ["music", "puzzles"],
    fearToSolve: "new_places",
    auraColor: "blue",
    magicSymbol: "spiral_star",
    finalBadge: "star_friend",
    visualStyleId: "watercolor_soft",
    colorPalette: "soft_pastel",
    languages: { primary: "fr" },
    season: { seasonId: "NONE" },
    volumeNumber: 1,
    dashboard: { enabled: true, qrPlacement: "end" },
    totalPages: 12,
    climaxPagesCount: deriveClimaxPagesCount(agingMode),
    safety: {
      pegiLevel: 3,
      contentFilterStrict: true,
      hallucinationGuard: true
    }
  });
}

export function buildClosedWorkbookExample(): ClosedWorkbookFormV1 {
  const base = buildClosedBookExample();
  return closedWorkbookFormSchemaV1.parse({
    ...base,
    workbook: {
      totalPages: 50,
      correctionPolicy: "auto_by_aging",
      lineArtStyle: "worksheet_bw",
      zoneEcritureLangue: false,
      planMode: "auto",
      pointAndClickEnabled: true
    }
  });
}
