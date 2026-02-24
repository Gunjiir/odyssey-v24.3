import { z } from "zod";

export const posturePayloadSchema = z
  .object({
    avatar_posture: z.enum(["small", "tall", "robust"])
  })
  .strict();

export const experienceModePayloadSchema = z
  .object({
    experience_mode: z.enum(["EXPRESS", "ADVENTURE"])
  })
  .strict();

export const avatarSelectedPayloadSchema = z
  .object({
    avatarId: z.string().min(1)
  })
  .strict();

export const anchorsSelectedPayloadSchema = z
  .object({
    comfortObjectType: z.string().min(1),
    petType: z.string().min(1)
  })
  .strict();

export const powerSelectedPayloadSchema = z
  .object({
    auraColor: z.string().min(1),
    magicalTool: z.string().min(1)
  })
  .strict();

export const universeSelectedPayloadSchema = z
  .object({
    universeCategory: z.string().min(1)
  })
  .strict();

export const passionsSelectedPayloadSchema = z
  .object({
    passions: z.array(z.string().min(1)).min(1).max(2)
  })
  .strict();

export const auraPayloadSchema = z
  .object({
    aura_color: z.enum(["red", "blue", "yellow"])
  })
  .strict();

export const stylePayloadSchema = z
  .object({
    style_graphique_id: z.enum(["watercolor", "toon", "space"])
  })
  .strict();

export const companionPayloadSchema = z
  .object({
    compagnon_id: z.enum(["cat", "dog", "owl", "fox"])
  })
  .strict();

export const objectPayloadSchema = z
  .object({
    objet_symbolique_id: z.enum(["teddy", "feather", "stone"])
  })
  .strict();

export const worldPayloadSchema = z
  .object({
    univers_id: z.enum(["forest", "space", "ocean"])
  })
  .strict();

export const parentOptionsSchema = z
  .object({
    CHILD_NAME: z.string().min(1, "Prenom requis"),
    CHILD_AGE: z.number().int().min(3).max(12),
    CHILD_GENDER: z.string().optional(),
    AVATAR_DESCRIPTION: z.string().optional(),
    COMFORT_OBJECT_NAME: z.string().optional(),
    COMFORT_OBJECT_TYPE: z.string().optional(),
    PET_NAME: z.string().optional(),
    PET_TYPE: z.string().optional(),
    PARENT_NAME: z.string().optional(),
    PARENT_PHRASE_REFUGE: z.string().optional(),
    INCLUSIVE_COMPANION_NAME: z.string().optional(),
    INCLUSION_THEME: z.string().optional(),
    MAGICAL_TOOL: z.string().optional(),
    INCLUSION_POWER: z.string().optional(),
    UNIVERSE_CATEGORY: z.string().optional(),
    PASSION_1: z.string().optional(),
    PASSION_2: z.string().optional(),
    FEAR_TO_SOLVE: z.string().optional(),
    VISUAL_STYLE: z.string().optional(),
    COLOR_PALETTE: z.string().optional(),
    LANGUAGE_PRIMARY: z.string().optional(),
    LANGUAGE_SECONDARY: z.string().optional(),
    VOLUME_NUMBER: z.number().int().min(1).max(6).optional(),
    TOTAL_PAGES: z.number().int().optional(),
    CLIMAX_PAGES_COUNT: z.number().int().optional(),
    PEGI_LEVEL: z.union([z.literal(3), z.literal(7)]).optional(),
    CONTENT_FILTER_STRICT: z.boolean().optional(),
    HALLUCINATION_GUARD: z.boolean().optional()
  })
  .strict();

export const workbookParentSchema = z
  .object({
    CHILD_NAME: z.string().min(1, "Prenom requis"),
    CHILD_AGE: z.number().int().min(3).max(12),
    CHILD_GENDER: z.string().optional(),
    AVATAR_DESCRIPTION: z.string().optional(),
    COMFORT_OBJECT_NAME: z.string().optional(),
    COMFORT_OBJECT_TYPE: z.string().optional(),
    PET_NAME: z.string().optional(),
    PET_TYPE: z.string().optional(),
    INCLUSIVE_COMPANION_NAME: z.string().optional(),
    INCLUSION_THEME: z.string().optional(),
    INCLUSION_POWER: z.string().optional(),
    MAGICAL_TOOL: z.string().optional(),
    PASSION_1: z.string().optional(),
    PASSION_2: z.string().optional(),
    UNIVERSE_CATEGORY: z.string().optional(),
    LANGUAGE_PRIMARY: z.string().optional(),
    LANGUAGE_SECONDARY: z.string().optional(),
    VOLUME_NUMBER: z.number().int().min(1).max(6).optional(),
    TOTAL_PAGES: z.number().int().optional()
  })
  .strict();
