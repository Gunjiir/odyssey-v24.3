import { createHash } from "node:crypto";
import { z } from "zod";
import { NARRATIVE_ARCHETYPE_IDS, UNIVERSE_CATEGORY_IDS } from "../catalogs/story.js";
import {
  getArchetypeBehaviorProfile,
  getUniverseCohesionProfile
} from "../story/universeArchetypeBinding.js";

const GENERIC_FORBID_STYLE_DRIFT_TERMS = [
  "anime",
  "3d render",
  "cgi",
  "cinematic lens flare",
  "heavy ink",
  "charcoal sketch",
  "vector flat design"
] as const;
const GENERIC_FORBID_PHOTOREAL_TERMS = [
  "photorealistic skin",
  "camera photo",
  "real lens bokeh",
  "hyperreal face",
  "studio portrait",
  "live action"
] as const;
const GENERIC_NEGATIVE_LOCKS = [
  "no style reset between spreads",
  "no photoreal rendering",
  "no adult body proportions",
  "no dutch angles",
  "no heavy ink bleed",
  "no glossy 3d plastic"
] as const;

const wordSchema = z.string().trim().min(1);

export const visualPaletteRgbSchema = z
  .object({
    name: wordSchema,
    hex: z.string().regex(/^#[0-9A-F]{6}$/i)
  })
  .strict();

export const visualLineLockSchema = z
  .object({
    presence: z.enum(["soft-outline", "no-outline", "inked-light"]),
    weight: z.enum(["thin", "medium"]),
    edges: z.enum(["soft", "crisp"])
  })
  .strict();

export const visualCoherenceSchema = z
  .object({
    style_id: wordSchema,
    seed_base: z.number().int().nonnegative(),
    aspect_ratio: z.literal("A4_FULLBLEED"),
    base_palette_words: z.array(wordSchema).min(5).max(7),
    base_palette_hex: z.array(visualPaletteRgbSchema).min(5).max(7),
    texture_lock: wordSchema,
    line_lock: visualLineLockSchema,
    lighting_lock: wordSchema,
    atmosphere_words: z.array(wordSchema).min(5).max(10),
    negative_locks: z.array(wordSchema).min(5),
    character_sheet: z
      .object({
        hero_markers: z.array(wordSchema).min(1).max(6),
        proportions: wordSchema,
        materials: wordSchema
      })
      .strict(),
    composition_rules: z
      .object({
        camera_by_beat: z.record(wordSchema).refine(
          (value) =>
            ["intro", "explore", "challenge", "bond", "climax", "resolution"].every(
              (beat) => typeof value[beat] === "string" && value[beat].trim().length > 0
            ),
          "camera_by_beat must define intro/explore/challenge/bond/climax/resolution"
        ),
        horizon_consistency: wordSchema,
        focal_priority: wordSchema
      })
      .strict(),
    clamp_rules: z
      .object({
        palette_enforce_level: z.literal("strict"),
        forbid_style_drift_terms: z.array(wordSchema).min(3),
        forbid_photoreal_terms: z.array(wordSchema).min(3)
      })
      .strict()
  })
  .strict();

export type VisualCoherence = z.infer<typeof visualCoherenceSchema>;
export type PromptCoherenceResult = {
  score: number;
  threshold: number;
  ok: boolean;
  missing: string[];
};

type PromptLockOptions = {
  requireHeroConsistency?: boolean;
  requireDirective?: boolean;
};

type VisualStoryLike = {
  age_mode?: string | null;
  universe_category?: string | null;
  narrative_archetype?: string | null;
  hero?: {
    name?: string | null;
    aura_color?: string | null;
    magic_symbol?: string | null;
  } | null;
  image_directives?: Array<{
    continuity?: {
      hero_markers?: string | null;
      recurring_object?: string | null;
    } | null;
    palette_words?: string[] | null;
    avoid?: string[] | null;
  }> | null;
};

type VisualCoherenceInput = {
  orderId?: string | null;
  story?: VisualStoryLike | null;
  ageMode?: string | null;
  universeCategory?: string | null;
  narrativeArchetype?: string | null;
  heroName?: string | null;
  heroAuraColor?: string | null;
  heroMagicSymbol?: string | null;
};

type VisualPreset = {
  paletteWords: string[];
  lightingWords: string[];
  recurringObjects: string[];
  negativeLocks: string[];
};

type ArchetypePreset = {
  postureCue: string;
  compositionBias: string;
  cameraByBeat: Record<string, string>;
};

const PALETTE_HEX_MAP: Record<string, string> = {
  moss: "#5D7A52",
  fern: "#6E8A5B",
  teal: "#3E7C82",
  blue: "#3E5FA8",
  silver: "#A9B4C2",
  indigo: "#36437E",
  night: "#24304E",
  star: "#D6DCE8",
  sand: "#C8AC7A",
  dune: "#B98F5D",
  bronze: "#9A6A3A",
  coral: "#C96F63",
  sea: "#2F6F8A",
  foam: "#E8F1F4",
  amber: "#C98A3D",
  stone: "#7F7C86",
  ember: "#B75432",
  leaf: "#729160",
  cloud: "#D7DEE8",
  violet: "#665EA8",
  moon: "#E2E6F2",
  copper: "#A3613B",
  slate: "#58667D",
  pearl: "#E6EBF0"
};

function stableHash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeToken(value: unknown, fallback: string): string {
  const normalized = String(value ?? "").trim();
  return normalized.length ? normalized : fallback;
}

function dedupe(values: string[], min = 0, max = values.length): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const next = String(value ?? "").trim();
    if (!next) continue;
    const key = next.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(next);
    if (out.length >= max) break;
  }
  return out.length >= min ? out : out;
}

function splitMarkers(value: string | null | undefined): string[] {
  return String(value ?? "")
    .split(/[;,]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function paletteHexForWord(word: string): string {
  const normalized = word.trim().toLowerCase();
  if (PALETTE_HEX_MAP[normalized]) return PALETTE_HEX_MAP[normalized];
  const hash = stableHash(normalized);
  return `#${hash.slice(0, 6).toUpperCase()}`;
}

function resolveUniversePreset(universeCategory: string | null | undefined): VisualPreset {
  const token = normalizeToken(universeCategory, "FOREST").toUpperCase();
  const profile = getUniverseCohesionProfile({ universeId: token, locale: "en" });
  if (!UNIVERSE_CATEGORY_IDS.includes(token as (typeof UNIVERSE_CATEGORY_IDS)[number])) {
    console.warn(
      JSON.stringify({
        event: "VISUAL_COHERENCE_GENERIC_UNIVERSE_PRESET",
        universeCategory: token
      })
    );
  }
  if (token.includes("FOREST")) {
    return {
      paletteWords: ["moss", "fern", "teal", "blue", "silver"],
      lightingWords: ["filtered", "canopy", "cool", "gentle rim"],
      recurringObjects: [profile.recurringObject, "trail marker", "root arch"],
      negativeLocks: ["castle stone hall", "church nave", "spaceship bridge", "office corridor", "neon cyberpunk"]
    };
  }
  if (token.includes("OCEAN") || token.includes("SEA")) {
    return {
      paletteWords: ["sea", "teal", "foam", "blue", "silver"],
      lightingWords: ["marine haze", "cool daylight", "salt glow", "soft rim"],
      recurringObjects: [profile.recurringObject, "rope marker", "shell cairn"],
      negativeLocks: ["castle throne room", "church altar", "spaceship bridge", "desert dune", "office corridor"]
    };
  }
  if (token.includes("SPACE") || token.includes("COSMOS")) {
    return {
      paletteWords: ["indigo", "night", "blue", "silver", "violet"],
      lightingWords: ["orbital glow", "cold halo", "soft rim", "diffuse console light"],
      recurringObjects: [profile.recurringObject, "signal beacon", "star marker"],
      negativeLocks: ["castle courtyard", "church stained glass", "farm meadow", "desert caravan", "office corridor"]
    };
  }
  if (token.includes("DESERT") || token.includes("DUNE")) {
    return {
      paletteWords: ["sand", "dune", "stone", "blue", "silver"],
      lightingWords: ["soft heat haze", "diffuse dusk", "cool shade edge", "wind haze"],
      recurringObjects: [profile.recurringObject, "stone cairn", "shade cloth marker"],
      negativeLocks: ["castle moat", "church nave", "spaceship hull", "rainy city street", "office corridor"]
    };
  }
  if (token.includes("CITY")) {
    return {
      paletteWords: ["slate", "blue", "teal", "silver", "amber"],
      lightingWords: ["cloud glow", "street haze", "soft reflection", "gentle rim"],
      recurringObjects: [profile.recurringObject, "crosswalk marker", "tram sign"],
      negativeLocks: ["castle keep", "church nave", "spaceship hangar", "desert dune", "forest underbrush"]
    };
  }
  return {
    paletteWords: ["blue", "teal", "silver", "stone", "pearl"],
    lightingWords: ["diffuse light", "soft rim", "balanced contrast", "paper glow"],
    recurringObjects: [profile.recurringObject, "path marker", "small beacon"],
    negativeLocks: ["anime city", "photoreal portrait", "3d render", "office corridor", "sports arena"]
  };
}

function resolveArchetypePreset(narrativeArchetype: string | null | undefined): ArchetypePreset {
  const token = normalizeToken(narrativeArchetype, "tiny_explorer").toLowerCase();
  const profile = getArchetypeBehaviorProfile({ archetypeId: token, locale: "en" });
  if (!NARRATIVE_ARCHETYPE_IDS.includes(token as (typeof NARRATIVE_ARCHETYPE_IDS)[number])) {
    console.warn(
      JSON.stringify({
        event: "VISUAL_COHERENCE_GENERIC_ARCHETYPE_PRESET",
        narrativeArchetype: token
      })
    );
  }
  if (profile.family === "GUARDIAN") {
    return {
      postureCue: "stable protective posture, readable shoulders, grounded feet",
      compositionBias: "medium framing with protected negative space",
      cameraByBeat: {
        intro: "wide or medium, calm framing",
        explore: "wide or medium, calm framing",
        challenge: "medium framing, slight tension, stable horizon",
        bond: "medium-close, gentle focus on faces/hands",
        climax: "closer framing, same line weight, no dramatic grading",
        resolution: "medium-wide, calm, breathable spacing"
      }
    };
  }
  if (profile.family === "CREATOR") {
    return {
      postureCue: "active hands, readable tool use, stable body axis",
      compositionBias: "medium framing with readable transformed environment",
      cameraByBeat: {
        intro: "wide or medium, calm framing",
        explore: "wide or medium, calm framing",
        challenge: "medium framing, slight tension, stable horizon",
        bond: "medium-close, gentle focus on faces/hands",
        climax: "closer framing, same line weight, no dramatic grading",
        resolution: "medium-wide, calm, breathable spacing"
      }
    };
  }
  if (profile.family === "OBSERVER") {
    return {
      postureCue: "measured breath, attentive gaze, subtle weight shift",
      compositionBias: "wide calm framing with quiet pause before motion",
      cameraByBeat: {
        intro: "wide or medium, calm framing",
        explore: "wide or medium, calm framing",
        challenge: "medium framing, slight tension, stable horizon",
        bond: "medium-close, gentle focus on faces/hands",
        climax: "closer framing, same line weight, no dramatic grading",
        resolution: "medium-wide, calm, breathable spacing"
      }
    };
  }
  return {
    postureCue: "forward-leaning child posture, readable step, clear silhouette",
    compositionBias: "wide to medium travel framing",
    cameraByBeat: {
      intro: "wide or medium, calm framing",
      explore: "wide or medium, calm framing",
      challenge: "medium framing, slight tension, stable horizon",
      bond: "medium-close, gentle focus on faces/hands",
      climax: "closer framing, same line weight, no dramatic grading",
      resolution: "medium-wide, calm, breathable spacing"
    }
  };
}

function resolveAgeLocks(ageMode: string | null | undefined): Pick<
  VisualCoherence,
  "texture_lock" | "line_lock" | "lighting_lock"
> {
  const token = normalizeToken(ageMode, "COCON").toUpperCase();
  if (token === "HEROIQUE") {
    return {
      texture_lock: "layered gouache on paper grain",
      line_lock: { presence: "inked-light", weight: "medium", edges: "crisp" },
      lighting_lock: "diffuse twilight, gentle rim light"
    };
  }
  if (token === "ACTION") {
    return {
      texture_lock: "soft gouache on paper grain with crisp brush rhythm",
      line_lock: { presence: "inked-light", weight: "thin", edges: "soft" },
      lighting_lock: "diffuse daylight with gentle rim light"
    };
  }
  return {
    texture_lock: "soft gouache on paper grain",
    line_lock: { presence: "soft-outline", weight: "thin", edges: "soft" },
    lighting_lock: "diffuse dawn light with low-contrast rim light"
  };
}

function heroMarkersFromStory(story: VisualStoryLike | null | undefined, input: VisualCoherenceInput): string[] {
  const directives = Array.isArray(story?.image_directives) ? story?.image_directives : [];
  const continuityMarkers = directives.flatMap((directive) =>
    splitMarkers(directive?.continuity?.hero_markers)
  );
  const fallback = [
    normalizeToken(input.heroAuraColor ?? story?.hero?.aura_color, "blue aura"),
    normalizeToken(input.heroMagicSymbol ?? story?.hero?.magic_symbol, "spiral mark")
  ];
  return dedupe([...continuityMarkers, ...fallback], 1, 6);
}

function recurringObjectFromStory(story: VisualStoryLike | null | undefined, preset: VisualPreset): string {
  const directives = Array.isArray(story?.image_directives) ? story?.image_directives : [];
  const firstRecurring = directives
    .map((directive) => normalizeToken(directive?.continuity?.recurring_object, ""))
    .find(Boolean);
  return firstRecurring || preset.recurringObjects[0] || "path marker";
}

function normalizeVisualCoherenceCandidate(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const candidate = value as Record<string, unknown>;
  const compositionRules =
    candidate.composition_rules && typeof candidate.composition_rules === "object"
      ? ({ ...(candidate.composition_rules as Record<string, unknown>) } as Record<string, unknown>)
      : undefined;
  if (compositionRules && !compositionRules.camera_by_beat && Array.isArray(compositionRules.camera_language)) {
    compositionRules.camera_by_beat = {
      intro: "wide or medium, calm framing",
      explore: "wide or medium, calm framing",
      challenge: "medium framing, slight tension, stable horizon",
      bond: "medium-close, gentle focus on faces/hands",
      climax: "closer framing, same line weight, no dramatic grading",
      resolution: "medium-wide, calm, breathable spacing"
    };
  }
  return {
    ...candidate,
    ...(candidate.base_palette_rgb && !candidate.base_palette_hex
      ? { base_palette_hex: candidate.base_palette_rgb }
      : {}),
    ...(compositionRules ? { composition_rules: compositionRules } : {})
  };
}

export function buildVisualCoherence(params: VisualCoherenceInput): VisualCoherence {
  const story = params.story ?? null;
  const universeCategory = normalizeToken(
    params.universeCategory ?? story?.universe_category,
    "FOREST"
  );
  const narrativeArchetype = normalizeToken(
    params.narrativeArchetype ?? story?.narrative_archetype,
    "tiny_explorer"
  );
  const ageMode = normalizeToken(params.ageMode ?? story?.age_mode, "COCON");
  const orderKey = normalizeToken(params.orderId, `legacy:${universeCategory}:${narrativeArchetype}`);
  const styleHash = stableHash(`${orderKey}:${universeCategory}:${narrativeArchetype}`);
  const style_id = `vc_${styleHash.slice(0, 12)}`;
  const seed_base = Number.parseInt(styleHash.slice(0, 8), 16) >>> 0;
  const universePreset = resolveUniversePreset(universeCategory);
  const archetypePreset = resolveArchetypePreset(narrativeArchetype);
  const ageLocks = resolveAgeLocks(ageMode);
  const paletteWords = dedupe(universePreset.paletteWords, 5, 7).slice(0, 7);
  const heroMarkers = heroMarkersFromStory(story, params);
  const recurringObject = recurringObjectFromStory(story, universePreset);
  const atmosphereWords = dedupe(
    [
      ...universePreset.lightingWords,
      ...paletteWords,
      ...heroMarkers.map((marker) => marker.split(/\s+/)[0] ?? marker),
      "paper grain",
      "storybook"
    ],
    5,
    10
  ).slice(0, 10);
  const negativeLocks = dedupe(
    [
      ...GENERIC_NEGATIVE_LOCKS,
      ...universePreset.negativeLocks,
      recurringObject ? `preserve recurring object: ${recurringObject}` : ""
    ],
    5,
    12
  );
  return visualCoherenceSchema.parse({
    style_id,
    seed_base,
    aspect_ratio: "A4_FULLBLEED",
    base_palette_words: paletteWords,
    base_palette_hex: paletteWords.map((word) => ({
      name: word,
      hex: paletteHexForWord(word)
    })),
    texture_lock: ageLocks.texture_lock,
    line_lock: ageLocks.line_lock,
    lighting_lock: ageLocks.lighting_lock,
    atmosphere_words: atmosphereWords,
    negative_locks: negativeLocks,
    character_sheet: {
      hero_markers: heroMarkers,
      proportions: "child proportions, consistent face size, same eye spacing, stable hero silhouette",
      materials: ageMode.toUpperCase() === "HEROIQUE" ? "matte cloth textures, controlled highlights" : "cloth textures, matte highlights"
    },
    composition_rules: {
      camera_by_beat: archetypePreset.cameraByBeat,
      horizon_consistency: "stable horizon, avoid dutch angles",
      focal_priority: "hero > companion > prop > background"
    },
    clamp_rules: {
      palette_enforce_level: "strict",
      forbid_style_drift_terms: [...GENERIC_FORBID_STYLE_DRIFT_TERMS],
      forbid_photoreal_terms: [...GENERIC_FORBID_PHOTOREAL_TERMS]
    }
  });
}

export function resolveStoryVisualCoherence(params: VisualCoherenceInput): VisualCoherence {
  const candidate = params.story && typeof params.story === "object" ? (params.story as Record<string, unknown>).visual_coherence : undefined;
  const parsed = visualCoherenceSchema.safeParse(normalizeVisualCoherenceCandidate(candidate));
  if (parsed.success) return parsed.data;
  return buildVisualCoherence(params);
}

export function buildStyleLockBlock(visualCoherence: VisualCoherence): string {
  const paletteHexHints = visualCoherence.base_palette_hex
    .slice(0, 4)
    .map((entry) => `${entry.name} ${entry.hex}`)
    .join(", ");
  return [
    "STYLE DNA (do not deviate):",
    `Texture: ${visualCoherence.texture_lock}`,
    `Line: presence=${visualCoherence.line_lock.presence}, weight=${visualCoherence.line_lock.weight}, edges=${visualCoherence.line_lock.edges}`,
    `Lighting: ${visualCoherence.lighting_lock}`,
    `Palette clamp (strict): use ONLY these colors: ${visualCoherence.base_palette_words.join(", ")}. Hex hints: ${paletteHexHints}. Avoid colors outside this palette.`,
    `Atmosphere: ${visualCoherence.atmosphere_words.join(", ")}`,
    `Character sheet: hero_markers=${visualCoherence.character_sheet.hero_markers.join(", ")}; proportions=${visualCoherence.character_sheet.proportions}; materials=${visualCoherence.character_sheet.materials}`,
    `Composition rules: focal priority=${visualCoherence.composition_rules.focal_priority}; horizon=${visualCoherence.composition_rules.horizon_consistency}`,
    `Strict forbid: ${visualCoherence.clamp_rules.forbid_style_drift_terms.join(", ")}; ${visualCoherence.clamp_rules.forbid_photoreal_terms.join(", ")}`,
    `Negative locks: ${visualCoherence.negative_locks.join(", ")}`
  ].join("\n");
}

export function buildHeroConsistencyBlock(visualCoherence: VisualCoherence): string {
  return [
    "HERO CONSISTENCY:",
    "- Keep the hero's face proportions consistent with the identity reference.",
    "- Keep aura color and magic symbol placement consistent.",
    "- Keep clothing/material rendering consistent.",
    `- Stable hero markers: ${visualCoherence.character_sheet.hero_markers.join(", ")}.`
  ].join("\n");
}

export function cameraSnippetForBeat(beatTag: string | null | undefined): string {
  const normalized = normalizeToken(beatTag, "explore").toLowerCase();
  if (normalized.includes("bond")) {
    return "Camera beat lock: medium-close, gentle focus on faces/hands.";
  }
  if (normalized.includes("climax")) {
    return "Camera beat lock: closer framing, same line weight, no dramatic grading.";
  }
  if (normalized.includes("challenge")) {
    return "Camera beat lock: medium framing, slight tension, stable horizon.";
  }
  if (normalized.includes("resolution")) {
    return "Camera beat lock: medium-wide, calm, breathable spacing.";
  }
  return "Camera beat lock: wide or medium, calm framing.";
}

export function computePromptLockScore(
  prompt: string,
  options?: PromptLockOptions
): PromptCoherenceResult {
  const checks = [
    {
      label: "style_block_first",
      ok: prompt.trimStart().startsWith("STYLE DNA (do not deviate):")
    },
    {
      label: "palette_clamp",
      ok: prompt.includes("Palette clamp (strict):")
    },
    {
      label: "line_lock",
      ok: prompt.includes("Line: presence=")
    },
    {
      label: "lighting_lock",
      ok: prompt.includes("Lighting:")
    },
    {
      label: "negative_locks",
      ok: prompt.includes("Negative locks:")
    },
    {
      label: "hero_consistency",
      ok: options?.requireHeroConsistency === false ? true : prompt.includes("HERO CONSISTENCY:")
    },
    {
      label: "camera_beat_lock",
      ok: prompt.includes("Camera beat lock:")
    },
    {
      label: "directive_fields",
      ok:
        options?.requireDirective === false
          ? true
          : prompt.includes("Canonical spread directive:") ||
            prompt.includes("CANONICAL SPREAD DIRECTIVE:")
    }
  ];
  const score = checks.filter((check) => check.ok).length;
  const threshold = checks.length;
  return {
    score,
    threshold,
    ok: score >= threshold,
    missing: checks.filter((check) => !check.ok).map((check) => check.label)
  };
}

export function scorePromptCoherence(prompt: string): PromptCoherenceResult {
  return computePromptLockScore(prompt);
}

export function ensurePromptCoherence(params: {
  promptBody: string;
  visualCoherence: VisualCoherence;
  beatTag?: string | null;
  requireHeroConsistency?: boolean;
  requireDirective?: boolean;
}): string {
  let lastMissing = "";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prompt = [
      buildStyleLockBlock(params.visualCoherence),
      params.requireHeroConsistency === false ? "" : buildHeroConsistencyBlock(params.visualCoherence),
      cameraSnippetForBeat(params.beatTag),
      params.promptBody.trim()
    ]
      .filter(Boolean)
      .join("\n\n");
    const scored = computePromptLockScore(prompt, {
      requireHeroConsistency: params.requireHeroConsistency,
      requireDirective: params.requireDirective
    });
    if (scored.ok) {
      return prompt;
    }
    lastMissing = scored.missing.join(",");
    if (attempt === 0) {
      continue;
    }
    throw new Error(`FAILED_PROMPT_LOCK: ${lastMissing}`);
  }
  throw new Error(`INTERNAL_PROMPT_BUILD_ERROR: ${lastMissing}`);
}
