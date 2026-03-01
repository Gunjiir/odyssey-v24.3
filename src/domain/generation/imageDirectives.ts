import { z } from "zod";
import type { GenerationInputV1 } from "./generationInput.js";
import type { GenerationContext } from "../types/generationContext.js";
import {
  NARRATIVE_ARCHETYPE_IDS,
  UNIVERSE_CATEGORY_IDS
} from "../catalogs/story.js";
import {
  getArchetypeBehaviorProfile,
  getUniverseCohesionProfile
} from "../story/universeArchetypeBinding.js";

const directiveTextSchema = z.string().trim().min(1).max(240);
const directiveTokenSchema = z.string().trim().min(1).max(80);
const partialDirectiveTextSchema = z
  .union([z.string().trim().min(1), z.null(), z.undefined()])
  .transform((value) => normalizeText(value) || undefined);

export const imageDirectiveContinuitySchema = z
  .object({
    hero_markers: z.string().trim().min(1).max(180).optional(),
    recurring_object: z.string().trim().min(1).max(120).optional()
  })
  .strict();

export const imageDirectiveSchema = z
  .object({
    spread: z.number().int().min(1).max(12),
    subject: directiveTextSchema,
    setting: directiveTextSchema,
    visible_action: directiveTextSchema,
    visible_emotion: directiveTextSchema,
    required_props: z.array(directiveTokenSchema).max(6),
    continuity: imageDirectiveContinuitySchema,
    composition: directiveTextSchema,
    lighting: directiveTextSchema,
    palette_words: z.array(z.string().trim().min(1).max(40)).min(3).max(10),
    avoid: z.array(directiveTokenSchema).min(5).max(30)
  })
  .strict();

const partialImageDirectiveContinuitySchema = z
  .object({
    hero_markers: partialDirectiveTextSchema,
    outfit_or_markers: partialDirectiveTextSchema,
    recurring_object: partialDirectiveTextSchema
  })
  .strict()
  .transform((value) => ({
    hero_markers: normalizeText(value.hero_markers) || normalizeText(value.outfit_or_markers) || undefined,
    recurring_object: normalizeText(value.recurring_object) || undefined
  }));

export const partialImageDirectiveSchema = z
  .object({
    spread: z.number().int().min(1).max(12),
    subject: partialDirectiveTextSchema,
    setting: partialDirectiveTextSchema,
    visible_action: partialDirectiveTextSchema,
    visible_emotion: partialDirectiveTextSchema,
    required_props: z.array(directiveTokenSchema).max(6).optional(),
    continuity: partialImageDirectiveContinuitySchema.optional(),
    composition: partialDirectiveTextSchema,
    lighting: partialDirectiveTextSchema,
    palette_words: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    avoid: z.array(directiveTokenSchema).max(30).optional()
  })
  .strict();

export type CanonicalImageDirective = z.infer<typeof imageDirectiveSchema>;
export type PartialImageDirective = z.infer<typeof partialImageDirectiveSchema>;
export type ImagePromptSource = "directive" | "legacy_reconstruction";

export type ImageDirectiveContext = {
  heroName: string;
  universeCategory: string;
  narrativeArchetype: string;
  auraColor: string;
  magicSymbol: string;
  finalBadge: string;
  comfortObjectName?: string | null;
  petName?: string | null;
  companionName?: string | null;
  magicalTool?: string | null;
  parentName?: string | null;
  parentPhraseRefuge?: string | null;
  fearToSolve?: string | null;
  passion1?: string | null;
  passion2?: string | null;
};

type StoryLike = {
  hero?: Record<string, unknown> | null;
  universe_category?: unknown;
  narrative_archetype?: unknown;
  final_badge?: unknown;
  scene_summaries?: unknown;
  page_summaries?: unknown;
  scenes?: unknown;
  pages?: unknown;
  image_directives?: unknown;
};

type UniversePreset = {
  defaultSetting: string;
  requiredCues: string[];
  recurringObjects: string[];
  paletteWords: string[];
  lightingWords: {
    calm: string;
    intense: string;
  };
  avoidTokens: string[];
};

type ArchetypePreset = {
  microActionVerbs: string[];
  postureCues: string[];
  compositionBias: {
    calm: string;
    intense: string;
  };
};

const BASE_AVOID_TOKENS = [
  "church",
  "cathedral",
  "office tower",
  "military base",
  "photoreal city skyline",
  "real-world brand signage"
];

const warnedGenericUniversePresets = new Set<string>();

function normalizeSlug(value: string): string {
  return normalizeText(value).toUpperCase().replace(/[^A-Z0-9]+/g, "_");
}

function humanizeToken(value: string): string {
  return normalizeText(value)
    .replace(/[_-]+/g, " ")
    .toLowerCase();
}

function universeFallbackSetting(universeId: string): string {
  const token = humanizeToken(universeId);
  return `${token} environment with readable landmarks and one stable path cue`;
}

function buildUniversePreset(universeId: string): UniversePreset {
  const profile = getUniverseCohesionProfile({ universeId, locale: "en" });
  const token = normalizeSlug(universeId);
  const requiredCues = uniqueList(
    [
      ...profile.directionCues,
      ...profile.obstacleCues,
      ...profile.sensoryCues.slice(0, 4)
    ],
    8
  );
  const paletteWords = uniqueList(
    [
      token.includes("FOREST") ? "moss" : null,
      token.includes("OCEAN") ? "cobalt" : null,
      token.includes("SPACE") ? "indigo" : null,
      token.includes("CASTLE") ? "slate" : null,
      token.includes("DESERT") ? "sand" : null,
      token.includes("CITY") ? "steel blue" : null,
      token.includes("JUNGLE") ? "emerald" : null,
      token.includes("PIRATES") ? "sea green" : null,
      token.includes("FAIRYTALE") ? "pearl" : null,
      token.includes("SCIENCE_LAB") ? "glass teal" : null,
      ...requiredCues.slice(0, 4),
      "blue",
      "teal",
      "silver"
    ],
    10
  );
  const avoidTokens = uniqueList(
    [
      ...BASE_AVOID_TOKENS,
      ...UNIVERSE_CATEGORY_IDS.filter((id) => id !== token).map((id) => humanizeToken(id)),
      token.includes("FOREST") ? "spaceship cockpit" : null,
      token.includes("SPACE") ? "medieval church" : null,
      token.includes("OCEAN") ? "desert dune" : null,
      token.includes("CASTLE") ? "science lab corridor" : null
    ],
    30
  );
  const recurringObjects = uniqueList(
    [profile.recurringObject, ...profile.directionCues, ...requiredCues],
    4
  );
  return {
    defaultSetting: universeFallbackSetting(token),
    requiredCues,
    recurringObjects,
    paletteWords: paletteWords.length >= 3 ? paletteWords : ["blue", "teal", "silver"],
    lightingWords: {
      calm: `${humanizeToken(token)} light with clear depth separation and soft highlights`,
      intense: `${humanizeToken(token)} light with stronger contrast and readable silhouettes`
    },
    avoidTokens: avoidTokens.length >= 5
      ? avoidTokens
      : uniqueList([...avoidTokens, "castle", "church", "spaceship", "skyscraper", "office"], 30)
  };
}

function buildArchetypePreset(archetypeId: string): ArchetypePreset {
  const profile = getArchetypeBehaviorProfile({ archetypeId, locale: "en" });
  const family = profile.family;
  const calmBias =
    family === "OBSERVER"
      ? "wide observational framing with clear pause before motion"
      : family === "GUARDIAN"
      ? "medium framing with protection posture readable"
      : family === "CREATOR"
      ? "medium framing with hands and tools readable"
      : "medium-wide travel framing with directional movement";
  const intenseBias =
    family === "OBSERVER"
      ? "close-medium framing with one precise return to action"
      : family === "GUARDIAN"
      ? "close-medium framing with stable protective silhouette"
      : family === "CREATOR"
      ? "close-medium framing showing environment transformation"
      : "close-medium framing with strong forward motion";
  return {
    microActionVerbs: uniqueList(
      [
        ...profile.microActions,
        profile.decisionAction,
        profile.climaxAction
      ],
      6
    ),
    postureCues: uniqueList(
      [
        family === "OBSERVER" ? "paused shoulders, attentive stance" : null,
        family === "GUARDIAN" ? "protective posture, grounded feet" : null,
        family === "CREATOR" ? "hands engaged, precise posture" : null,
        family === "EXPLORER" ? "forward lean, ready step" : null
      ],
      3
    ),
    compositionBias: {
      calm: calmBias,
      intense: intenseBias
    }
  };
}

const UNIVERSE_PRESET_MAP = new Map<string, UniversePreset>(
  UNIVERSE_CATEGORY_IDS.map((id) => [normalizeSlug(id), buildUniversePreset(id)])
);

const ARCHETYPE_PRESET_MAP = new Map<string, ArchetypePreset>(
  NARRATIVE_ARCHETYPE_IDS.map((id) => [normalizeText(id).toLowerCase(), buildArchetypePreset(id)])
);

const GENERIC_UNIVERSE_PRESET: UniversePreset = {
  defaultSetting: "storybook environment with readable landmarks and one stable path cue",
  requiredCues: ["path marker", "terrain cue", "light cue"],
  recurringObjects: ["path marker"],
  paletteWords: ["blue", "teal", "silver"],
  lightingWords: {
    calm: "soft cool daylight with clear highlights",
    intense: "cool dramatic light with stronger silhouette contrast"
  },
  avoidTokens: ["castle", "church", "spaceship", "skyscraper", "office tower"]
};

const GENERIC_ARCHETYPE_PRESET: ArchetypePreset = {
  microActionVerbs: ["steps forward", "reaches carefully", "adjusts position"],
  postureCues: ["steady stance", "readable hands"],
  compositionBias: {
    calm: "medium-wide framing with clear body posture",
    intense: "close-medium framing with clear physical action"
  }
};

const ENCOUNTER_ROLE_PATTERNS: RegExp[] = [
  /\b(witness dolphin|guardian crab|rival pirate|lighthouse family|ferry keeper|rope keeper)\b/iu,
  /\b(dauphin temoin|dauphin témoin|crabe gardien|pirate rival|famille du phare|passeur du rivage|gardien du pont)\b/iu,
  /\b(passeur|passeuse|gardien|gardienne|guide|capitaine|pirate|pirates|monstre|dragon|dauphin|dauphins|baleine|sirene|sirène|crabe|tortue|renard|geant|géant|voisin|voisine|ami|amie|famille|frere|frère|soeur|sœur|rival|temoin|témoin)\b/iu,
  /\b(ferry keeper|guardian|guide|captain|pirate|monster|dragon|dolphin|whale|mermaid|crab|turtle|fox|giant|neighbor|friend|family|sibling|rival|witness)\b/iu
];

function normalizeText(value: unknown): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueList(values: Array<string | null | undefined>, limit: number): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const next = normalizeText(value);
    if (!next) continue;
    const key = next.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(next);
    if (out.length >= limit) break;
  }
  return out;
}

function sentenceFragment(value: string, fallback: string, maxChars = 140): string {
  const normalized = normalizeText(value)
    .replace(/["'`]/g, "")
    .replace(/[|]+/g, ", ")
    .replace(/\s+/g, " ");
  if (!normalized) return fallback;
  if (normalized.length <= maxChars) return normalized;
  return normalized.slice(0, maxChars).trimEnd().replace(/[,.!?;:]+$/g, "");
}

function findUniversePreset(universeCategory: string | null | undefined): UniversePreset {
  const token = normalizeSlug(universeCategory ?? "");
  const preset = UNIVERSE_PRESET_MAP.get(token);
  if (preset) return preset;
  if (!warnedGenericUniversePresets.has(token || "GENERIC")) {
    warnedGenericUniversePresets.add(token || "GENERIC");
    console.warn(
      JSON.stringify({
        event: "IMAGE_DIRECTIVES_GENERIC_UNIVERSE_PRESET",
        universeCategory: token || "GENERIC"
      })
    );
  }
  return GENERIC_UNIVERSE_PRESET;
}

function findArchetypePreset(archetype: string | null | undefined): ArchetypePreset {
  const token = normalizeText(archetype).toLowerCase();
  return ARCHETYPE_PRESET_MAP.get(token) ?? GENERIC_ARCHETYPE_PRESET;
}

function beatForSpread(spread: number): string {
  if (spread === 1) return "intro";
  if (spread <= 4) return "explore";
  if (spread <= 7) return "challenge";
  if (spread <= 9) return "bond";
  if (spread <= 11) return "climax";
  return "resolution";
}

function resolveSummaryForSpread(story: StoryLike, spread: number): {
  beatTag: string;
  shortSummary: string;
  mustInclude: string[];
} {
  const sceneSummaries = Array.isArray(story.scene_summaries) ? story.scene_summaries : [];
  const pageSummaries = Array.isArray(story.page_summaries) ? story.page_summaries : [];
  const sceneSummary =
    sceneSummaries.find((entry) => Number((entry as Record<string, unknown>)?.spread) === spread) ?? null;
  if (sceneSummary && typeof sceneSummary === "object") {
    return {
      beatTag: normalizeText((sceneSummary as Record<string, unknown>).beat_tag) || beatForSpread(spread),
      shortSummary: normalizeText((sceneSummary as Record<string, unknown>).short_summary),
      mustInclude: Array.isArray((sceneSummary as Record<string, unknown>).must_include)
        ? ((sceneSummary as Record<string, unknown>).must_include as unknown[]).map((item) => normalizeText(item)).filter(Boolean)
        : []
    };
  }
  const pageSummary =
    pageSummaries.find((entry) => Number((entry as Record<string, unknown>)?.page) === spread) ?? null;
  return {
    beatTag:
      pageSummary && typeof pageSummary === "object"
        ? normalizeText((pageSummary as Record<string, unknown>).beat_tag) || beatForSpread(spread)
        : beatForSpread(spread),
    shortSummary:
      pageSummary && typeof pageSummary === "object"
        ? normalizeText((pageSummary as Record<string, unknown>).short_summary)
        : "",
    mustInclude:
      pageSummary && typeof pageSummary === "object" && Array.isArray((pageSummary as Record<string, unknown>).must_include)
        ? ((pageSummary as Record<string, unknown>).must_include as unknown[]).map((item) => normalizeText(item)).filter(Boolean)
        : []
  };
}

function resolveSceneTextForSpread(story: StoryLike, spread: number): string {
  const scenes = Array.isArray(story.scenes) ? story.scenes : [];
  const pages = Array.isArray(story.pages) ? story.pages : [];
  const scene = scenes.find((entry) => Number((entry as Record<string, unknown>)?.spread) === spread) ?? null;
  if (scene && typeof scene === "object") {
    const record = scene as Record<string, unknown>;
    if (Array.isArray(record.blocks)) {
      return (record.blocks as unknown[]).map((item) => normalizeText(item)).filter(Boolean).join(" ");
    }
  }
  const page = pages.find((entry) => Number((entry as Record<string, unknown>)?.page) === spread) ?? null;
  if (page && typeof page === "object") {
    return normalizeText((page as Record<string, unknown>).text);
  }
  return "";
}

function emotionForBeat(beatTag: string): string {
  const beat = normalizeText(beatTag).toLowerCase();
  if (beat === "intro") return "open stance, slow breath, attentive eyes";
  if (beat === "explore") return "curious gaze, balanced step, relaxed shoulders";
  if (beat === "challenge") return "tight grip, careful posture, steady breath";
  if (beat === "bond") return "soft smile, shoulders leaning closer, calmer hands";
  if (beat === "climax") return "set jaw, grounded stance, focused eyes";
  return "released shoulders, softer breath, quiet pride";
}

function compositionForBeat(beatTag: string, archetype: string): string {
  const beat = normalizeText(beatTag).toLowerCase();
  const preset = findArchetypePreset(archetype);
  if (beat === "intro") return "wide establishing view with the hero clearly foregrounded";
  if (beat === "explore") return preset.compositionBias.calm;
  if (beat === "challenge") return `${preset.compositionBias.intense}, obstacle readable in frame`;
  if (beat === "bond") return "medium two-shot emphasizing proximity and support";
  if (beat === "climax") return `${preset.compositionBias.intense}, strong silhouette clarity`;
  return "wide closing composition with open space and a clear path forward";
}

function actionForBeat(params: {
  beatTag: string;
  spread: number;
  heroName: string;
  summary: string;
  archetype: string;
  fearToSolve?: string | null;
}): string {
  const summary = sentenceFragment(params.summary, "", 150);
  if (summary) return summary;
  const fearLabel = sentenceFragment(params.fearToSolve ?? "", "the challenge", 80);
  const beat = normalizeText(params.beatTag).toLowerCase();
  const archetypePreset = findArchetypePreset(params.archetype);
  const verb = archetypePreset.microActionVerbs[params.spread % archetypePreset.microActionVerbs.length] ?? "moves forward";
  if (beat === "intro") return `${params.heroName} enters the place carefully and ${verb}`;
  if (beat === "explore") return `${params.heroName} ${verb} while studying the environment`;
  if (beat === "challenge") return `${params.heroName} ${verb} while facing ${fearLabel}`;
  if (beat === "bond") return `${params.heroName} moves in sync with a supportive companion and shares the task`;
  if (beat === "climax") return `${params.heroName} ${verb} at the hardest turning point`;
  return `${params.heroName} keeps walking with calmer confidence after the hardest turn`;
}

function subjectForProps(params: {
  heroName: string;
  companionName?: string | null;
  petName?: string | null;
  beatTag: string;
  encounterSubject?: string | null;
}): string {
  const companion = normalizeText(params.companionName);
  const pet = normalizeText(params.petName);
  const encounterSubject = normalizeText(params.encounterSubject);
  const beat = normalizeText(params.beatTag).toLowerCase();
  if (encounterSubject) return `${params.heroName} and ${encounterSubject}`;
  if (beat === "bond" && companion) return `${params.heroName} and ${companion}`;
  if ((beat === "challenge" || beat === "climax") && pet) return `${params.heroName} with ${pet} close by`;
  return companion ? `${params.heroName} with ${companion} nearby` : params.heroName;
}

function extractEncounterSubject(params: {
  sceneText?: string | null;
  shortSummary?: string | null;
  context: ImageDirectiveContext;
}): string | null {
  const combined = [params.sceneText, params.shortSummary]
    .map((value) => normalizeText(value))
    .filter(Boolean)
    .join(" ");
  if (!combined) return null;
  for (const pattern of ENCOUNTER_ROLE_PATTERNS) {
    const match = combined.match(pattern);
    if (!match?.[0]) continue;
    const label = sentenceFragment(match[0], "", 60);
    const lower = label.toLowerCase();
    const hero = normalizeText(params.context.heroName).toLowerCase();
    const companion = normalizeText(params.context.companionName).toLowerCase();
    const pet = normalizeText(params.context.petName).toLowerCase();
    if (!lower || lower === hero || lower === companion || lower === pet) continue;
    return label;
  }
  return null;
}

function propFromToken(token: string, ctx: ImageDirectiveContext, preset: UniversePreset): string | null {
  const key = normalizeText(token).toUpperCase();
  if (key === "HERO") return ctx.heroName;
  if (key === "COMFORT_OBJECT") return normalizeText(ctx.comfortObjectName);
  if (key === "PET") return normalizeText(ctx.petName);
  if (key === "INCLUSIVE_COMPANION") return normalizeText(ctx.companionName);
  if (key === "MAGICAL_TOOL") return normalizeText(ctx.magicalTool);
  if (key === "AURA_GLOW") return ctx.auraColor ? `${ctx.auraColor} aura accent` : null;
  if (key === "MAGIC_SYMBOL") return normalizeText(ctx.magicSymbol);
  if (key === "FINAL_BADGE") return normalizeText(ctx.finalBadge);
  if (key === "FEAR_CUE") return normalizeText(ctx.fearToSolve);
  if (key === "PASSION_1_CUE") return normalizeText(ctx.passion1);
  if (key === "PASSION_2_CUE") return normalizeText(ctx.passion2);
  if (key === "PARENT_PHRASE_REFUGE_MOMENT") return normalizeText(ctx.parentName) || normalizeText(ctx.parentPhraseRefuge);
  if (key === "UNIVERSE_FEATURE") return preset.recurringObjects[0] ?? "path marker";
  return null;
}

function buildDirectiveDefaults(params: {
  spread: number;
  beatTag: string;
  shortSummary: string;
  sceneText?: string | null;
  mustInclude: string[];
  context: ImageDirectiveContext;
}): CanonicalImageDirective {
  const preset = findUniversePreset(params.context.universeCategory);
  const archetypePreset = findArchetypePreset(params.context.narrativeArchetype);
  const beat = normalizeText(params.beatTag) || beatForSpread(params.spread);
  const sceneSource = normalizeText(params.sceneText);
  const summarySource = normalizeText(params.shortSummary);
  const actionSource = sceneSource || params.shortSummary;
  const encounterSubject = extractEncounterSubject({
    sceneText: sceneSource,
    shortSummary: summarySource,
    context: params.context
  });
  const requiredProps = uniqueList(
    [
      ...params.mustInclude.map((token) => propFromToken(token, params.context, preset)),
      encounterSubject,
      params.context.heroName
    ],
    6
  );
  const recurringObject =
    preset.recurringObjects[(params.spread - 1) % Math.max(1, preset.recurringObjects.length)] ??
    preset.recurringObjects[0] ??
    "path marker";
  return imageDirectiveSchema.parse({
    spread: params.spread,
    subject: subjectForProps({
      heroName: params.context.heroName,
      companionName: params.context.companionName,
      petName: params.context.petName,
      beatTag: beat,
      encounterSubject
    }),
    setting: sentenceFragment(
      (sceneSource || summarySource)
        ? `${preset.defaultSetting}; ${preset.requiredCues.slice(0, 2).join(", ")}; ${sceneSource || summarySource}`
        : preset.defaultSetting,
      preset.defaultSetting,
      170
    ),
    visible_action: actionForBeat({
      beatTag: beat,
      spread: params.spread,
      heroName: params.context.heroName,
      summary: actionSource,
      archetype: params.context.narrativeArchetype,
      fearToSolve: params.context.fearToSolve
    }),
    visible_emotion: uniqueList([emotionForBeat(beat), ...archetypePreset.postureCues], 3).join(", "),
    required_props: requiredProps,
    continuity: {
      hero_markers: uniqueList(
        [
          params.context.auraColor ? `${params.context.auraColor} aura accents` : null,
          params.context.magicSymbol ? `${params.context.magicSymbol} motif` : null,
          params.context.magicalTool ? `${params.context.magicalTool} silhouette` : null
        ],
        3
      ).join(", ") || undefined,
      recurring_object: recurringObject
    },
    composition: compositionForBeat(beat, params.context.narrativeArchetype),
    lighting:
      beat === "challenge" || beat === "climax"
        ? preset.lightingWords.intense
        : preset.lightingWords.calm,
    palette_words: uniqueList(
      [...preset.paletteWords, params.context.auraColor, "storybook", "luminous"],
      10
    ),
    avoid: uniqueList([...preset.avoidTokens, ...BASE_AVOID_TOKENS], 30)
  });
}

export function preserveVisualDirectiveLocks(
  existing?: PartialImageDirective | CanonicalImageDirective | null
): PartialImageDirective | null {
  if (!existing) return null;
  const parsed = partialImageDirectiveSchema.safeParse(existing);
  if (!parsed.success) return null;
  const directive = parsed.data;
  return {
    spread: directive.spread,
    continuity: directive.continuity,
    palette_words: Array.isArray(directive.palette_words) ? [...directive.palette_words] : undefined,
    avoid: Array.isArray(directive.avoid) ? [...directive.avoid] : undefined
  };
}

function mergeDirectiveWithDefaults(
  defaults: CanonicalImageDirective,
  existing?: PartialImageDirective | CanonicalImageDirective | null
): CanonicalImageDirective {
  const continuity =
    existing?.continuity && typeof existing.continuity === "object"
      ? (existing.continuity as Record<string, unknown>)
      : {};
  return imageDirectiveSchema.parse({
    spread: defaults.spread,
    subject: sentenceFragment(existing?.subject ?? "", defaults.subject, 180),
    setting: sentenceFragment(existing?.setting ?? "", defaults.setting, 180),
    visible_action: sentenceFragment(existing?.visible_action ?? "", defaults.visible_action, 180),
    visible_emotion: sentenceFragment(existing?.visible_emotion ?? "", defaults.visible_emotion, 160),
    required_props:
      Array.isArray(existing?.required_props) && existing.required_props.length
        ? uniqueList(existing.required_props, 6)
        : defaults.required_props,
    continuity: {
      hero_markers:
        sentenceFragment(
          (continuity.hero_markers as string) || (continuity.outfit_or_markers as string),
          defaults.continuity.hero_markers ?? "",
          160
        ) || undefined,
      recurring_object:
        sentenceFragment(
          continuity.recurring_object as string,
          defaults.continuity.recurring_object ?? "",
          120
        ) || undefined
    },
    composition: sentenceFragment(existing?.composition ?? "", defaults.composition, 160),
    lighting: sentenceFragment(existing?.lighting ?? "", defaults.lighting, 160),
    palette_words:
      Array.isArray(existing?.palette_words) && existing.palette_words.length
        ? uniqueList([...existing.palette_words, ...defaults.palette_words], 10)
        : defaults.palette_words,
    avoid:
      Array.isArray(existing?.avoid) && existing.avoid.length
        ? uniqueList([...existing.avoid, ...defaults.avoid], 30)
        : defaults.avoid
  });
}

export function createImageDirectiveContextFromInput(input: GenerationInputV1): ImageDirectiveContext {
  return {
    heroName: normalizeText(input.child.name) || "the child hero",
    universeCategory: normalizeText(input.narrative.universeCategory) || "FOREST",
    narrativeArchetype: normalizeText(input.narrative.archetype) || "tiny_explorer",
    auraColor: normalizeText(input.symbolism.auraColor) || "blue",
    magicSymbol: normalizeText(input.symbolism.magicSymbol) || "symbol",
    finalBadge: normalizeText(input.symbolism.finalBadge) || "badge",
    comfortObjectName: normalizeText(input.anchors.comfortObject.name),
    petName: normalizeText(input.anchors.pet.name),
    companionName: normalizeText(input.inclusion.companionName),
    magicalTool: normalizeText(input.inclusion.magicalTool),
    parentName: normalizeText(input.anchors.parent.name),
    parentPhraseRefuge: normalizeText(input.anchors.parent.phraseRefuge),
    fearToSolve: normalizeText(input.fear.toSolve),
    passion1: normalizeText(input.passions.p1),
    passion2: normalizeText(input.passions.p2)
  };
}

export function createImageDirectiveContextFromGenerationContext(ctx: GenerationContext): ImageDirectiveContext {
  return {
    heroName: normalizeText(ctx.CHILD_NAME) || "the child hero",
    universeCategory: normalizeText(ctx.UNIVERSE_CATEGORY) || "FOREST",
    narrativeArchetype: normalizeText(ctx.NARRATIVE_ARCHETYPE) || "tiny_explorer",
    auraColor: normalizeText(ctx.AURA_COLOR) || "blue",
    magicSymbol: normalizeText(ctx.MAGIC_SYMBOL) || "symbol",
    finalBadge: normalizeText(ctx.FINAL_BADGE) || "badge",
    comfortObjectName: normalizeText(ctx.COMFORT_OBJECT_NAME),
    petName: normalizeText(ctx.PET_NAME),
    companionName: normalizeText(ctx.INCLUSIVE_COMPANION_NAME),
    magicalTool: normalizeText(ctx.MAGICAL_TOOL),
    parentName: normalizeText(ctx.PARENT_NAME),
    parentPhraseRefuge: normalizeText(ctx.PARENT_PHRASE_REFUGE),
    fearToSolve: normalizeText(ctx.FEAR_TO_SOLVE),
    passion1: normalizeText(ctx.PASSION_1),
    passion2: normalizeText(ctx.PASSION_2)
  };
}

export function createImageDirectiveContextFromStory(story: StoryLike): ImageDirectiveContext {
  const hero = story.hero && typeof story.hero === "object" ? (story.hero as Record<string, unknown>) : {};
  return {
    heroName: normalizeText(hero.name) || "the child hero",
    universeCategory: normalizeText(story.universe_category) || "FOREST",
    narrativeArchetype: normalizeText(story.narrative_archetype) || "tiny_explorer",
    auraColor: normalizeText(hero.aura_color) || "blue",
    magicSymbol: normalizeText(hero.magic_symbol) || "symbol",
    finalBadge: normalizeText(story.final_badge) || "badge"
  };
}

export function buildCanonicalImageDirective(params: {
  spread: number;
  beatTag?: string | null;
  shortSummary?: string | null;
  mustInclude?: string[];
  sceneText?: string | null;
  context: ImageDirectiveContext;
  existing?: PartialImageDirective | CanonicalImageDirective | null;
}): CanonicalImageDirective {
  const defaults = buildDirectiveDefaults({
    spread: params.spread,
    beatTag: normalizeText(params.beatTag) || beatForSpread(params.spread),
    shortSummary: normalizeText(params.shortSummary),
    sceneText: normalizeText(params.sceneText),
    mustInclude: Array.isArray(params.mustInclude) ? params.mustInclude : [],
    context: params.context
  });
  return mergeDirectiveWithDefaults(defaults, params.existing ?? null);
}

export function buildImageDirectivesFromStory(params: {
  story: StoryLike;
  context?: ImageDirectiveContext;
}): CanonicalImageDirective[] {
  const context = params.context ?? createImageDirectiveContextFromStory(params.story);
  return Array.from({ length: 12 }, (_, index) => {
    const spread = index + 1;
    const summary = resolveSummaryForSpread(params.story, spread);
    return buildCanonicalImageDirective({
      spread,
      beatTag: summary.beatTag,
      shortSummary: summary.shortSummary,
      mustInclude: summary.mustInclude,
      sceneText: resolveSceneTextForSpread(params.story, spread),
      context
    });
  });
}

export function validateImageDirectives(value: unknown): {
  ok: boolean;
  directives: CanonicalImageDirective[];
  errors: string[];
} {
  const candidate =
    Array.isArray(value)
      ? value
      : value && typeof value === "object" && Array.isArray((value as Record<string, unknown>).image_directives)
      ? ((value as Record<string, unknown>).image_directives as unknown[])
      : null;
  if (!candidate) {
    return { ok: false, directives: [], errors: ["image_directives missing"] };
  }
  const parsed = z.array(imageDirectiveSchema).length(12).safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      directives: [],
      errors: parsed.error.issues.map((issue) => String(issue.message ?? "invalid image directive"))
    };
  }
  const directives = [...parsed.data].sort((left, right) => left.spread - right.spread);
  const spreads = new Set<number>();
  const errors: string[] = [];
  for (const directive of directives) {
    if (spreads.has(directive.spread)) {
      errors.push(`duplicate spread ${directive.spread}`);
    }
    spreads.add(directive.spread);
    if (!directive.subject.trim()) errors.push(`spread ${directive.spread} missing subject`);
    if (!directive.setting.trim()) errors.push(`spread ${directive.spread} missing setting`);
    if (!directive.visible_action.trim()) errors.push(`spread ${directive.spread} missing visible_action`);
    if (directive.required_props.length > 6) errors.push(`spread ${directive.spread} has too many required_props`);
    if (directive.palette_words.length < 3 || directive.palette_words.length > 10) {
      errors.push(`spread ${directive.spread} palette_words must be 3-10`);
    }
    if (directive.avoid.length < 5 || directive.avoid.length > 30) {
      errors.push(`spread ${directive.spread} avoid must be 5-30`);
    }
    if (!Array.isArray(directive.avoid)) errors.push(`spread ${directive.spread} missing avoid array`);
  }
  for (let spread = 1; spread <= 12; spread += 1) {
    if (!spreads.has(spread)) errors.push(`missing spread ${spread}`);
  }
  return {
    ok: errors.length === 0,
    directives,
    errors
  };
}

export function getSpreadDirective(params: {
  story: StoryLike;
  spreadIndex: number;
  context?: ImageDirectiveContext;
}): {
  directive: CanonicalImageDirective;
  source: ImagePromptSource;
  reason?: string;
} {
  const context = params.context ?? createImageDirectiveContextFromStory(params.story);
  const existing =
    Array.isArray(params.story.image_directives)
      ? params.story.image_directives.find(
          (entry) => Number((entry as Record<string, unknown>)?.spread) === params.spreadIndex
        )
      : null;
  const parsedExisting = partialImageDirectiveSchema.safeParse(existing ?? {});
  if (existing && parsedExisting.success) {
    const summary = resolveSummaryForSpread(params.story, params.spreadIndex);
    return {
      directive: buildCanonicalImageDirective({
        spread: params.spreadIndex,
        beatTag: summary.beatTag,
        shortSummary: summary.shortSummary,
        mustInclude: summary.mustInclude,
        sceneText: resolveSceneTextForSpread(params.story, params.spreadIndex),
        context,
        existing: parsedExisting.data
      }),
      source: "directive"
    };
  }
  const summary = resolveSummaryForSpread(params.story, params.spreadIndex);
  return {
    directive: buildCanonicalImageDirective({
      spread: params.spreadIndex,
      beatTag: summary.beatTag,
      shortSummary: summary.shortSummary,
      mustInclude: summary.mustInclude,
      sceneText: resolveSceneTextForSpread(params.story, params.spreadIndex),
      context
    }),
    source: "legacy_reconstruction",
    reason: existing ? "invalid_directive" : "missing_directive"
  };
}
