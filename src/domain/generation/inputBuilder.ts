import { z } from "zod";
import { GenerationInputV1, generationInputSchema } from "./generationInput.js";
import {
  STYLE_ID_CONTE_2D,
  STYLE_ID_COMICS_POP,
  visualStyleIdSchema,
  type VisualStyleId
} from "../styles/visualStyles.js";
import {
  closedBookFormSchemaV1,
  closedWorkbookFormSchemaV1,
  SCHEMA_VERSION,
  type ClosedBookFormV1,
  type ClosedWorkbookFormV1
} from "../contracts/closedForm.v1.js";
import { getRefugePresetText } from "../catalogs/anchors.js";
import { deriveAgingModeFromAge, deriveClimaxPagesCount } from "../contracts/derive.js";
import { normalizeUniverseId } from "../rules/universe.js";
import {
  AURA_COLOR_IDS,
  FINAL_BADGE_IDS,
  FEAR_TO_SOLVE_IDS,
  MAGIC_SYMBOL_IDS,
  NARRATIVE_ARCHETYPE_IDS,
  PASSION_IDS
} from "../catalogs/story.js";
import {
  INCLUSION_POWER_IDS,
  INCLUSION_THEME_IDS,
  INCLUSION_THEME_ID_CALM,
  INCLUSION_THEME_ID_ENERGY,
  INCLUSION_THEME_ID_LEXIA,
  INCLUSION_THEME_ID_LISTEN,
  INCLUSION_THEME_ID_MOVE,
  INCLUSION_THEME_ID_NONE,
  INCLUSION_THEME_ID_OTHER,
  INCLUSION_THEME_ID_SPEECH,
  INCLUSION_THEME_ID_STRUCTURE,
  INCLUSION_THEME_ID_VISION,
  MAGICAL_TOOL_IDS
} from "../catalogs/inclusion.js";
import { COMFORT_OBJECT_TYPE_IDS, PET_TYPE_IDS } from "../catalogs/anchors.js";
import { COLOR_PALETTE_IDS } from "../catalogs/style.js";
import { LANGUAGE_IDS } from "../catalogs/language.js";
import { EMOTIONAL_PROFILE_IDS } from "../catalogs/emotionalProfiles.js";

const boolFromAny = z.preprocess((val) => {
  if (val === "true" || val === true) return true;
  if (val === "false" || val === false) return false;
  return val;
}, z.boolean());

const intFromAny = z.preprocess((val) => {
  if (val === undefined || val === null || val === "") return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : val;
}, z.number().int());

const legacyStyleSchema = z.enum(["watercolor", "toon", "space"]);

const parentFormSchema = z
  .object({
    CHILD_NAME: z.string().optional(),
    CHILD_AGE: intFromAny.optional(),
    CHILD_GENDER: z.string().optional(),
    AVATAR_DESCRIPTION: z.string().optional(),
    AGING_MODE: z.enum(["COCON", "ACTION", "HEROIQUE"]).optional(),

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
    EMOTIONAL_PROFILE_ID: z.string().optional(),

    UNIVERSE_CATEGORY: z.string().optional(),
    NARRATIVE_ARCHETYPE: z.string().optional(),

    PASSION_1: z.string().optional(),
    PASSION_2: z.string().optional(),
    FEAR_TO_SOLVE: z.string().optional(),

    AURA_COLOR: z.string().optional(),
    MAGIC_SYMBOL: z.string().optional(),
    FINAL_BADGE: z.string().optional(),

    VISUAL_STYLE: z.union([visualStyleIdSchema, legacyStyleSchema]).optional(),
    COLOR_PALETTE: z.string().optional(),
    CONSISTENCY_REF: z.string().optional(),

    LANGUAGE_PRIMARY: z.string().optional(),
    LANGUAGE_SECONDARY: z.string().optional(),

    VOLUME_NUMBER: intFromAny.optional(),
    TOTAL_PAGES: intFromAny.optional(),
    CLIMAX_PAGES_COUNT: intFromAny.optional(),
    PEGI_LEVEL: intFromAny.optional(),
    CONTENT_FILTER_STRICT: boolFromAny.optional(),
    HALLUCINATION_GUARD: boolFromAny.optional()
  })
  .strict();

const closedParentEnvelopeSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    productType: z.enum(["BOOK", "WORKBOOK", "PACK"]),
    form: z.union([closedBookFormSchemaV1, closedWorkbookFormSchemaV1])
  })
  .strict();

const eventSchema = z
  .object({
    id: z.string().optional(),
    sessionId: z.string().optional(),
    sceneId: z.string().optional(),
    eventType: z.string(),
    payload: z.unknown(),
    schemaVersion: z.number().int().optional(),
    createdAt: z.any().optional()
  })
  .strict();

type EventLike = z.infer<typeof eventSchema>;

function normalizeString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function normalizeEnumValue<T extends readonly string[]>(
  value: unknown,
  ids: T,
  legacyMap?: Record<string, T[number]>
): T[number] | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (legacyMap?.[trimmed]) return legacyMap[trimmed];
  if (ids.includes(trimmed as T[number])) return trimmed as T[number];
  const lowered = trimmed.toLowerCase();
  const matched = ids.find((id) => id.toLowerCase() === lowered);
  return (matched ?? null) as T[number] | null;
}

function normalizeEmotionalProfile(value: unknown) {
  return normalizeEnumValue(value, EMOTIONAL_PROFILE_IDS);
}

const LEGACY_THEME_TO_PROFILE: Record<string, (typeof EMOTIONAL_PROFILE_IDS)[number]> = {
  [INCLUSION_THEME_ID_ENERGY]: "explorer_energetic",
  [INCLUSION_THEME_ID_LEXIA]: "dreamer_sensitive",
  [INCLUSION_THEME_ID_STRUCTURE]: "strategist_calm",
  [INCLUSION_THEME_ID_CALM]: "protective_heart",
  [INCLUSION_THEME_ID_LISTEN]: "protective_heart",
  [INCLUSION_THEME_ID_VISION]: "curious_intrepid",
  [INCLUSION_THEME_ID_MOVE]: "protective_heart",
  [INCLUSION_THEME_ID_SPEECH]: "dreamer_sensitive",
  [INCLUSION_THEME_ID_OTHER]: "curious_intrepid"
};

function normalizeVisualStyle(value: unknown): VisualStyleId | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const legacyMap: Record<string, VisualStyleId> = {
    watercolor: "watercolor_soft",
    toon: STYLE_ID_CONTE_2D,
    space: STYLE_ID_COMICS_POP
  };
  if (legacyMap[trimmed]) return legacyMap[trimmed];
  const parsed = visualStyleIdSchema.safeParse(trimmed);
  return parsed.success ? parsed.data : null;
}

function avatarToDescription(avatar: Record<string, unknown>): string | null {
  const bits: string[] = [];
  const hairStyle = normalizeString(avatar.hairStyle);
  const hairColor = normalizeString(avatar.hairColor);
  const eyeColor = normalizeString(avatar.eyeColor);
  const skinTone = normalizeString(avatar.skinTone);
  const glasses = normalizeString(avatar.glasses);
  const hearingAid = normalizeString(avatar.hearingAid);
  const mobility = normalizeString(avatar.mobility);
  const signatureMark = normalizeString(avatar.signatureMark);
  if (hairColor && hairStyle) bits.push(`hair ${hairColor} ${hairStyle}`);
  if (eyeColor) bits.push(`eyes ${eyeColor}`);
  if (skinTone) bits.push(`skin ${skinTone}`);
  if (glasses && glasses !== "none") bits.push(`glasses ${glasses}`);
  if (hearingAid && hearingAid !== "none") bits.push(`hearing aid ${hearingAid}`);
  if (mobility && mobility !== "none") bits.push(`mobility ${mobility}`);
  if (signatureMark && signatureMark !== "none") bits.push(`mark ${signatureMark}`);
  return bits.length ? bits.join(", ") : null;
}

function mapClosedFormToLegacy(input: Record<string, unknown>): Record<string, unknown> {
  const maybeEnvelope =
    input && typeof input === "object" && (input as any).schemaVersion === SCHEMA_VERSION && (input as any).form
      ? (input as any)
      : null;
  const normalizedEnvelope = maybeEnvelope
    ? {
        ...maybeEnvelope,
        form: (() => {
          const form = { ...(maybeEnvelope.form as Record<string, unknown>) };
          if (!("universe" in form) && "universeCategory" in form) {
            const mapped = normalizeUniverseId((form as any).universeCategory);
            if (mapped) form.universe = mapped;
            delete (form as any).universeCategory;
          }
          if ("universe" in form) {
            const mapped = normalizeUniverseId((form as any).universe);
            if (mapped) form.universe = mapped;
          }
          return form;
        })()
      }
    : input;

  const parsed = closedParentEnvelopeSchema.safeParse(normalizedEnvelope);
  const envelope = parsed.success
    ? (parsed.data as { form: ClosedBookFormV1 | ClosedWorkbookFormV1 })
    : null;
  if (!envelope) {
    if (maybeEnvelope?.form && typeof maybeEnvelope.form === "object") {
      const looseForm = maybeEnvelope.form as Record<string, any>;
      const age = looseForm.childAge ?? null;
      const agingMode = looseForm.agingMode ?? deriveAgingModeFromAge(age);
      const climaxPagesCount = looseForm.climaxPagesCount ?? deriveClimaxPagesCount(agingMode);
      const companionName =
        looseForm.inclusion?.companionNamePreset === "custom"
          ? looseForm.inclusion?.companionCustomName
          : looseForm.inclusion?.companionNamePreset;
      const refugePresetId = looseForm.refugePhrase?.presetId;
      const refugeText =
        refugePresetId === "custom"
          ? looseForm.refugePhrase?.customText
          : refugePresetId
            ? getRefugePresetText(refugePresetId)
            : undefined;
      const gender =
        looseForm.childGender === "boy"
          ? "M"
          : looseForm.childGender === "girl"
            ? "F"
            : looseForm.childGender === "neutral"
              ? "Neutre"
              : "Unknown";
      const universeRaw =
        normalizeUniverseId(looseForm.universe ?? looseForm.universeCategory ?? looseForm.themePage) ??
        looseForm.universe ??
        looseForm.universeCategory ??
        looseForm.themePage;
      const passions = Array.isArray(looseForm.passions) ? looseForm.passions : [];
      return {
        CHILD_NAME: looseForm.childName,
        CHILD_AGE: looseForm.childAge,
        CHILD_GENDER: gender,
        AVATAR_DESCRIPTION: looseForm.avatar
          ? avatarToDescription(looseForm.avatar as Record<string, unknown>) ?? undefined
          : undefined,
        AGING_MODE: agingMode,
        COMFORT_OBJECT_NAME: looseForm.comfortObject?.name,
        COMFORT_OBJECT_TYPE: looseForm.comfortObject?.type,
        PET_NAME: looseForm.pet?.name,
        PET_TYPE: looseForm.pet?.type,
        PARENT_NAME: looseForm.parentName,
        PARENT_PHRASE_REFUGE: refugeText,
        INCLUSIVE_COMPANION_NAME: companionName,
        INCLUSION_THEME: looseForm.inclusion?.theme,
        INCLUSION_POWER: looseForm.inclusion?.inclusionPower,
        MAGICAL_TOOL: looseForm.inclusion?.magicalTool,
        EMOTIONAL_PROFILE_ID: looseForm.inclusion?.emotionalProfileId,
        UNIVERSE_CATEGORY: universeRaw,
        NARRATIVE_ARCHETYPE: looseForm.narrativeArchetype,
        PASSION_1: passions[0] ?? undefined,
        PASSION_2: passions[1] ?? undefined,
        FEAR_TO_SOLVE: looseForm.fearToSolve,
        AURA_COLOR: looseForm.auraColor,
        MAGIC_SYMBOL: looseForm.magicSymbol,
        FINAL_BADGE: looseForm.finalBadge,
        VISUAL_STYLE: looseForm.visualStyleId,
        COLOR_PALETTE: looseForm.colorPalette,
        LANGUAGE_PRIMARY: looseForm.languages?.primary,
        LANGUAGE_SECONDARY: looseForm.languages?.secondary ?? undefined,
        VOLUME_NUMBER: looseForm.volumeNumber,
        TOTAL_PAGES: looseForm.totalPages,
        CLIMAX_PAGES_COUNT: climaxPagesCount,
        PEGI_LEVEL: looseForm.safety?.pegiLevel,
        CONTENT_FILTER_STRICT: looseForm.safety?.contentFilterStrict,
        HALLUCINATION_GUARD: looseForm.safety?.hallucinationGuard
      };
    }
    return input;
  }
  const form = envelope.form;

  const age = form.childAge;
  const agingMode = form.agingMode ?? deriveAgingModeFromAge(age);
  const climaxPagesCount = form.climaxPagesCount ?? deriveClimaxPagesCount(agingMode);

  const companionName =
    form.inclusion.companionNamePreset === "custom"
      ? form.inclusion.companionCustomName
      : form.inclusion.companionNamePreset;

  const refugeText =
    form.refugePhrase.presetId === "custom"
      ? form.refugePhrase.customText
      : getRefugePresetText(form.refugePhrase.presetId);

  const gender =
    form.childGender === "boy" ? "M" : form.childGender === "girl" ? "F" : form.childGender === "neutral" ? "Neutre" : "Unknown";

  return {
    CHILD_NAME: form.childName,
    CHILD_AGE: form.childAge,
    CHILD_GENDER: gender,
    AVATAR_DESCRIPTION: form.avatar
      ? avatarToDescription(form.avatar as Record<string, unknown>) ?? undefined
      : undefined,
    AGING_MODE: agingMode,
    COMFORT_OBJECT_NAME: form.comfortObject.name,
    COMFORT_OBJECT_TYPE: form.comfortObject.type,
    PET_NAME: form.pet.name,
    PET_TYPE: form.pet.type,
    PARENT_NAME: form.parentName,
    PARENT_PHRASE_REFUGE: refugeText,
    INCLUSIVE_COMPANION_NAME: companionName,
    INCLUSION_THEME: form.inclusion.theme,
    INCLUSION_POWER: form.inclusion.inclusionPower,
    MAGICAL_TOOL: form.inclusion.magicalTool,
    EMOTIONAL_PROFILE_ID: (form.inclusion as any).emotionalProfileId,
    UNIVERSE_CATEGORY: form.universe,
    NARRATIVE_ARCHETYPE: form.narrativeArchetype,
    PASSION_1: form.passions[0] ?? undefined,
    PASSION_2: form.passions[1] ?? undefined,
    FEAR_TO_SOLVE: form.fearToSolve,
    AURA_COLOR: form.auraColor,
    MAGIC_SYMBOL: form.magicSymbol,
    FINAL_BADGE: form.finalBadge,
    VISUAL_STYLE: form.visualStyleId,
    COLOR_PALETTE: form.colorPalette,
    LANGUAGE_PRIMARY: form.languages.primary,
    LANGUAGE_SECONDARY: form.languages.secondary ?? undefined,
    VOLUME_NUMBER: (form as any).volumeNumber ?? undefined,
    TOTAL_PAGES: form.totalPages,
    CLIMAX_PAGES_COUNT: climaxPagesCount,
    PEGI_LEVEL: form.safety.pegiLevel,
    CONTENT_FILTER_STRICT: form.safety.contentFilterStrict,
    HALLUCINATION_GUARD: form.safety.hallucinationGuard
  };
}

function findLastPayload(events: EventLike[], eventType: string): Record<string, unknown> | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const ev = events[i];
    if (ev.eventType === eventType && ev.payload && typeof ev.payload === "object") {
      return ev.payload as Record<string, unknown>;
    }
  }
  return null;
}

function deriveAgingMode(age: number | null | undefined): "COCON" | "ACTION" | "HEROIQUE" {
  if (age === null || age === undefined || Number.isNaN(age)) return "ACTION";
  if (age <= 5) return "COCON";
  if (age <= 9) return "ACTION";
  return "HEROIQUE";
}

function deriveBookDefaults(mode: "COCON" | "ACTION" | "HEROIQUE") {
  if (mode === "COCON") {
    return { totalPages: 12, climaxPagesCount: 1, pegiLevel: 3 as const };
  }
  if (mode === "HEROIQUE") {
    return { totalPages: 12, climaxPagesCount: 3, pegiLevel: 7 as const };
  }
  return { totalPages: 12, climaxPagesCount: 2, pegiLevel: 7 as const };
}

export function buildGenerationInputV1(params: {
  parentForm?: Record<string, unknown> | null;
  onboardingEvents?: Array<Record<string, unknown>> | null;
}): GenerationInputV1 {
  const parentRaw = mapClosedFormToLegacy(params.parentForm ?? {});
  const parent = parentFormSchema.parse(parentRaw ?? {});
  const events = z.array(eventSchema).parse(params.onboardingEvents ?? []);

  const auraPayload = findLastPayload(events, "choose_aura");
  const stylePayload = findLastPayload(events, "choose_style");
  const worldPayload = findLastPayload(events, "choose_world");
  const blasonPayload = findLastPayload(events, "choose_blason");
  const objectPayload = findLastPayload(events, "choose_object");
  const petPayload = findLastPayload(events, "choose_companion");
  const anchorsPayload = findLastPayload(events, "anchors_selected");
  const powerPayload = findLastPayload(events, "power_selected");
  const universePayload = findLastPayload(events, "universe_selected");

  const auraColorRaw =
    normalizeString(parent.AURA_COLOR) ??
    normalizeString(auraPayload?.aura_color) ??
    normalizeString(powerPayload?.auraColor);
  const auraColor =
    normalizeEnumValue(auraColorRaw, AURA_COLOR_IDS) ?? auraColorRaw;

  const visualStyle =
    normalizeVisualStyle(parent.VISUAL_STYLE) ??
    normalizeVisualStyle(stylePayload?.style_graphique_id);

  const universeRaw =
    normalizeString(parent.UNIVERSE_CATEGORY) ??
    normalizeString(worldPayload?.univers_id) ??
    normalizeString(universePayload?.universeCategory);
  const universeCategory = normalizeUniverseId(universeRaw) ?? universeRaw;

  const magicSymbolRaw =
    normalizeString(parent.MAGIC_SYMBOL) ?? normalizeString(blasonPayload?.blason_symbol);
  const magicSymbol =
    normalizeEnumValue(magicSymbolRaw, MAGIC_SYMBOL_IDS) ?? magicSymbolRaw;

  const finalBadgeRaw =
    normalizeString(parent.FINAL_BADGE) ?? normalizeString(blasonPayload?.blason_symbol);
  const finalBadge =
    normalizeEnumValue(finalBadgeRaw, FINAL_BADGE_IDS) ?? finalBadgeRaw;

  const comfortObjectTypeRaw =
    normalizeString(parent.COMFORT_OBJECT_TYPE) ??
    normalizeString(objectPayload?.objet_symbolique_id) ??
    normalizeString(anchorsPayload?.comfortObjectType);
  const comfortObjectType =
    normalizeEnumValue(comfortObjectTypeRaw, COMFORT_OBJECT_TYPE_IDS) ?? comfortObjectTypeRaw;

  const petTypeRaw =
    normalizeString(parent.PET_TYPE) ??
    normalizeString(petPayload?.compagnon_id) ??
    normalizeString(anchorsPayload?.petType);
  const petType =
    normalizeEnumValue(petTypeRaw, PET_TYPE_IDS) ?? petTypeRaw;

  const magicalToolRaw =
    normalizeString(parent.MAGICAL_TOOL) ?? normalizeString(powerPayload?.magicalTool);
  const magicalTool =
    normalizeEnumValue(magicalToolRaw, MAGICAL_TOOL_IDS) ?? magicalToolRaw;

  const inclusionThemeRaw = normalizeString(parent.INCLUSION_THEME);
  const inclusionTheme =
    normalizeEnumValue(inclusionThemeRaw, INCLUSION_THEME_IDS) ?? inclusionThemeRaw;
  const emotionalProfileRaw = normalizeString(parent.EMOTIONAL_PROFILE_ID);
  const emotionalProfileId =
    normalizeEmotionalProfile(emotionalProfileRaw) ??
    (inclusionTheme ? LEGACY_THEME_TO_PROFILE[inclusionTheme] ?? null : null);
  const inclusionThemeSanitized =
    inclusionTheme === INCLUSION_THEME_ID_NONE ? inclusionTheme : INCLUSION_THEME_ID_NONE;

  const inclusionPowerRaw = normalizeString(parent.INCLUSION_POWER);
  const inclusionPower =
    normalizeEnumValue(inclusionPowerRaw, INCLUSION_POWER_IDS) ?? inclusionPowerRaw;

  const narrativeArchetypeRaw = normalizeString(parent.NARRATIVE_ARCHETYPE);
  const narrativeArchetype =
    normalizeEnumValue(narrativeArchetypeRaw, NARRATIVE_ARCHETYPE_IDS) ?? narrativeArchetypeRaw;

  const passion1Raw = normalizeString(parent.PASSION_1);
  const passion1 = normalizeEnumValue(passion1Raw, PASSION_IDS) ?? passion1Raw;
  const passion2Raw = normalizeString(parent.PASSION_2);
  const passion2 = normalizeEnumValue(passion2Raw, PASSION_IDS) ?? passion2Raw;

  const fearRaw = normalizeString(parent.FEAR_TO_SOLVE);
  const fearToSolve = normalizeEnumValue(fearRaw, FEAR_TO_SOLVE_IDS) ?? fearRaw;

  const colorPaletteRaw = normalizeString(parent.COLOR_PALETTE);
  const colorPalette =
    normalizeEnumValue(colorPaletteRaw, COLOR_PALETTE_IDS) ?? colorPaletteRaw;

  const languagePrimaryRaw = normalizeString(parent.LANGUAGE_PRIMARY);
  const languagePrimary =
    normalizeEnumValue(languagePrimaryRaw, LANGUAGE_IDS) ?? languagePrimaryRaw ?? "fr";

  const childAge = parent.CHILD_AGE ?? null;
  const agingMode = parent.AGING_MODE ?? deriveAgingMode(childAge);
  const bookDefaults = deriveBookDefaults(agingMode);
  const volumeNumber = parent.VOLUME_NUMBER ?? 1;

  const totalPages = 12;
  const climaxPagesCount = parent.CLIMAX_PAGES_COUNT ?? bookDefaults.climaxPagesCount;
  const pegiLevel: 3 | 7 =
    parent.PEGI_LEVEL === 3 || parent.PEGI_LEVEL === 7
      ? parent.PEGI_LEVEL
      : bookDefaults.pegiLevel;

  const input: GenerationInputV1 = {
    schemaVersion: 1,
    volumeNumber: Math.min(6, Math.max(1, volumeNumber)),
    child: {
      name: normalizeString(parent.CHILD_NAME) ?? "",
      age: childAge ?? 0,
      gender: normalizeString(parent.CHILD_GENDER),
      avatarDescription: normalizeString(parent.AVATAR_DESCRIPTION)
    },
    aging: { mode: agingMode },
    anchors: {
      comfortObject: {
        name: normalizeString(parent.COMFORT_OBJECT_NAME),
        type: comfortObjectType as GenerationInputV1["anchors"]["comfortObject"]["type"]
      },
      pet: {
        name: normalizeString(parent.PET_NAME),
        type: petType as GenerationInputV1["anchors"]["pet"]["type"]
      },
      parent: {
        name: normalizeString(parent.PARENT_NAME) ?? "",
        phraseRefuge: normalizeString(parent.PARENT_PHRASE_REFUGE)
      }
    },
    inclusion: {
      companionName: normalizeString(parent.INCLUSIVE_COMPANION_NAME),
      theme: inclusionThemeSanitized as GenerationInputV1["inclusion"]["theme"],
      magicalTool: magicalTool as GenerationInputV1["inclusion"]["magicalTool"],
      power: inclusionPower as GenerationInputV1["inclusion"]["power"],
      emotionalProfileId: emotionalProfileId as GenerationInputV1["inclusion"]["emotionalProfileId"]
    },
    narrative: {
      universeCategory: universeCategory as GenerationInputV1["narrative"]["universeCategory"],
      archetype: narrativeArchetype as GenerationInputV1["narrative"]["archetype"]
    },
    passions: {
      p1: passion1 as GenerationInputV1["passions"]["p1"],
      p2: passion2 as GenerationInputV1["passions"]["p2"]
    },
    fear: {
      toSolve: fearToSolve as GenerationInputV1["fear"]["toSolve"]
    },
    symbolism: {
      auraColor: auraColor as GenerationInputV1["symbolism"]["auraColor"],
      magicSymbol: magicSymbol as GenerationInputV1["symbolism"]["magicSymbol"],
      finalBadge: finalBadge as GenerationInputV1["symbolism"]["finalBadge"]
    },
    visual: {
      style: visualStyle as GenerationInputV1["visual"]["style"],
      colorPalette: colorPalette as GenerationInputV1["visual"]["colorPalette"],
      consistencyRef: normalizeString(parent.CONSISTENCY_REF)
    },
    languages: {
      primary: languagePrimary as GenerationInputV1["languages"]["primary"],
      secondary: normalizeString(parent.LANGUAGE_SECONDARY)
    },
    book: {
      totalPages,
      climaxPagesCount
    },
    story: {
      totalPages: 12
    },
    workbook: {
      totalPages: 50
    },
    safety: {
      pegiLevel,
      contentFilterStrict: parent.CONTENT_FILTER_STRICT ?? true,
      hallucinationGuard: parent.HALLUCINATION_GUARD ?? true
    }
  };

  return generationInputSchema.parse(input);
}
