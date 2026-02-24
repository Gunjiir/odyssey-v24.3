import { z } from "zod";
import { visualStyleIdSchema } from "../styles/visualStyles.js";
import { universeSchema } from "../catalogs/universe.js";
import {
  closedBookFormSchemaV1,
  closedWorkbookFormSchemaV1,
  SCHEMA_VERSION
} from "../contracts/closedForm.v1.js";

export const EventTypeEnum = z.enum([
  "experience_mode_selected",
  "avatar_selected",
  "anchors_selected",
  "power_selected",
  "universe_selected",
  "passions_selected",
  "parent_form_submitted",
  "choose_posture",
  "choose_aura",
  "choose_style",
  "choose_companion",
  "choose_object",
  "trial_result",
  "choose_world",
  "choose_blason",
  "completion"
]);

export const choosePostureSchema = z
  .object({
    avatar_posture: z.enum(["small", "tall", "robust"])
  })
  .strict();

export const experienceModeSchema = z
  .object({
    experience_mode: z.enum(["EXPRESS", "ADVENTURE"])
  })
  .strict();

export const avatarSelectedSchema = z
  .object({
    avatarId: z.string().min(1)
  })
  .strict();

export const anchorsSelectedSchema = z
  .object({
    comfortObjectType: z.string().min(1),
    petType: z.string().min(1)
  })
  .strict();

export const powerSelectedSchema = z
  .object({
    auraColor: z.string().min(1),
    magicalTool: z.string().min(1)
  })
  .strict();

export const universeSelectedSchema = z
  .object({
    universeCategory: universeSchema
  })
  .strict();

export const passionsSelectedSchema = z
  .object({
    passions: z.array(z.string().min(1)).min(1).max(2)
  })
  .strict();

const legacyStyleSchema = z.enum(["watercolor", "toon", "space"]);

const legacyParentFormSchema = z
  .object({
    CHILD_NAME: z.string().min(1),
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
    INCLUSION_POWER: z.string().optional(),
    MAGICAL_TOOL: z.string().optional(),
    UNIVERSE_CATEGORY: universeSchema.optional(),
    PASSION_1: z.string().optional(),
    PASSION_2: z.string().optional(),
    FEAR_TO_SOLVE: z.string().optional(),
    VISUAL_STYLE: z.union([visualStyleIdSchema, legacyStyleSchema]).optional(),
    COLOR_PALETTE: z.string().optional(),
    LANGUAGE_PRIMARY: z.string().optional(),
    LANGUAGE_SECONDARY: z.string().optional(),
    TOTAL_PAGES: z.number().int().optional(),
    CLIMAX_PAGES_COUNT: z.number().int().optional(),
    PEGI_LEVEL: z.number().int().optional(),
    CONTENT_FILTER_STRICT: z.boolean().optional(),
    HALLUCINATION_GUARD: z.boolean().optional()
  })
  .strict();

const closedParentFormSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    productType: z.enum(["BOOK", "WORKBOOK", "PACK"]),
    form: z.union([closedBookFormSchemaV1, closedWorkbookFormSchemaV1])
  })
  .strict();

export const parentFormSubmittedSchema = z.union([legacyParentFormSchema, closedParentFormSchema]);

export const chooseAuraSchema = z
  .object({
    aura_color: z.enum(["red", "blue", "yellow"])
  })
  .strict();

export const chooseStyleSchema = z
  .object({
    style_graphique_id: visualStyleIdSchema
  })
  .strict();

export const chooseCompanionSchema = z
  .object({
    compagnon_id: z.enum(["cat", "dog", "owl", "fox"])
  })
  .strict();

export const chooseObjectSchema = z
  .object({
    objet_symbolique_id: z.enum(["teddy", "feather", "stone"])
  })
  .strict();

export const trialResultSchema = z
  .object({
    logic_score: z.number().min(0).max(1),
    focus_score: z.number().min(0).max(1),
    bravery_style: z.enum(["comfort", "light_spell", "investigate"]),
    empathy_score: z.number().min(0).max(1),
    duration_ms: z.number().int().min(0)
  })
  .strict();

export const chooseWorldSchema = z
  .object({
    univers_id: z.enum(["forest", "space", "ocean"])
  })
  .strict();

export const chooseBlasonSchema = z
  .object({
    blason_symbol: z.enum(["spiral", "star", "leaf", "wave"])
  })
  .strict();

export const completionSchema = z
  .object({
    done: z.literal(true)
  })
  .strict();

export const payloadSchemas = {
  experience_mode_selected: experienceModeSchema,
  avatar_selected: avatarSelectedSchema,
  anchors_selected: anchorsSelectedSchema,
  power_selected: powerSelectedSchema,
  universe_selected: universeSelectedSchema,
  passions_selected: passionsSelectedSchema,
  parent_form_submitted: parentFormSubmittedSchema,
  choose_posture: choosePostureSchema,
  choose_aura: chooseAuraSchema,
  choose_style: chooseStyleSchema,
  choose_companion: chooseCompanionSchema,
  choose_object: chooseObjectSchema,
  trial_result: trialResultSchema,
  choose_world: chooseWorldSchema,
  choose_blason: chooseBlasonSchema,
  completion: completionSchema
} as const;

export const eventEnvelopeSchema = z
  .object({
    event_type: EventTypeEnum,
    scene_id: z.string().min(1),
    payload: z.record(z.unknown()),
    schema_version: z.number().int().positive().optional(),
    timestamp: z.string().datetime().optional()
  })
  .strict();

export const eventInputSchema = eventEnvelopeSchema;

export type EventType = z.infer<typeof EventTypeEnum>;
export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;


