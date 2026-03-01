import { createHash } from "node:crypto";
import type { GenerationInputV1 } from "../generation/generationInput.js";
import type { CanonicalImageDirective } from "../generation/imageDirectives.js";
import type { StoryOutput } from "../generation/storyOutput.schema.js";
import {
  buildVisualCoherence,
  ensurePromptCoherence,
  type VisualCoherence
} from "../generation/visualCoherence.js";
import { getStrictOutline24 } from "../generation/storyEngineV2.js";
import { generateCentralSymbol, type SymbolUsage } from "../story/centralSymbol.js";

type ProviderName = "openai_image" | "replicate" | string;
type ImageStatus = "OK" | "FALLBACK" | "ERROR";

type VisionOptions = {
  allowVisionExtraction?: boolean;
  openAiApiKey?: string | null;
  openAiBaseUrl?: string | null;
  openAiModel?: string | null;
};

type LegacyCharacterIdentitySpec = {
  version: "v2";
  appearance: {
    ageLook: string;
    hair: string;
    eyes: string;
    skinTone: string;
    outfit: string;
    silhouette: string;
  };
  style: {
    baseStyle: string;
    palette: string;
    renderingNotes: string;
  };
  provider: {
    replicateSeed?: number;
    replicateGuidance?: number;
    openaiNotes?: string;
  };
};

export type CharacterIdentitySpec = {
  version: "v2";
  source: { photoHash: string; photoRef?: string; extractedAt: string };
  appearance: {
    approximateAgeLook: string;
    hair: { color: string; texture: string; length: string };
    eyes?: { color: string; confidence: "low" | "medium" | "high" };
    skinTone: string;
    faceShape: string;
    distinguishing: string[];
    outfitHint: string;
    silhouette: string;
  };
  styleLock: {
    medium: string;
    realism: string;
    consistencyRules: string[];
    palette: string;
    renderingNotes: string;
  };
  provider: {
    replicateSeed?: number;
    replicateGuidance?: number;
    openaiNotes?: string;
  };
};

export type AnchorTotemKind = "plush" | "animal" | "object" | "blanket" | "unknown";

export type AnchorTotemSpec = {
  version: "v2";
  source: { photoHash: string; photoRef?: string; extractedAt: string };
  kind: AnchorTotemKind;
  shortName: string;
  visual: {
    primaryColor: string;
    secondaryColor?: string;
    shapeNotes: string;
    distinguishing: string[];
  };
  usageRules: {
    subtle: true;
    notMainFocus: true;
    illustrationOnly: true;
    avoidPhotoreal: true;
  };
};

export type AnchorTotemPlacement = "HAND" | "BAG" | "BACKGROUND" | "EPILOGUE_GLIMPSE";

export type AnchorTotemPlan = {
  spreads: Array<{ spreadIndex: number; placement: AnchorTotemPlacement }>;
};

export type ParentCameoStyle = "SILHOUETTE" | "SOFT_ILLUSTRATED";
export type ParentCameoFrequency = "ONCE" | "TWICE_MAX";
export type ParentCameoMode = "INTRO" | "EPILOGUE";

export type ParentCameoSpec = {
  version: "v2";
  source: { photoHash: string; photoRef?: string; extractedAt: string };
  enabled: boolean;
  style: ParentCameoStyle;
  frequency: ParentCameoFrequency;
  placement: Array<{ spreadIndex: number; mode: ParentCameoMode }>;
  visualNotes: string[];
};

export type SpreadSceneryDirective = {
  spreadIndex: number;
  pages: [number, number];
  beat: string;
  pace: "CALM" | "INTENSE";
  emotion: string;
  action: string;
  universeVisual: string;
  symbol: {
    name: string;
    subtle: boolean;
    usage?: "INTRO" | "DOUBT" | "SHIFT" | "CLIMAX" | "EPILOGUE";
  };
  totem?: { shortName: string; placement: AnchorTotemPlacement; subtle: true };
  parentCameo?: {
    style: ParentCameoStyle;
    mode: ParentCameoMode;
    visualNotes: string[];
    subtle: true;
  };
  composition: "wide" | "medium" | "close";
  lighting: string;
  contrast: string;
};

type UniverseVisualProfile = {
  baseStyle: string;
  paletteNotes: string;
  calm: { lighting: string; contrast: string; camera: "wide" | "medium" };
  intense: { lighting: string; contrast: string; camera: "medium" | "close" };
  borderAccentColor: string;
};

export type ProviderPromptPackage = {
  prompt: string;
  negativePrompt?: string;
  params?: { seed?: number; guidanceScale?: number };
};

export type ResolveImageReferenceSpecsResult = {
  identitySpec: CharacterIdentitySpec;
  totemSpec: AnchorTotemSpec;
  totemPlan: AnchorTotemPlan;
  parentCameoSpec: ParentCameoSpec;
  childPhotoHash: string;
  anchorPhotoHash: string;
  parentPhotoHash: string;
  metadata: Record<string, unknown>;
  updated: boolean;
};

const RAW_ENUM_TOKEN = /\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b/;
const DEFAULT_UNIVERSE_ACCENT = "#D8B85A";
const DEFAULT_IDENTITY_MEDIUM = "premium painterly children's book illustration";

function toSafeString(value: unknown): string {
  return String(value ?? "").trim();
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

function hashSha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function safePage(page: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(12, Math.max(1, Math.trunc(page)));
}

function titleCase(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((chunk) => chunk[0].toUpperCase() + chunk.slice(1))
    .join(" ");
}

function toIsoNow(): string {
  return new Date().toISOString();
}

function buildPhotoHash(params: { orderId: string; photoRef?: string | null; slot: "child" | "anchor" | "parent" }): string {
  const normalizedRef = toSafeString(params.photoRef).toLowerCase();
  if (normalizedRef) return hashSha256(`${params.slot}:${normalizedRef}`);
  return hashSha256(`${params.slot}:${params.orderId}:none`);
}

function safeDistinguishing(values: string[]): string[] {
  const unique = Array.from(new Set(values.map((v) => toSafeString(v).toLowerCase()).filter(Boolean)));
  return unique.slice(0, 3);
}

function normalizeList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => toSafeString(item)).filter(Boolean).slice(0, 4);
}

function normalizeUniverseToken(universeId: string | null | undefined): string {
  return toSafeString(universeId).toUpperCase();
}

function accentColorForUniverse(universeId: string | null | undefined): string {
  const token = normalizeUniverseToken(universeId);
  if (token.includes("FOREST")) return "#2E5D44";
  if (token.includes("OCEAN") || token.includes("SEA")) return "#1E3D66";
  if (token.includes("SPACE") || token.includes("COSMOS")) return "#1C2340";
  if (token.includes("DESERT") || token.includes("DUNE")) return "#A56A2A";
  return DEFAULT_UNIVERSE_ACCENT;
}

export function humanizeLabel(value: string | null | undefined, fallback = "gentle"): string {
  const raw = toSafeString(value);
  if (!raw) return fallback;
  const normalized = raw
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return fallback;
  const lower = normalized.toLowerCase();
  if (!RAW_ENUM_TOKEN.test(raw)) return lower;
  return titleCase(lower);
}

function humanizeBeat(value: string): string {
  const normalized = toSafeString(value).toUpperCase();
  if (normalized === "ORDINARY_WORLD") return "ordinary world";
  if (normalized === "CALL_TO_ADVENTURE") return "call to adventure";
  if (normalized === "EXPLORATION") return "exploration";
  if (normalized === "RISING_DIFFICULTY") return "rising difficulty";
  if (normalized === "FAILED_ATTEMPT") return "failed attempt";
  if (normalized === "DOUBT") return "doubt";
  if (normalized === "DECISION") return "decision";
  if (normalized === "SHIFT") return "inner shift";
  if (normalized === "CLIMAX") return "climax";
  if (normalized === "NUANCED_RESOLUTION") return "nuanced resolution";
  return humanizeLabel(value, "scene beat");
}

export function getUniverseVisualProfile(universeId: string | null | undefined): UniverseVisualProfile {
  const token = normalizeUniverseToken(universeId);
  const tint =
    token.includes("FOREST")
      ? "moss green, fern teal, and cool blue glints"
      : token.includes("OCEAN") || token.includes("SEA")
      ? "deep cobalt, sea-glass teal, and crisp white highlights"
      : token.includes("SPACE") || token.includes("COSMOS")
      ? "night indigo, blue-violet, and star-silver"
      : token.includes("DESERT") || token.includes("DUNE")
      ? "sandstone beige with cobalt-shadow accents and restrained bronze"
      : "deep blue, teal, and cool silver accents";
  return {
    baseStyle:
      "premium painterly children's book illustration, epic but gentle, luminous within shadow, neutral-to-cool color balance, clean RGB separation",
    paletteNotes: `cool-balanced storybook palette with richer blues and teals, restrained warm accents only, ${tint}`,
    calm: {
      lighting: "diffuse skylight with gentle cool fill, soft edge highlights",
      contrast: "medium contrast with clean color separation",
      camera: "wide"
    },
    intense: {
      lighting: "deeper twilight glow with cooler shadows, sculpted highlights",
      contrast: "medium to high contrast with protected shadows and clear RGB separation",
      camera: "medium"
    },
    borderAccentColor: accentColorForUniverse(universeId)
  };
}

function fallbackIdentityOutfit(universeId: string | null | undefined): string {
  const token = normalizeUniverseToken(universeId);
  if (token.includes("FOREST")) return "storybook travel outfit with moss-and-teal trim";
  if (token.includes("OCEAN") || token.includes("SEA")) return "storybook travel outfit with deep-blue trim";
  if (token.includes("SPACE") || token.includes("COSMOS")) return "storybook travel outfit with indigo-silver trim";
  if (token.includes("DESERT") || token.includes("DUNE")) return "storybook travel outfit with sandstone and cobalt trim";
  return "storybook travel outfit with midnight-blue and silver trim";
}

function toAgeLook(age: number): string {
  const safeAge = Math.min(12, Math.max(3, Math.round(age)));
  return `looks around ${safeAge}`;
}

function pickFromSet(seedBase: string, domain: string, items: string[]): string {
  const hash = stableHash(`${seedBase}:${domain}`);
  return items[hash % items.length] ?? items[0];
}

function extractAvatarWords(description: string | null | undefined): string {
  const cleaned = toSafeString(description);
  return cleaned ? cleaned.toLowerCase() : "";
}

function detectDistinguishingFromAvatar(avatarWords: string): string[] {
  const descriptors: string[] = [];
  if (avatarWords.includes("glasses") || avatarWords.includes("lunette")) descriptors.push("small round glasses");
  if (avatarWords.includes("freckle") || avatarWords.includes("tache")) descriptors.push("light freckles");
  if (avatarWords.includes("braid") || avatarWords.includes("tresse")) descriptors.push("distinct braid pattern");
  return safeDistinguishing(descriptors);
}

function deriveIdentityAppearance(params: { seedBase: string; input: GenerationInputV1 }): CharacterIdentitySpec["appearance"] {
  const avatarWords = extractAvatarWords(params.input.child.avatarDescription);
  const hairColor =
    avatarWords.includes("blond")
      ? "sunny blond"
      : avatarWords.includes("black")
      ? "soft black"
      : avatarWords.includes("red") || avatarWords.includes("roux")
      ? "warm copper"
      : pickFromSet(params.seedBase, "hair-color", ["dark chestnut", "deep brown", "hazel brown"]);
  const hairTexture =
    avatarWords.includes("curly") || avatarWords.includes("boucl")
      ? "curly"
      : avatarWords.includes("wavy")
      ? "wavy"
      : "soft straight";
  const hairLength =
    avatarWords.includes("short")
      ? "short"
      : avatarWords.includes("long")
      ? "long"
      : pickFromSet(params.seedBase, "hair-length", ["short", "medium", "shoulder length"]);
  const eyeColor =
    avatarWords.includes("blue")
      ? "blue"
      : avatarWords.includes("green")
      ? "green"
      : avatarWords.includes("brown")
      ? "brown"
      : pickFromSet(params.seedBase, "eye-color", ["brown", "hazel", "gray-green"]);
  const skinTone = pickFromSet(params.seedBase, "skin-tone", [
    "light neutral skin tone",
    "warm medium skin tone",
    "deep neutral brown skin tone",
    "olive neutral skin tone"
  ]);
  const faceShape = pickFromSet(params.seedBase, "face-shape", ["soft oval face", "gentle round face", "balanced heart-shaped face"]);
  const silhouette =
    params.input.child.age <= 6
      ? "small rounded silhouette"
      : params.input.child.age <= 9
      ? "balanced child silhouette"
      : "slim youthful silhouette";

  return {
    approximateAgeLook: toAgeLook(params.input.child.age),
    hair: { color: hairColor, texture: hairTexture, length: hairLength },
    eyes: { color: eyeColor, confidence: avatarWords.includes(eyeColor) ? "high" : "medium" },
    skinTone,
    faceShape,
    distinguishing: detectDistinguishingFromAvatar(avatarWords),
    outfitHint: fallbackIdentityOutfit(params.input.narrative.universeCategory),
    silhouette
  };
}
function normalizeTotemKind(value: string | null | undefined): AnchorTotemKind {
  const lowered = toSafeString(value).toLowerCase();
  if (!lowered) return "unknown";
  if (/teddy|plush|peluche|stuffed/.test(lowered)) return "plush";
  if (/blanket|couverture|doudou/.test(lowered)) return "blanket";
  if (/cat|dog|rabbit|animal|pet|chat|chien|lapin/.test(lowered)) return "animal";
  if (/toy|figurine|object|objet|ball|book|key/.test(lowered)) return "object";
  return "unknown";
}

function deriveTotemKind(input: GenerationInputV1, sourceText: string): AnchorTotemKind {
  const comfortType = toSafeString(input.anchors.comfortObject.type).toLowerCase();
  const petType = toSafeString(input.anchors.pet.type).toLowerCase();
  const mapped = normalizeTotemKind(`${comfortType} ${petType} ${sourceText}`);
  if (mapped !== "unknown") return mapped;
  if (comfortType) return "plush";
  if (petType) return "animal";
  return "object";
}

function deriveTotemName(input: GenerationInputV1, kind: AnchorTotemKind): string {
  const comfortName = toSafeString(input.anchors.comfortObject.name);
  const petName = toSafeString(input.anchors.pet.name);
  if (comfortName) {
    if (kind === "plush") return `${comfortName} en peluche`;
    if (kind === "blanket") return `${comfortName}, petit doudou`;
    return comfortName;
  }
  if (petName && kind === "animal") return `${petName}, compagnon discret`;
  if (petName) return petName;
  if (kind === "blanket") return "petit tissu de refuge";
  if (kind === "animal") return "petit compagnon";
  if (kind === "plush") return "petit talisman en peluche";
  return "petit talisman";
}

function deriveTotemVisual(seedBase: string, kind: AnchorTotemKind): AnchorTotemSpec["visual"] {
  const primaryColor = pickFromSet(seedBase, "totem-primary", ["warm beige", "soft brown", "faded blue", "dusty rose", "sage green"]);
  const secondaryColor = pickFromSet(seedBase, "totem-secondary", ["cream", "deep navy", "muted gold", "charcoal", "light gray"]);
  const shapeNotes =
    kind === "plush"
      ? "rounded plush silhouette with soft stitched edges"
      : kind === "animal"
      ? "small companion silhouette with gentle posture"
      : kind === "blanket"
      ? "folded fabric shape with worn corners"
      : "compact handheld shape";
  const distinguishing = safeDistinguishing([
    pickFromSet(seedBase, "totem-mark", ["small stitched seam", "slight worn patch", "subtle thread detail", "tiny loop strap"])
  ]);
  return { primaryColor, secondaryColor, shapeNotes, distinguishing };
}

function placementToHuman(placement: AnchorTotemPlacement): string {
  if (placement === "HAND") return "in the child's hand";
  if (placement === "BAG") return "attached to the travel bag";
  if (placement === "BACKGROUND") return "in the background";
  return "as a final distant glimpse";
}

function normalizePlacement(value: unknown): AnchorTotemPlacement | null {
  const token = toSafeString(value).toUpperCase();
  if (token === "HAND" || token === "BAG" || token === "BACKGROUND" || token === "EPILOGUE_GLIMPSE") {
    return token;
  }
  return null;
}

function normalizeParentCameoStyle(value: unknown): ParentCameoStyle {
  const token = toSafeString(value).toUpperCase();
  if (token === "SOFT_ILLUSTRATED") return "SOFT_ILLUSTRATED";
  return "SILHOUETTE";
}

function normalizeParentCameoFrequency(value: unknown): ParentCameoFrequency {
  const token = toSafeString(value).toUpperCase();
  if (token === "TWICE_MAX") return "TWICE_MAX";
  return "ONCE";
}

function normalizeParentCameoMode(value: unknown): ParentCameoMode | null {
  const token = toSafeString(value).toUpperCase();
  if (token === "INTRO" || token === "EPILOGUE") return token;
  return null;
}

function isNeutralVisualNote(note: string): boolean {
  const lowered = note.toLowerCase();
  if (!lowered) return false;
  if (/race|ethnic|religion|disability|pregnan|illness|trauma|disease/.test(lowered)) {
    return false;
  }
  return true;
}

function sanitizeVisualNotes(value: unknown): string[] {
  return normalizeList(value)
    .map((note) => humanizeLabel(note, ""))
    .filter((note) => note.length > 0 && isNeutralVisualNote(note))
    .slice(0, 3);
}

function fallbackIdentityStyleLock(palette: string): CharacterIdentitySpec["styleLock"] {
  return {
    medium: DEFAULT_IDENTITY_MEDIUM,
    realism: "illustration, not photoreal",
    consistencyRules: [
      "Keep face shape, hair silhouette and eye expression stable across all spreads.",
      "Preserve outfit base and accent colors unless story action requires minor wear.",
      "Avoid dramatic age drift or anatomy drift between spreads."
    ],
    palette,
    renderingNotes: "soft brush texture, gentle contrast, stable facial readability"
      .replace("gentle contrast", "clean medium contrast, cooler shadow balance"),
  };
}

function mapVisualIdentityFromPayload(payload: Record<string, unknown>): Partial<CharacterIdentitySpec["appearance"]> {
  const hair = payload.hair && typeof payload.hair === "object" ? (payload.hair as Record<string, unknown>) : {};
  const eyes = payload.eyes && typeof payload.eyes === "object" ? (payload.eyes as Record<string, unknown>) : {};
  return {
    hair: {
      color: humanizeLabel(toSafeString(hair.color), "brown"),
      texture: humanizeLabel(toSafeString(hair.texture), "soft straight"),
      length: humanizeLabel(toSafeString(hair.length), "medium")
    },
    eyes: toSafeString(eyes.color)
      ? {
          color: humanizeLabel(toSafeString(eyes.color), "brown"),
          confidence:
            toSafeString(eyes.confidence).toLowerCase() === "high"
              ? "high"
              : toSafeString(eyes.confidence).toLowerCase() === "low"
              ? "low"
              : "medium"
        }
      : undefined,
    skinTone: humanizeLabel(toSafeString(payload.skinTone), "neutral medium skin tone"),
    faceShape: humanizeLabel(toSafeString(payload.faceShape), "soft oval face"),
    distinguishing: safeDistinguishing(normalizeList(payload.distinguishing))
  };
}

function mapTotemFromPayload(payload: Record<string, unknown>): Partial<AnchorTotemSpec> {
  const visual = payload.visual && typeof payload.visual === "object" ? (payload.visual as Record<string, unknown>) : {};
  return {
    kind: normalizeTotemKind(toSafeString(payload.kind)),
    shortName: humanizeLabel(toSafeString(payload.shortName), "petit talisman"),
    visual: {
      primaryColor: humanizeLabel(toSafeString(visual.primaryColor), "warm beige"),
      secondaryColor: toSafeString(visual.secondaryColor) ? humanizeLabel(toSafeString(visual.secondaryColor), "cream") : undefined,
      shapeNotes: humanizeLabel(toSafeString(visual.shapeNotes), "compact handheld shape"),
      distinguishing: safeDistinguishing(normalizeList(visual.distinguishing))
    },
    usageRules: {
      subtle: true,
      notMainFocus: true,
      illustrationOnly: true,
      avoidPhotoreal: true
    }
  };
}

function mapParentCameoFromPayload(payload: Record<string, unknown>): Partial<ParentCameoSpec> {
  const placementRaw = Array.isArray(payload.placement) ? payload.placement : [];
  const placement = placementRaw
    .map((entry) => {
      const row = entry as Record<string, unknown>;
      const spreadIndex = Number(row.spreadIndex);
      const mode = normalizeParentCameoMode(row.mode);
      if (!Number.isFinite(spreadIndex) || mode === null) return null;
      return { spreadIndex: Math.min(12, Math.max(1, Math.trunc(spreadIndex))), mode };
    })
    .filter((entry): entry is { spreadIndex: number; mode: ParentCameoMode } => entry !== null)
    .slice(0, 2);
  return {
    enabled: true,
    style: normalizeParentCameoStyle(payload.style),
    frequency: normalizeParentCameoFrequency(payload.frequency),
    placement,
    visualNotes: sanitizeVisualNotes(payload.visualNotes)
  };
}

async function requestVisionJson(params: {
  apiKey: string;
  baseUrl: string;
  model: string;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  system: string;
  user: string;
  imageUrl: string;
}): Promise<Record<string, unknown> | null> {
  const response = await fetch(`${params.baseUrl}/v1/responses`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${params.apiKey}`
    },
    body: JSON.stringify({
      model: params.model,
      input: [
        { role: "system", content: [{ type: "input_text", text: params.system }] },
        {
          role: "user",
          content: [
            { type: "input_text", text: params.user },
            { type: "input_image", image_url: params.imageUrl }
          ]
        }
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: params.schemaName, strict: true, schema: params.jsonSchema }
      }
    })
  });
  if (!response.ok) return null;
  const payload = (await response.json()) as Record<string, unknown>;
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    const content = Array.isArray((item as Record<string, unknown>).content)
      ? ((item as Record<string, unknown>).content as Array<Record<string, unknown>>)
      : [];
    for (const chunk of content) {
      if (chunk.type === "json_schema" && chunk.json && typeof chunk.json === "object") return chunk.json as Record<string, unknown>;
      if (chunk.type === "json" && chunk.json && typeof chunk.json === "object") return chunk.json as Record<string, unknown>;
    }
  }
  return null;
}

function buildIdentitySpecDeterministic(params: {
  orderId: string;
  input: GenerationInputV1;
  photoRef?: string | null;
  photoHash: string;
}): CharacterIdentitySpec {
  const seedBase = `${params.orderId}:${params.input.child.name}:${params.input.child.age}:${params.photoHash}`;
  const profile = getUniverseVisualProfile(params.input.narrative.universeCategory);
  return {
    version: "v2",
    source: {
      photoHash: params.photoHash,
      photoRef: toSafeString(params.photoRef) || undefined,
      extractedAt: toIsoNow()
    },
    appearance: deriveIdentityAppearance({ seedBase, input: params.input }),
    styleLock: fallbackIdentityStyleLock(profile.paletteNotes),
    provider: {
      replicateSeed: stableHash(`${seedBase}:replicate`) % 900000000,
      replicateGuidance: 4.8,
      openaiNotes: "favor cinematic composition with clear emotional readability"
    }
  };
}

function buildTotemSpecDeterministic(params: {
  orderId: string;
  input: GenerationInputV1;
  photoRef?: string | null;
  photoHash: string;
}): AnchorTotemSpec {
  const seedBase = `${params.orderId}:${params.photoHash}:${params.input.anchors.comfortObject.name ?? ""}`;
  const sourceText = `${params.photoRef ?? ""} ${params.input.anchors.comfortObject.type ?? ""} ${params.input.anchors.pet.type ?? ""}`;
  const kind = deriveTotemKind(params.input, sourceText);
  return {
    version: "v2",
    source: {
      photoHash: params.photoHash,
      photoRef: toSafeString(params.photoRef) || undefined,
      extractedAt: toIsoNow()
    },
    kind,
    shortName: deriveTotemName(params.input, kind),
    visual: deriveTotemVisual(seedBase, kind),
    usageRules: {
      subtle: true,
      notMainFocus: true,
      illustrationOnly: true,
      avoidPhotoreal: true
    }
  };
}
export function isCharacterIdentitySpec(value: unknown): value is CharacterIdentitySpec {
  const candidate = value as CharacterIdentitySpec | null;
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    candidate.version === "v2" &&
    typeof candidate.source?.photoHash === "string" &&
    typeof candidate.appearance?.approximateAgeLook === "string" &&
    typeof candidate.appearance?.hair?.color === "string" &&
    typeof candidate.appearance?.hair?.texture === "string" &&
    typeof candidate.appearance?.hair?.length === "string" &&
    typeof candidate.appearance?.skinTone === "string" &&
    typeof candidate.appearance?.faceShape === "string" &&
    Array.isArray(candidate.appearance?.distinguishing) &&
    typeof candidate.appearance?.outfitHint === "string" &&
    typeof candidate.appearance?.silhouette === "string" &&
    typeof candidate.styleLock?.medium === "string" &&
    typeof candidate.styleLock?.realism === "string" &&
    Array.isArray(candidate.styleLock?.consistencyRules) &&
    typeof candidate.styleLock?.palette === "string" &&
    typeof candidate.styleLock?.renderingNotes === "string"
  );
}

function isLegacyCharacterIdentitySpec(value: unknown): value is LegacyCharacterIdentitySpec {
  const candidate = value as LegacyCharacterIdentitySpec | null;
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    candidate.version === "v2" &&
    typeof candidate.appearance?.ageLook === "string" &&
    typeof candidate.appearance?.hair === "string" &&
    typeof candidate.appearance?.eyes === "string" &&
    typeof candidate.appearance?.skinTone === "string" &&
    typeof candidate.appearance?.outfit === "string" &&
    typeof candidate.appearance?.silhouette === "string" &&
    typeof candidate.style?.baseStyle === "string"
  );
}

function migrateLegacyIdentitySpec(params: {
  value: LegacyCharacterIdentitySpec;
  fallbackPhotoHash: string;
  fallbackPhotoRef?: string | null;
}): CharacterIdentitySpec {
  return {
    version: "v2",
    source: {
      photoHash: params.fallbackPhotoHash,
      photoRef: toSafeString(params.fallbackPhotoRef) || undefined,
      extractedAt: toIsoNow()
    },
    appearance: {
      approximateAgeLook: params.value.appearance.ageLook,
      hair: { color: "brown", texture: humanizeLabel(params.value.appearance.hair, "soft"), length: "medium" },
      eyes: { color: humanizeLabel(params.value.appearance.eyes, "brown"), confidence: "medium" },
      skinTone: humanizeLabel(params.value.appearance.skinTone, "neutral medium skin tone"),
      faceShape: "soft oval face",
      distinguishing: [],
      outfitHint: params.value.appearance.outfit,
      silhouette: params.value.appearance.silhouette
    },
    styleLock: {
      medium: params.value.style.baseStyle,
      realism: "illustration, not photoreal",
      consistencyRules: ["Keep child features stable across spreads."],
      palette: params.value.style.palette,
      renderingNotes: params.value.style.renderingNotes
    },
    provider: {
      replicateSeed: params.value.provider.replicateSeed,
      replicateGuidance: params.value.provider.replicateGuidance,
      openaiNotes: params.value.provider.openaiNotes
    }
  };
}

function hasStrongEpilogueSignal(story: StoryOutput | null | undefined): boolean {
  const summaries = Array.isArray(story?.page_summaries) ? story.page_summaries : [];
  const tailText = summaries
    .filter((entry) => Number(entry.page) >= 12)
    .map((entry) => toSafeString(entry.short_summary).toLowerCase())
    .join(" ");
  if (!tailText) return false;
  return /(return|home|open|demain|avenir|retour|calme|continu|again|encore)/.test(tailText);
}

export function buildParentCameoPlan(params: {
  universeId?: string | null;
  story?: StoryOutput | null;
  frequency?: ParentCameoFrequency;
}): Array<{ spreadIndex: number; mode: ParentCameoMode }> {
  const hasEpilogue = hasStrongEpilogueSignal(params.story);
  const primary = hasEpilogue ? { spreadIndex: 12, mode: "EPILOGUE" as const } : { spreadIndex: 1, mode: "INTRO" as const };
  if ((params.frequency ?? "ONCE") !== "TWICE_MAX") {
    return [primary];
  }
  const secondary = primary.mode === "EPILOGUE"
    ? { spreadIndex: 1, mode: "INTRO" as const }
    : { spreadIndex: 12, mode: "EPILOGUE" as const };
  return [primary, secondary];
}

function buildParentCameoSpecDeterministic(params: {
  orderId: string;
  photoRef?: string | null;
  photoHash: string;
  story?: StoryOutput | null;
  enabled: boolean;
}): ParentCameoSpec {
  if (!params.enabled) {
    return {
      version: "v2",
      source: {
        photoHash: params.photoHash,
        photoRef: toSafeString(params.photoRef) || undefined,
        extractedAt: toIsoNow()
      },
      enabled: false,
      style: "SILHOUETTE",
      frequency: "ONCE",
      placement: [],
      visualNotes: []
    };
  }
  const seed = stableHash(`${params.orderId}:${params.photoHash}`);
  const style: ParentCameoStyle = seed % 5 === 0 ? "SOFT_ILLUSTRATED" : "SILHOUETTE";
  const frequency: ParentCameoFrequency = "ONCE";
  return {
    version: "v2",
    source: {
      photoHash: params.photoHash,
      photoRef: toSafeString(params.photoRef) || undefined,
      extractedAt: toIsoNow()
    },
    enabled: true,
    style,
    frequency,
    placement: buildParentCameoPlan({
      story: params.story,
      frequency
    }),
    visualNotes: safeDistinguishing([
      pickFromSet(`${params.photoHash}:cameo-note`, "note", ["short hair", "round glasses", "gentle posture"])
    ])
  };
}

export function isAnchorTotemSpec(value: unknown): value is AnchorTotemSpec {
  const candidate = value as AnchorTotemSpec | null;
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    candidate.version === "v2" &&
    typeof candidate.source?.photoHash === "string" &&
    typeof candidate.shortName === "string" &&
    typeof candidate.visual?.primaryColor === "string" &&
    typeof candidate.visual?.shapeNotes === "string" &&
    Array.isArray(candidate.visual?.distinguishing) &&
    candidate.usageRules?.subtle === true &&
    candidate.usageRules?.notMainFocus === true &&
    candidate.usageRules?.illustrationOnly === true &&
    candidate.usageRules?.avoidPhotoreal === true
  );
}

export function isAnchorTotemPlan(value: unknown): value is AnchorTotemPlan {
  const candidate = value as AnchorTotemPlan | null;
  if (!candidate || typeof candidate !== "object" || !Array.isArray(candidate.spreads)) return false;
  return candidate.spreads.every((entry) => {
    return typeof entry?.spreadIndex === "number" && entry.spreadIndex >= 1 && entry.spreadIndex <= 12 && normalizePlacement(entry.placement) !== null;
  });
}

export function readIdentitySpecFromMetadata(metadata: unknown): CharacterIdentitySpec | null {
  if (!metadata || typeof metadata !== "object") return null;
  const meta = metadata as Record<string, unknown>;
  const direct = meta.imageIdentitySpecV2;
  if (isCharacterIdentitySpec(direct)) return direct;
  if (isLegacyCharacterIdentitySpec(direct)) {
    const fallbackHash = toSafeString(meta.childPhotoHash) || hashSha256("legacy-child");
    return migrateLegacyIdentitySpec({
      value: direct,
      fallbackPhotoHash: fallbackHash,
      fallbackPhotoRef: toSafeString(meta.childPhotoRef) || undefined
    });
  }
  return null;
}

export function readTotemSpecFromMetadata(metadata: unknown): AnchorTotemSpec | null {
  if (!metadata || typeof metadata !== "object") return null;
  const direct = (metadata as Record<string, unknown>).anchorTotemSpecV2;
  if (isAnchorTotemSpec(direct)) return direct;
  return null;
}

export function readTotemPlanFromMetadata(metadata: unknown): AnchorTotemPlan | null {
  if (!metadata || typeof metadata !== "object") return null;
  const direct = (metadata as Record<string, unknown>).anchorTotemPlanV2;
  if (isAnchorTotemPlan(direct)) return direct;
  return null;
}

export function isParentCameoSpec(value: unknown): value is ParentCameoSpec {
  const candidate = value as ParentCameoSpec | null;
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    candidate.version === "v2" &&
    typeof candidate.source?.photoHash === "string" &&
    typeof candidate.enabled === "boolean" &&
    normalizeParentCameoStyle(candidate.style) === candidate.style &&
    normalizeParentCameoFrequency(candidate.frequency) === candidate.frequency &&
    Array.isArray(candidate.placement) &&
    Array.isArray(candidate.visualNotes)
  );
}

export function readParentCameoSpecFromMetadata(metadata: unknown): ParentCameoSpec | null {
  if (!metadata || typeof metadata !== "object") return null;
  const direct = (metadata as Record<string, unknown>).parentCameoSpecV2;
  if (isParentCameoSpec(direct)) return direct;
  return null;
}

export async function extractIdentityFromPhoto(params: {
  orderId: string;
  input: GenerationInputV1;
  photoRef?: string | null;
  photoHash?: string;
} & VisionOptions): Promise<CharacterIdentitySpec> {
  const photoHash = toSafeString(params.photoHash) || buildPhotoHash({ orderId: params.orderId, photoRef: params.photoRef, slot: "child" });
  const deterministic = buildIdentitySpecDeterministic({
    orderId: params.orderId,
    input: params.input,
    photoRef: params.photoRef,
    photoHash
  });
  const canUseVision = params.allowVisionExtraction === true && Boolean(toSafeString(params.photoRef)) && Boolean(toSafeString(params.openAiApiKey));
  if (!canUseVision) return deterministic;

  try {
    const payload = await requestVisionJson({
      apiKey: toSafeString(params.openAiApiKey),
      baseUrl: toSafeString(params.openAiBaseUrl) || "https://api.openai.com",
      model: toSafeString(params.openAiModel) || "gpt-4o-mini",
      schemaName: "identity_photo_spec_v2",
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: ["hair", "skinTone", "faceShape", "distinguishing"],
        properties: {
          hair: {
            type: "object",
            additionalProperties: false,
            required: ["color", "texture", "length"],
            properties: {
              color: { type: "string" },
              texture: { type: "string" },
              length: { type: "string" }
            }
          },
          eyes: {
            type: "object",
            additionalProperties: false,
            required: ["color", "confidence"],
            properties: {
              color: { type: "string" },
              confidence: { type: "string", enum: ["low", "medium", "high"] }
            }
          },
          skinTone: { type: "string" },
          faceShape: { type: "string" },
          distinguishing: { type: "array", items: { type: "string" } }
        }
      },
      system: "Extract safe visual descriptors for illustration consistency. Avoid ethnicity labels and sensitive inferences.",
      user: "Describe only visible illustration-safe features. Return strict JSON.",
      imageUrl: toSafeString(params.photoRef)
    });
    if (!payload) return deterministic;
    const appearancePatch = mapVisualIdentityFromPayload(payload);
    return {
      ...deterministic,
      appearance: {
        ...deterministic.appearance,
        ...appearancePatch,
        hair: {
          ...deterministic.appearance.hair,
          ...(appearancePatch.hair ?? {})
        }
      }
    };
  } catch {
    return deterministic;
  }
}

export async function extractTotemFromPhoto(params: {
  orderId: string;
  input: GenerationInputV1;
  photoRef?: string | null;
  photoHash?: string;
} & VisionOptions): Promise<AnchorTotemSpec> {
  const photoHash = toSafeString(params.photoHash) || buildPhotoHash({ orderId: params.orderId, photoRef: params.photoRef, slot: "anchor" });
  const deterministic = buildTotemSpecDeterministic({
    orderId: params.orderId,
    input: params.input,
    photoRef: params.photoRef,
    photoHash
  });
  const canUseVision = params.allowVisionExtraction === true && Boolean(toSafeString(params.photoRef)) && Boolean(toSafeString(params.openAiApiKey));
  if (!canUseVision) return deterministic;

  try {
    const payload = await requestVisionJson({
      apiKey: toSafeString(params.openAiApiKey),
      baseUrl: toSafeString(params.openAiBaseUrl) || "https://api.openai.com",
      model: toSafeString(params.openAiModel) || "gpt-4o-mini",
      schemaName: "anchor_totem_spec_v2",
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "shortName", "visual"],
        properties: {
          kind: { type: "string", enum: ["plush", "animal", "object", "blanket", "unknown"] },
          shortName: { type: "string" },
          visual: {
            type: "object",
            additionalProperties: false,
            required: ["primaryColor", "shapeNotes", "distinguishing"],
            properties: {
              primaryColor: { type: "string" },
              secondaryColor: { type: "string" },
              shapeNotes: { type: "string" },
              distinguishing: { type: "array", items: { type: "string" } }
            }
          }
        }
      },
      system: "Extract only object-level visual cues for a recurring children's illustration totem.",
      user: "Return strict JSON with object type and visible features only.",
      imageUrl: toSafeString(params.photoRef)
    });
    if (!payload) return deterministic;
    const mapped = mapTotemFromPayload(payload);
    return {
      ...deterministic,
      ...mapped,
      visual: {
        ...deterministic.visual,
        ...(mapped.visual ?? {})
      },
      usageRules: {
        subtle: true,
        notMainFocus: true,
        illustrationOnly: true,
        avoidPhotoreal: true
      }
    };
  } catch {
    return deterministic;
  }
}

export async function extractParentCameoFromPhoto(params: {
  orderId: string;
  photoRef?: string | null;
  photoHash?: string;
  story?: StoryOutput | null;
} & VisionOptions): Promise<ParentCameoSpec> {
  const photoHash = toSafeString(params.photoHash) || buildPhotoHash({
    orderId: params.orderId,
    photoRef: params.photoRef,
    slot: "parent"
  });
  const hasParentPhoto = Boolean(toSafeString(params.photoRef));
  const deterministic = buildParentCameoSpecDeterministic({
    orderId: params.orderId,
    photoRef: params.photoRef,
    photoHash,
    story: params.story,
    enabled: hasParentPhoto
  });
  if (!hasParentPhoto) return deterministic;

  const canUseVision = params.allowVisionExtraction === true && Boolean(toSafeString(params.openAiApiKey));
  if (!canUseVision) return deterministic;

  try {
    const payload = await requestVisionJson({
      apiKey: toSafeString(params.openAiApiKey),
      baseUrl: toSafeString(params.openAiBaseUrl) || "https://api.openai.com",
      model: toSafeString(params.openAiModel) || "gpt-4o-mini",
      schemaName: "parent_cameo_spec_v2",
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: ["style", "frequency", "visualNotes"],
        properties: {
          style: { type: "string", enum: ["SILHOUETTE", "SOFT_ILLUSTRATED"] },
          frequency: { type: "string", enum: ["ONCE", "TWICE_MAX"] },
          visualNotes: { type: "array", items: { type: "string" }, maxItems: 3 }
        }
      },
      system:
        "Extract minimal cameo guidance for a background parent figure in a children's illustration. No identity claims. No sensitive trait inference.",
      user:
        "Return strict JSON. Neutral visual notes only (0 to 3). Keep cameo subtle and non-photoreal.",
      imageUrl: toSafeString(params.photoRef)
    });
    if (!payload) return deterministic;
    const mapped = mapParentCameoFromPayload(payload);
    const frequency = mapped.frequency ?? "ONCE";
    return {
      ...deterministic,
      enabled: true,
      style: mapped.style ?? deterministic.style,
      frequency,
      visualNotes: (mapped.visualNotes ?? deterministic.visualNotes).slice(0, 3),
      placement: buildParentCameoPlan({
        story: params.story,
        frequency
      }).slice(0, 2)
    };
  } catch {
    return deterministic;
  }
}

export function buildAnchorTotemPlan(params: { orderId: string; totemSpec: AnchorTotemSpec }): AnchorTotemPlan {
  const seed = stableHash(`${params.orderId}:${params.totemSpec.source.photoHash}:${params.totemSpec.shortName}`);
  const picks = [1 + (seed % 2), 6 + (Math.floor(seed / 5) % 3), 9 + (Math.floor(seed / 11) % 3), 12];
  const unique = Array.from(new Set(picks)).sort((a, b) => a - b);
  while (unique.length < 3) {
    const candidate = 1 + ((seed + unique.length * 7) % 12);
    if (!unique.includes(candidate)) unique.push(candidate);
  }
  const placements: AnchorTotemPlacement[] = ["HAND", "BAG", "BACKGROUND", "EPILOGUE_GLIMPSE"];
  return {
    spreads: unique.slice(0, 4).sort((a, b) => a - b).map((spreadIndex, idx) => ({ spreadIndex, placement: placements[idx] ?? "BACKGROUND" }))
  };
}

export function resolveCharacterIdentitySpec(params: {
  orderId: string;
  input: GenerationInputV1;
  existingSpec?: CharacterIdentitySpec | null;
  childPhotoRef?: string | null;
  childPhotoHash?: string | null;
}): { spec: CharacterIdentitySpec; reused: boolean; childPhotoHash: string } {
  const childPhotoHash =
    toSafeString(params.childPhotoHash) ||
    buildPhotoHash({ orderId: params.orderId, photoRef: params.childPhotoRef, slot: "child" });
  if (params.existingSpec && isCharacterIdentitySpec(params.existingSpec) && params.existingSpec.source.photoHash === childPhotoHash) {
    return { spec: params.existingSpec, reused: true, childPhotoHash };
  }
  return {
    reused: false,
    childPhotoHash,
    spec: buildIdentitySpecDeterministic({
      orderId: params.orderId,
      input: params.input,
      photoRef: params.childPhotoRef,
      photoHash: childPhotoHash
    })
  };
}

export async function resolveImageReferenceSpecs(params: {
  orderId: string;
  input: GenerationInputV1;
  story?: StoryOutput | null;
  metadata?: unknown;
  childPhotoRef?: string | null;
  anchorPhotoRef?: string | null;
  parentPhotoRef?: string | null;
} & VisionOptions): Promise<ResolveImageReferenceSpecsResult> {
  const baseMetadata = params.metadata && typeof params.metadata === "object" ? ({ ...(params.metadata as Record<string, unknown>) } as Record<string, unknown>) : {};
  const childPhotoHash = buildPhotoHash({ orderId: params.orderId, photoRef: params.childPhotoRef, slot: "child" });
  const anchorPhotoHash = buildPhotoHash({ orderId: params.orderId, photoRef: params.anchorPhotoRef, slot: "anchor" });
  const parentPhotoHash = buildPhotoHash({ orderId: params.orderId, photoRef: params.parentPhotoRef, slot: "parent" });
  const existingIdentity = readIdentitySpecFromMetadata(baseMetadata);
  const existingTotem = readTotemSpecFromMetadata(baseMetadata);
  const existingPlan = readTotemPlanFromMetadata(baseMetadata);
  const existingParentCameo = readParentCameoSpecFromMetadata(baseMetadata);

  const identitySpec = !existingIdentity || existingIdentity.source.photoHash !== childPhotoHash
    ? await extractIdentityFromPhoto({
        orderId: params.orderId,
        input: params.input,
        photoRef: params.childPhotoRef,
        photoHash: childPhotoHash,
        allowVisionExtraction: params.allowVisionExtraction,
        openAiApiKey: params.openAiApiKey,
        openAiBaseUrl: params.openAiBaseUrl,
        openAiModel: params.openAiModel
      })
    : existingIdentity;

  const totemSpec = !existingTotem || existingTotem.source.photoHash !== anchorPhotoHash
    ? await extractTotemFromPhoto({
        orderId: params.orderId,
        input: params.input,
        photoRef: params.anchorPhotoRef,
        photoHash: anchorPhotoHash,
        allowVisionExtraction: params.allowVisionExtraction,
        openAiApiKey: params.openAiApiKey,
        openAiBaseUrl: params.openAiBaseUrl,
        openAiModel: params.openAiModel
      })
    : existingTotem;

  const totemPlan = existingPlan && isAnchorTotemPlan(existingPlan)
    ? existingPlan
    : buildAnchorTotemPlan({ orderId: params.orderId, totemSpec });

  const parentCameoSpec =
    existingParentCameo && existingParentCameo.source.photoHash === parentPhotoHash
      ? existingParentCameo
      : await extractParentCameoFromPhoto({
          orderId: params.orderId,
          photoRef: params.parentPhotoRef,
          photoHash: parentPhotoHash,
          story: params.story,
          allowVisionExtraction: params.allowVisionExtraction,
          openAiApiKey: params.openAiApiKey,
          openAiBaseUrl: params.openAiBaseUrl,
          openAiModel: params.openAiModel
        });

  const metadata: Record<string, unknown> = {
    ...baseMetadata,
    imageIdentitySpecV2: identitySpec,
    anchorTotemSpecV2: totemSpec,
    anchorTotemPlanV2: totemPlan,
    parentCameoSpecV2: parentCameoSpec,
    childPhotoHash,
    anchorPhotoHash,
    parentPhotoHash,
    childPhotoRef: toSafeString(params.childPhotoRef) || undefined,
    anchorPhotoRef: toSafeString(params.anchorPhotoRef) || undefined,
    parentPhotoRef: toSafeString(params.parentPhotoRef) || undefined
  };

  const updated =
    !existingIdentity ||
    existingIdentity.source.photoHash !== childPhotoHash ||
    !existingTotem ||
    existingTotem.source.photoHash !== anchorPhotoHash ||
    !existingPlan ||
    !existingParentCameo ||
    existingParentCameo.source.photoHash !== parentPhotoHash;

  return {
    identitySpec,
    totemSpec,
    totemPlan,
    parentCameoSpec,
    childPhotoHash,
    anchorPhotoHash,
    parentPhotoHash,
    metadata,
    updated
  };
}
function defaultEmotionForBeat(beat: string, pace: "CALM" | "INTENSE"): string {
  const lowered = beat.toLowerCase();
  if (lowered.includes("failed") || lowered.includes("doubt")) return "hesitation mixed with courage";
  if (lowered.includes("climax")) return "focused courage under pressure";
  if (lowered.includes("resolution")) return "calm confidence with lingering humility";
  return pace === "INTENSE" ? "urgent determination with controlled tension" : "curiosity and quiet wonder";
}

function defaultActionForSpread(params: { spreadIndex: number; beat: string; challengeLabel: string }): string {
  const beat = params.beat.toLowerCase();
  if (beat.includes("failed") || beat.includes("doubt")) {
    return `the hero pauses, nearly gives up, then studies ${params.challengeLabel} carefully`;
  }
  if (beat.includes("decision")) {
    return `the hero chooses a deliberate next step against ${params.challengeLabel}`;
  }
  if (beat.includes("climax")) {
    return `the hero acts with resolve while facing ${params.challengeLabel}`;
  }
  if (beat.includes("resolution")) {
    return "the hero keeps moving forward with a calmer posture";
  }
  return params.spreadIndex <= 2
    ? "the hero explores and listens to the world"
    : `the hero moves through ${params.challengeLabel} with steady intent`;
}

function symbolUsageToCue(usage: SymbolUsage | undefined): string {
  if (usage === "INTRO") return "early quiet introduction";
  if (usage === "DOUBT") return "during doubt";
  if (usage === "SHIFT") return "during the inner shift";
  if (usage === "CLIMAX") return "at the hardest turn";
  if (usage === "EPILOGUE") return "in the closing callback";
  return "subtle recurring cue";
}

export function buildSpreadSceneryDirectives(params: {
  input: GenerationInputV1;
  story: StoryOutput;
  totemSpec?: AnchorTotemSpec | null;
  totemPlan?: AnchorTotemPlan | null;
  parentCameoSpec?: ParentCameoSpec | null;
}): SpreadSceneryDirective[] {
  const universeProfile = getUniverseVisualProfile(params.input.narrative.universeCategory);
  const symbol = generateCentralSymbol({
    universeId: params.input.narrative.universeCategory,
    challengeId: params.input.fear.toSolve,
    passions: [params.input.passions.p1, params.input.passions.p2],
    age: params.input.child.age,
    locale: params.input.languages.primary
  });
  const appearanceByPage = new Map(symbol.appearances.map((entry) => [safePage(entry.page), entry.usage]));
  const outline = getStrictOutline24(params.input.book.climaxPagesCount, symbol);
  const summaryByPage = new Map((params.story.page_summaries ?? []).map((summary) => [safePage(summary.page), summary.short_summary]));
  const challengeLabel = humanizeLabel(params.input.fear.toSolve, "the unknown challenge");
  const totemBySpread = new Map<number, AnchorTotemPlacement>();
  for (const entry of params.totemPlan?.spreads ?? []) {
    if (entry.spreadIndex >= 1 && entry.spreadIndex <= 12) totemBySpread.set(entry.spreadIndex, entry.placement);
  }
  const cameoBySpread = new Map<number, ParentCameoMode>();
  if (params.parentCameoSpec?.enabled) {
    for (const entry of params.parentCameoSpec.placement ?? []) {
      if ((entry.spreadIndex === 1 || entry.spreadIndex === 12) && (entry.mode === "INTRO" || entry.mode === "EPILOGUE")) {
        cameoBySpread.set(entry.spreadIndex, entry.mode);
      }
    }
  }

  const directives: SpreadSceneryDirective[] = [];
  for (let spreadIndex = 1; spreadIndex <= 12; spreadIndex += 1) {
    const left = spreadIndex * 2 - 1;
    const right = spreadIndex * 2;
    const leftEntry = outline[left - 1];
    const rightEntry = outline[right - 1];
    const pace = leftEntry?.pace === "INTENSE" || rightEntry?.pace === "INTENSE" ? "INTENSE" : "CALM";
    const beat = humanizeBeat(rightEntry?.narrativeBeat ?? leftEntry?.narrativeBeat ?? "EXPLORATION");
    const summaryText = [summaryByPage.get(left), summaryByPage.get(right)].filter(Boolean).join(" ").trim();
    const action = summaryText.length > 0
      ? humanizeLabel(summaryText, defaultActionForSpread({ spreadIndex, beat, challengeLabel }))
      : defaultActionForSpread({ spreadIndex, beat, challengeLabel });
    const usage = appearanceByPage.get(left) ?? appearanceByPage.get(right);
    const composition =
      pace === "CALM"
        ? spreadIndex % 3 === 0
          ? "medium"
          : "wide"
        : spreadIndex % 2 === 0
        ? "close"
        : "medium";
    const placement = totemBySpread.get(spreadIndex);
    const cameoMode = cameoBySpread.get(spreadIndex);
    directives.push({
      spreadIndex,
      pages: [left, right],
      beat,
      pace,
      emotion: defaultEmotionForBeat(beat, pace),
      action,
      universeVisual: universeProfile.paletteNotes,
      symbol: { name: symbol.symbolName, subtle: true, usage },
      totem:
        params.totemSpec && placement
          ? { shortName: params.totemSpec.shortName, placement, subtle: true }
          : undefined,
      parentCameo:
        params.parentCameoSpec?.enabled && cameoMode
          ? {
              style: params.parentCameoSpec.style,
              mode: cameoMode,
              visualNotes: params.parentCameoSpec.visualNotes,
              subtle: true
            }
          : undefined,
      composition,
      lighting: pace === "CALM" ? universeProfile.calm.lighting : universeProfile.intense.lighting,
      contrast: pace === "CALM" ? universeProfile.calm.contrast : universeProfile.intense.contrast
    });
  }
  return directives;
}

function isReplicateProvider(provider: ProviderName): boolean {
  return provider.toLowerCase().includes("replicate");
}

function promptModeLabel(mode: "IDENTITY" | "SCENERY"): string {
  return mode === "IDENTITY" ? "character-consistency focus" : "environment-story focus";
}

function enforceNoRawEnums(text: string): string {
  return text.replace(RAW_ENUM_TOKEN, (token) => humanizeLabel(token, "gentle"));
}

export function containsRawEnumToken(text: string): boolean {
  return RAW_ENUM_TOKEN.test(text);
}

function symbolSentence(directive: SpreadSceneryDirective): string {
  if (!directive.symbol.usage) return "Keep the central symbol discreet and non-magical in effect.";
  return `Show ${directive.symbol.name} subtly (${symbolUsageToCue(directive.symbol.usage)}). It never resolves the conflict on its own.`;
}

function totemSentence(directive: SpreadSceneryDirective): string {
  if (!directive.totem) return "Do not force the totem if the composition does not need it.";
  return `Include ${directive.totem.shortName} subtly ${placementToHuman(directive.totem.placement)}; it stays secondary.`;
}

function parentCameoSentence(directive: SpreadSceneryDirective): string {
  if (!directive.parentCameo) return "No parent cameo in this spread.";
  const notes =
    directive.parentCameo.visualNotes.length > 0
      ? ` Neutral cues: ${directive.parentCameo.visualNotes.join(", ")}.`
      : "";
  if (directive.parentCameo.style === "SOFT_ILLUSTRATED") {
    return `A parent figure appears as a soft illustrated background cameo, not the focus.${notes}`;
  }
  return `A parent figure appears as a soft silhouette in the background, not the focus.${notes}`;
}

function composeIdentityAnchor(spec: CharacterIdentitySpec): string {
  const eyes = spec.appearance.eyes?.color ? `${spec.appearance.eyes.color} eyes` : "";
  return [
    spec.appearance.approximateAgeLook,
    `${spec.appearance.hair.color} ${spec.appearance.hair.texture} hair, ${spec.appearance.hair.length}`,
    eyes,
    spec.appearance.skinTone,
    spec.appearance.outfitHint,
    spec.appearance.silhouette
  ]
    .map((part) => toSafeString(part))
    .filter(Boolean)
    .join(", ");
}

function compactNarrativeCue(value: string | null | undefined, maxChars: number): string {
  const normalized = toSafeString(value)
    .replace(/\r\n/g, "\n")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/["“”]/g, "")
    .trim();
  if (!normalized) return "";
  if (normalized.length <= maxChars) return normalized;
  const head = normalized.slice(0, Math.max(0, maxChars - 1)).trimEnd();
  const boundary = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  const cut = boundary >= Math.floor(head.length * 0.55) ? head.slice(0, boundary + 1).trimEnd() : head;
  return `${cut}\u2026`;
}

function narrativeCueSentence(params: {
  storyText?: string | null;
  sceneDescription?: string | null;
  actionHint?: string | null;
}): string {
  const parts = [
    compactNarrativeCue(params.sceneDescription, 140),
    compactNarrativeCue(params.actionHint, 120),
    compactNarrativeCue(params.storyText, 220)
  ].filter(Boolean);
  if (!parts.length) return "Follow the page narrative cue faithfully; keep the same concrete action and emotion.";
  return `Narrative cue for this page: ${parts.join(" | ")}. Keep the illustration faithful to this moment.`;
}

function canonicalDirectiveCueSentence(directive: CanonicalImageDirective): string {
  const subject = compactNarrativeCue(directive.subject, 120);
  const setting = compactNarrativeCue(directive.setting, 140);
  const action = compactNarrativeCue(directive.visible_action, 140);
  const emotion = compactNarrativeCue(directive.visible_emotion, 100);
  return `Canonical spread directive: setting ${setting}; subject ${subject}; action ${action}; visible emotion ${emotion}.`;
}

function canonicalDirectivePropsSentence(directive: CanonicalImageDirective): string {
  if (!directive.required_props.length) return "No extra must-include prop beyond story continuity.";
  return `Must include these visible props: ${directive.required_props.join(", ")}.`;
}

function canonicalDirectiveStyleSentence(directive: CanonicalImageDirective): string {
  const continuity = [
    toSafeString(directive.continuity.hero_markers),
    toSafeString(directive.continuity.recurring_object)
      ? `Recurring object: ${directive.continuity.recurring_object}.`
      : ""
  ]
    .filter(Boolean)
    .join(" ");
  return [
    `Composition constraint: ${directive.composition}.`,
    `Lighting constraint: ${directive.lighting}.`,
    directive.palette_words.length
      ? `Palette words: ${directive.palette_words.join(", ")}.`
      : "",
    continuity ? `Continuity lock: ${continuity}` : ""
  ]
    .filter(Boolean)
    .join(" ");
}

function canonicalDirectiveAvoidSentence(directive: CanonicalImageDirective): string {
  if (!directive.avoid.length) return "";
  return `Avoid universe drift tokens and mismatched motifs: ${directive.avoid.join(", ")}.`;
}

function companionPresenceSentence(params: {
  companionName?: string | null;
  comfortObjectName?: string | null;
  petName?: string | null;
  parentName?: string | null;
  includeCompanion?: boolean;
}): string {
  const companionName = toSafeString(params.companionName);
  const comfortObjectName = toSafeString(params.comfortObjectName);
  const petName = toSafeString(params.petName);
  const parentName = toSafeString(params.parentName);
  const companionLabels = [companionName, comfortObjectName, petName].filter(Boolean);
  const parentLabel = parentName || "the parent";

  if (params.includeCompanion && companionLabels.length) {
    return `Show ${companionLabels.join(" / ")} with the child in this spread (visible and supportive, not off-screen).`;
  }
  if (params.includeCompanion) {
    return "Avoid a solo composition: include a visible supportive companion cue with the child.";
  }
  if (companionLabels.length) {
    return `Prefer at least one relational cue (${companionLabels.join(" / ")}) when composition allows; avoid repeated solo-only framing across the book.`;
  }
  return `If the page cue implies caregiver presence, include ${parentLabel} as a gentle background figure rather than leaving the child isolated.`;
}

function seriesStyleLockSentence(identitySpec: CharacterIdentitySpec): string {
  const medium = toSafeString(identitySpec.styleLock.medium);
  const realism = toSafeString(identitySpec.styleLock.realism);
  const palette = toSafeString(identitySpec.styleLock.palette);
  const renderingNotes = toSafeString(identitySpec.styleLock.renderingNotes);
  const rules = Array.isArray(identitySpec.styleLock.consistencyRules)
    ? identitySpec.styleLock.consistencyRules
        .map((rule) => toSafeString(rule))
        .filter(Boolean)
        .slice(0, 4)
    : [];
  return [
    "Series style lock across the whole book: keep one premium art direction on every spread, with no style reset.",
    medium ? `Medium: ${medium}.` : "",
    realism ? `Realism level: ${realism}.` : "",
    palette ? `Keep the same palette family (${palette}); vary scene accents only.` : "",
    renderingNotes ? `Rendering notes: ${renderingNotes}.` : "",
    rules.length ? `Consistency rules: ${rules.join(" ")}` : "",
    "Maintain stable brushwork, color grading, and character design continuity page to page."
  ]
    .filter(Boolean)
    .join(" ");
}

export function buildSceneryPrompt(params: {
  provider: ProviderName;
  mode: "IDENTITY" | "SCENERY";
  identitySpec: CharacterIdentitySpec;
  directive: SpreadSceneryDirective;
  imageDirective?: CanonicalImageDirective | null;
  visualCoherence?: VisualCoherence | null;
  universeProfile: UniverseVisualProfile;
  childName?: string | null;
  storyText?: string | null;
  sceneDescription?: string | null;
  actionHint?: string | null;
  companionName?: string | null;
  comfortObjectName?: string | null;
  petName?: string | null;
  parentName?: string | null;
  includeCompanion?: boolean;
}): ProviderPromptPackage {
  const childName = toSafeString(params.childName) || "the child hero";
  const identityAnchor = composeIdentityAnchor(params.identitySpec);
  const sharedStyle = [
    params.universeProfile.baseStyle,
    `series palette anchor: ${params.identitySpec.styleLock.palette}`,
    params.identitySpec.styleLock.renderingNotes
  ]
    .map((part) => toSafeString(part))
    .filter(Boolean)
    .join("; ");
  const mood = `${params.directive.beat}, ${params.directive.emotion}, ${params.directive.action}.`;
  const sceneCore = `${sharedStyle} ${mood} composition ${params.directive.composition}, lighting ${params.directive.lighting}, ${params.directive.contrast}.`;
  const seriesStyleLockLine = seriesStyleLockSentence(params.identitySpec);
  const universeAccentLine = `Universe accents for this spread: ${params.directive.universeVisual}. Treat these as scene accents only, never a full style or palette reset.`;
  const colorBalanceLine =
    "Color direction: cooler blue/teal balance, stronger RGB contrast, neutral whites, avoid orange/amber/sepia wash.";
  const modeLine = promptModeLabel(params.mode);
  const symbolLine = symbolSentence(params.directive);
  const totemLine = totemSentence(params.directive);
  const parentCameoLine = parentCameoSentence(params.directive);
  const cueLine = params.imageDirective
    ? canonicalDirectiveCueSentence(params.imageDirective)
    : narrativeCueSentence({
        storyText: params.storyText,
        sceneDescription: params.sceneDescription,
        actionHint: params.actionHint
      });
  const directivePropsLine = params.imageDirective
    ? canonicalDirectivePropsSentence(params.imageDirective)
    : "";
  const directiveStyleLine = params.imageDirective
    ? canonicalDirectiveStyleSentence(params.imageDirective)
    : "";
  const directiveAvoidLine = params.imageDirective
    ? canonicalDirectiveAvoidSentence(params.imageDirective)
    : "";
  const companionLine = companionPresenceSentence({
    companionName: params.companionName,
    comfortObjectName: params.comfortObjectName,
    petName: params.petName,
    parentName: params.parentName,
    includeCompanion: params.includeCompanion
  });
  const visualCoherence =
    params.visualCoherence ??
    buildVisualCoherence({
      orderId: childName,
      ageMode: params.mode === "IDENTITY" ? "ACTION" : "COCON",
      universeCategory: "FOREST",
      narrativeArchetype: "tiny_explorer",
      heroName: childName,
      heroAuraColor: params.imageDirective?.continuity.hero_markers ?? params.identitySpec.styleLock.palette,
      heroMagicSymbol: params.imageDirective?.continuity.recurring_object ?? params.directive.symbol.name,
      story: {
        age_mode: params.mode === "IDENTITY" ? "ACTION" : "COCON",
        universe_category: "FOREST",
        narrative_archetype: "tiny_explorer",
        hero: {
          name: childName,
          aura_color: params.identitySpec.styleLock.palette,
          magic_symbol: params.directive.symbol.name
        },
        image_directives: params.imageDirective ? [params.imageDirective] : []
      }
    });
  const providerSeed =
    params.mode === "IDENTITY"
      ? visualCoherence.seed_base
      : visualCoherence.seed_base + params.directive.spreadIndex;

  if (isReplicateProvider(params.provider)) {
    const replicatePromptBody = enforceNoRawEnums(
      [
        "full-page children's book illustration",
        "painterly, non-photoreal",
        `${childName}, ${identityAnchor}`,
        `${modeLine}`,
        `spread ${params.directive.spreadIndex}`,
        `camera ${params.directive.composition}`,
        `lighting ${params.directive.lighting}`,
        `contrast ${params.directive.contrast}`,
        seriesStyleLockLine,
        universeAccentLine,
        colorBalanceLine,
        `emotion ${params.directive.emotion}`,
        cueLine,
        directivePropsLine,
        directiveStyleLine,
        companionLine,
        symbolLine,
        totemLine,
        parentCameoLine,
        directiveAvoidLine,
        "no text"
      ].join(", ")
    );
    const replicatePrompt = ensurePromptCoherence({
      promptBody: replicatePromptBody,
      visualCoherence,
      beatTag: params.directive.beat,
      requireHeroConsistency: params.mode !== "IDENTITY",
      requireDirective: params.mode !== "IDENTITY" && Boolean(params.imageDirective)
    });
    return {
      prompt: replicatePrompt,
      negativePrompt:
        [
          "text, letters, watermark, logo, photorealistic, extra fingers, distorted face, gore, orange cast, amber wash, sepia filter, monochrome warm tint",
          params.imageDirective?.avoid.join(", ")
        ]
          .filter(Boolean)
          .join(", "),
      params: {
        seed: providerSeed,
        guidanceScale: params.identitySpec.provider.replicateGuidance ?? 4.8
      }
    };
  }

  const openAiPromptBody = enforceNoRawEnums(
    [
      "Full-page illustration for a premium children's storybook.",
      sceneCore,
      `${childName} must remain visually consistent: ${identityAnchor}.`,
      seriesStyleLockLine,
      `Primary intent: ${modeLine}.`,
      universeAccentLine,
      cueLine,
      directivePropsLine,
      directiveStyleLine,
      companionLine,
      symbolLine,
      totemLine,
      parentCameoLine,
      directiveAvoidLine,
      colorBalanceLine,
      "Epic but gentle atmosphere, luminous within shadow.",
      "No text, no letters, no logos, no watermark, no photorealism."
    ].join(" ")
  );
  const openAiPrompt = ensurePromptCoherence({
    promptBody: openAiPromptBody,
    visualCoherence,
    beatTag: params.directive.beat,
    requireHeroConsistency: params.mode !== "IDENTITY",
    requireDirective: params.mode !== "IDENTITY" && Boolean(params.imageDirective)
  });
  return {
    prompt: openAiPrompt,
    params: {
      seed: providerSeed
    }
  };
}

export function selectPendingSpreadPages<T extends { page: number }>(
  pages: T[],
  existing: Array<{ page?: number | null; status?: ImageStatus | string | null; url?: string | null }>
): T[] {
  const done = new Set<number>();
  for (const item of existing) {
    const page = Number(item?.page);
    const status = toSafeString(item?.status).toUpperCase();
    const url = toSafeString(item?.url);
    if (!Number.isInteger(page) || !url) continue;
    if (status === "OK" || status === "FALLBACK") done.add(page);
  }
  return pages.filter((page) => !done.has(page.page));
}
