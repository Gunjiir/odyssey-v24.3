import { env } from "../../infra/env.js";
import { createLLMProvider, LLMProvider } from "../../providers/llm/factory.js";
import { GenerationInputV1 } from "./generationInput.js";
import { buildStoryPrompt } from "./promptBuilder.js";
import {
  applyV3QualityFloor,
  createStoryOutputSchema,
  detectStoryShape,
  joinSceneBlocks,
  stripCompatMirrorsFromV3Candidate,
  StoryOutput,
  storyOutputV3Schema,
  splitTextIntoSceneBlocks,
  syncCompatTextIntoScenes,
  withCompatMirrorsV3
} from "./storyOutput.schema.js";
import { storySceneSchema, storySceneSummarySchema } from "./storyOutputV3.schema.js";
import { normalizeStoryOutput } from "./normalizeStoryOutput.js";
import {
  buildCanonicalImageDirective,
  createImageDirectiveContextFromInput,
  partialImageDirectiveSchema,
  preserveVisualDirectiveLocks,
  validateImageDirectives,
  type CanonicalImageDirective
} from "./imageDirectives.js";
import { buildVisualCoherence } from "./visualCoherence.js";
import { assertNoForbiddenTerms } from "../safety/promptSanitizer.js";
import { buildVariationPack, formatVariationBlock, type VariationPack } from "../variation/variationPack.js";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  hasEnglishLeak,
  hasMetaLeak,
  sanitizeNarrativeText
} from "../story/sanitize/sanitizePageText.js";
import {
  buildFallbackStoryTitle,
  resolveStoryTitle
} from "../story/title.js";
import {
  ageProfile,
  countWords,
  normalizeRepeatedFearLabel,
  normalizeRepeatedPassionLabels,
  validateStoryEngineV2
} from "./storyEngineV2.js";

const STORY_GENERATION_DEBUG_KEY = "__odysseyStoryGenerationDebug";
const STORY_WARNINGS_KEY = "__odysseyStoryWarnings";
const STORY_DEBUG_RAW_TEXT_MAX_CHARS = 120_000;
const STORY_DEBUG_JSON_PREVIEW_MAX_CHARS = 80_000;
const STORY_MUST_INCLUDE_TOKENS = [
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
] as const;
type StoryMustIncludeToken = (typeof STORY_MUST_INCLUDE_TOKENS)[number];
const STORY_MUST_INCLUDE_TOKEN_SET = new Set<string>(STORY_MUST_INCLUDE_TOKENS);

const MUST_INCLUDE_KEYWORDS = {
  hero: ["hero", "heros", "heroe", "child", "kid", "enfant", "protagoniste"],
  comfortObject: ["doudou", "peluche", "plush", "teddy", "blanket", "couverture", "oreiller", "pillow"],
  pet: ["pet", "animal", "chien", "chat", "dog", "cat", "lapin", "rabbit"],
  companion: ["compagnon", "companion", "ally", "ami", "amie", "friend"],
  magicalTool: ["lanterne", "lantern", "boussole", "compass", "carte", "map", "cle", "key", "baguette", "wand"],
  auraGlow: ["aura", "halo", "glow", "lumiere", "light", "lumineux"],
  magicSymbol: ["symbole", "symbol", "rune", "sigil", "spirale", "spiral", "etoile", "star", "phare"],
  fearCue: [
    "peur",
    "fear",
    "ombre",
    "shadow",
    "tempete",
    "storm",
    "orage",
    "thunder",
    "requin",
    "shark",
    "nuit",
    "dark"
  ],
  finalBadge: ["badge", "medaille", "medal", "couronne", "crown", "tresor", "treasure", "gemme", "gem"],
  parentRefuge: ["maman", "papa", "parent", "mom", "dad", "refuge", "reassure", "calme", "respire"],
  universeFeature: [
    "grotte",
    "cave",
    "foret",
    "forest",
    "rivage",
    "beach",
    "mer",
    "ocean",
    "recif",
    "reef",
    "ile",
    "island",
    "vaisseau",
    "ship",
    "montagne",
    "mountain",
    "chateau",
    "castle"
  ]
} as const;

export type StoryGenerationDebugSnapshot = {
  provider: string;
  model: string;
  structuredOutputs: boolean;
  attempt: number;
  prompt: {
    version: string;
    mode: string;
    hash: string;
    charLen: number;
  };
  rawText: string | null;
  parsedJsonPreview: string | null;
  error: {
    name?: string;
    code?: string;
    message: string;
    kind: "parse" | "schema" | "llm" | "other";
    issues?: Array<{ path: string; message: string }>;
  } | null;
  capturedAt: string;
};

export type StoryLlmCallEvent = {
  phase: "start" | "success" | "error";
  stage:
    | "plan"
    | "write_1_4"
    | "write_5_8"
    | "write_9_12"
    | "density_repair"
    | "boundary_repair"
    | "draft"
    | "part2"
    | "repair";
  provider: "openai_structured" | "generic_llm";
  requestId: string;
  attempt: number;
  timeoutMs: number;
  durationMs?: number;
  errorCode?: string;
  errorMessage?: string;
  orderId?: string;
  runId?: string;
};

export type StoryWarningItem = {
  stage:
    | "plan"
    | "write_1_4"
    | "write_5_8"
    | "write_9_12"
    | "boundary_repair"
    | "final_validation";
  code: string;
  message: string;
  spread?: number;
};

export function buildNarrativeCalibrationBlockForStage(
  stage: "plan" | "write" | "boundary_repair"
): string {
  if (stage === "plan") return "";
  return [
    "AGING PRIORITY RULES (MANDATORY)",
    "",
    "Use CHILD_AGE and AGE_MODE to determine language density.",
    "",
    "Age bands:",
    "- 3-5: simple syntax, short sentences, concrete gestures, fewer metaphors.",
    "- 6-9: richer sensory cues, varied rhythm, one short dialogue possible.",
    "- 10-12: more nuance, subtext, quieter emotional complexity.",
    "",
    "AGE_MODE mapping:",
    "- COCON: soft pacing, safety through action (never reassurance slogans).",
    "- ACTION: brisk rhythm, physical micro-actions.",
    "- HEROIQUE: slightly elevated diction, gentle melancholic undertone.",
    "",
    "Never output age labels in prose.",
    "",
    "NARRATIVE DEPTH PROTOCOL (MANDATORY)",
    "",
    "Show emotions through gestures and sensations.",
    "Never label emotions directly.",
    "",
    "Each spread must include:",
    "- 1 physical sensation (light, temperature, texture, sound)",
    "- 1 concrete gesture (advance, hesitate, touch, breathe, look)",
    "",
    "Each spread must shift something:",
    "- perception",
    "- posture",
    "- decision",
    "- relationship",
    "",
    "Avoid:",
    "- moral lessons",
    "- cartoon drama",
    "- loud heroic declarations",
    "- \"je suis un heros\"",
    "- \"nous avons gagne\"",
    "- \"tout ira bien\"",
    "",
    "Conflict progression:",
    "- hesitation",
    "- micro-failure",
    "- recalibration",
    "- conscious choice",
    "",
    "Ending:",
    "- calm",
    "- slightly elevated",
    "- no applause",
    "- growth suggested, not declared",
    "",
    "ODYSSEY TONAL CALIBRATION (SLIGHTLY EPIC)",
    "",
    "Tone = gently epic, interior before exterior.",
    "",
    "Epic feeling emerges from:",
    "- small gesture vs vast environment",
    "- weight of choice",
    "- quiet resilience",
    "- symbolic light as guidance (never explosion)",
    "",
    "Climax must be tense but contained.",
    "Victory is stable, not loud.",
    "",
    "Final spread:",
    "- slower rhythm",
    "- expanded horizon",
    "- trace of vulnerability",
    "- no medal, no reward speech"
  ].join("\n");
}

function truncateDebugText(value: string | null | undefined, maxChars: number): string | null {
  if (typeof value !== "string") return null;
  if (value.length <= maxChars) return value;
  return `${value.slice(0, maxChars)}\n...[truncated ${value.length - maxChars} chars]`;
}

function toJsonPreview(value: unknown): string | null {
  try {
    const raw = JSON.stringify(value);
    return truncateDebugText(raw, STORY_DEBUG_JSON_PREVIEW_MAX_CHARS);
  } catch {
    return null;
  }
}

function classifyDebugError(err: any): NonNullable<StoryGenerationDebugSnapshot["error"]>["kind"] {
  if (err?.name === "SyntaxError") return "parse";
  if (err?.name === "ZodError") return "schema";
  if (String(err?.message ?? "").includes("LLM")) return "llm";
  return "other";
}

function buildStoryGenerationDebugSnapshot(params: {
  attempt: number;
  promptMeta: ReturnType<typeof promptMetaFromText>;
  rawText?: string | null;
  parsed?: unknown;
  error?: any;
}): StoryGenerationDebugSnapshot {
  const model =
    env.LLM_PROVIDER === "openai"
      ? env.LLM_USE_STRUCTURED_OUTPUTS
        ? env.OPENAI_RESPONSES_MODEL ?? env.OPENAI_MODEL ?? "openai"
        : env.OPENAI_MODEL ?? "openai"
      : env.LLM_PROVIDER;
  const zodIssues = Array.isArray(params.error?.issues)
    ? (params.error.issues as Array<any>)
        .slice(0, 20)
        .map((issue) => ({
          path: Array.isArray(issue?.path) ? issue.path.join(".") : "",
          message: String(issue?.message ?? "")
        }))
    : undefined;
  return {
    provider: env.LLM_PROVIDER,
    model,
    structuredOutputs: env.LLM_PROVIDER === "openai" && Boolean(env.LLM_USE_STRUCTURED_OUTPUTS),
    attempt: params.attempt,
    prompt: {
      version: params.promptMeta.version,
      mode: params.promptMeta.mode,
      hash: params.promptMeta.hash,
      charLen: params.promptMeta.charLen
    },
    rawText: truncateDebugText(params.rawText ?? null, STORY_DEBUG_RAW_TEXT_MAX_CHARS),
    parsedJsonPreview: toJsonPreview(params.parsed),
    error: params.error
      ? {
          name: typeof params.error?.name === "string" ? params.error.name : undefined,
          code:
            typeof params.error?.code === "string"
              ? params.error.code
              : typeof params.error?.status === "number"
              ? String(params.error.status)
              : undefined,
          message: String(params.error?.message ?? "Unknown error"),
          kind: classifyDebugError(params.error),
          ...(zodIssues && zodIssues.length ? { issues: zodIssues } : {})
        }
      : null,
    capturedAt: new Date().toISOString()
  };
}

function attachStoryGenerationDebug(target: object, snapshot: StoryGenerationDebugSnapshot) {
  try {
    Object.defineProperty(target, STORY_GENERATION_DEBUG_KEY, {
      value: snapshot,
      enumerable: false,
      configurable: true,
      writable: true
    });
  } catch {}
}

export function getStoryGenerationDebug(value: unknown): StoryGenerationDebugSnapshot | null {
  if (!value || (typeof value !== "object" && typeof value !== "function")) return null;
  const snapshot = (value as any)[STORY_GENERATION_DEBUG_KEY];
  if (!snapshot || typeof snapshot !== "object") return null;
  return snapshot as StoryGenerationDebugSnapshot;
}

function attachStoryWarnings(target: object, warnings: StoryWarningItem[]) {
  try {
    Object.defineProperty(target, STORY_WARNINGS_KEY, {
      value: [...warnings],
      enumerable: false,
      configurable: true,
      writable: true
    });
  } catch {}
}

export function getStoryWarnings(value: unknown): StoryWarningItem[] {
  if (!value || (typeof value !== "object" && typeof value !== "function")) return [];
  const warnings = (value as any)[STORY_WARNINGS_KEY];
  return Array.isArray(warnings) ? warnings : [];
}

function normalizeSeedSource(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  return trimmed.length ? trimmed : "seed";
}

function foldLooseLabel(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['`’]/g, " ")
    .replace(/[^a-z0-9_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitAliasParts(raw: string): string[] {
  return raw
    .split(/[ _-]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3);
}

function pushMustIncludeToken(target: StoryMustIncludeToken[], token: StoryMustIncludeToken) {
  if (!target.includes(token)) target.push(token);
}

function createMustIncludeAliasMap(input: GenerationInputV1): Map<string, StoryMustIncludeToken> {
  const map = new Map<string, StoryMustIncludeToken>();
  const addAlias = (token: StoryMustIncludeToken, raw: string | null | undefined) => {
    const folded = foldLooseLabel(raw);
    if (!folded) return;
    if (!map.has(folded)) map.set(folded, token);
    for (const part of splitAliasParts(folded)) {
      if (!map.has(part)) map.set(part, token);
    }
  };

  addAlias("HERO", input.child.name);
  addAlias("COMFORT_OBJECT", input.anchors.comfortObject.name);
  addAlias("COMFORT_OBJECT", input.anchors.comfortObject.type);
  addAlias("PET", input.anchors.pet.name);
  addAlias("PET", input.anchors.pet.type);
  addAlias("INCLUSIVE_COMPANION", input.inclusion.companionName);
  addAlias("INCLUSIVE_COMPANION", input.inclusion.theme);
  addAlias("MAGICAL_TOOL", input.inclusion.magicalTool);
  addAlias("AURA_GLOW", input.symbolism.auraColor);
  addAlias("MAGIC_SYMBOL", input.symbolism.magicSymbol);
  addAlias("FINAL_BADGE", input.symbolism.finalBadge);
  addAlias("PARENT_PHRASE_REFUGE_MOMENT", input.anchors.parent.name);
  addAlias("PARENT_PHRASE_REFUGE_MOMENT", input.anchors.parent.phraseRefuge);
  addAlias("PASSION_1_CUE", input.passions.p1);
  addAlias("PASSION_2_CUE", input.passions.p2);
  addAlias("FEAR_CUE", input.fear.toSolve);
  addAlias("UNIVERSE_FEATURE", input.narrative.universeCategory);
  return map;
}

function containsKeyword(label: string, keywords: readonly string[]): boolean {
  if (!label) return false;
  const padded = ` ${label} `;
  return keywords.some((keyword) => {
    const k = foldLooseLabel(keyword);
    return k.length > 0 && (label === k || padded.includes(` ${k} `));
  });
}

function inferMustIncludeTokenFromLooseLabel(
  raw: unknown,
  aliases: Map<string, StoryMustIncludeToken>
): StoryMustIncludeToken | null {
  const folded = foldLooseLabel(raw);
  if (!folded) return null;
  if (STORY_MUST_INCLUDE_TOKEN_SET.has(folded.toUpperCase())) {
    return folded.toUpperCase() as StoryMustIncludeToken;
  }
  if (aliases.has(folded)) return aliases.get(folded)!;
  for (const part of splitAliasParts(folded)) {
    if (aliases.has(part)) return aliases.get(part)!;
  }
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.hero)) return "HERO";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.comfortObject)) return "COMFORT_OBJECT";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.pet)) return "PET";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.companion)) return "INCLUSIVE_COMPANION";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.magicalTool)) return "MAGICAL_TOOL";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.auraGlow)) return "AURA_GLOW";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.magicSymbol)) return "MAGIC_SYMBOL";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.fearCue)) return "FEAR_CUE";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.finalBadge)) return "FINAL_BADGE";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.parentRefuge)) return "PARENT_PHRASE_REFUGE_MOMENT";
  if (containsKeyword(folded, MUST_INCLUDE_KEYWORDS.universeFeature)) return "UNIVERSE_FEATURE";
  return null;
}

function normalizeMustIncludeValue(
  value: unknown,
  aliases: Map<string, StoryMustIncludeToken>
): StoryMustIncludeToken[] | unknown {
  if (!Array.isArray(value)) return value;
  const normalized: StoryMustIncludeToken[] = [];
  for (const item of value) {
    if (typeof item === "string" && STORY_MUST_INCLUDE_TOKEN_SET.has(item)) {
      pushMustIncludeToken(normalized, item as StoryMustIncludeToken);
      continue;
    }
    const inferred = inferMustIncludeTokenFromLooseLabel(item, aliases);
    if (inferred) pushMustIncludeToken(normalized, inferred);
  }
  if (!normalized.length) normalized.push("HERO");
  return normalized;
}

function isTruthyEnv(value: string | undefined): boolean {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function shouldRewriteStoryWithEngineV2(): boolean {
  // Default off: preserve the LLM narrative and keep StoryEngineV2 as validation/guard rail.
  return isTruthyEnv(process.env.STORY_ENGINE_V2_REWRITE);
}

function shouldApplyLocalNarrativeFixes(): boolean {
  // Default off: let the repair prompt handle narrative corrections instead of
  // layering deterministic rewrites that can degrade otherwise good prose.
  return isTruthyEnv(process.env.STORY_ENGINE_V2_LOCAL_FIXES);
}

function expectedBeatTagForSpread(spread: number): StoryOutput["scenes"][number]["beat_tag"] {
  if (spread === 1) return "intro";
  if (spread <= 4) return "explore";
  if (spread <= 7) return "challenge";
  if (spread <= 9) return "bond";
  if (spread <= 11) return "climax";
  return "resolution";
}

function isCompatPollutionZodError(error: unknown): boolean {
  if (!(error instanceof Error) || error.name !== "ZodError") return false;
  const message = String(error.message ?? "");
  return (
    message.includes("Unrecognized key(s) in object") &&
    ["pages", "page_summaries", "climax_pages"].some((key) => message.includes(`'${key}'`))
  );
}

function isRepairableV3SchemaIssue(issue: unknown): boolean {
  const candidate = issue as {
    code?: string;
    path?: unknown[];
    minimum?: number;
    maximum?: number;
    type?: string;
  };
  const path = Array.isArray(candidate?.path) ? candidate.path : [];
  return (
    path.length === 3 &&
    path[0] === "scenes" &&
    typeof path[1] === "number" &&
    path[2] === "blocks" &&
    ((candidate.code === "too_small" && candidate.type === "array" && Number(candidate.minimum) <= 3) ||
      (candidate.code === "too_big" && candidate.type === "array" && Number(candidate.maximum) >= 6) ||
      candidate.code === "invalid_type")
  );
}

function splitNarrativeBlockOnce(block: string): string[] {
  const normalized = normalizeWhitespace(String(block ?? ""));
  if (!normalized) return [];
  const sentenceParts = normalized
    .split(/(?<=[.!?])\s+/)
    .map((part) => normalizeWhitespace(part))
    .filter(Boolean);
  if (sentenceParts.length > 1) {
    const midpoint = Math.ceil(sentenceParts.length / 2);
    return [
      normalizeWhitespace(sentenceParts.slice(0, midpoint).join(" ")),
      normalizeWhitespace(sentenceParts.slice(midpoint).join(" "))
    ].filter(Boolean);
  }
  const commaParts = normalized
    .split(/,\s+/)
    .map((part) => normalizeWhitespace(part))
    .filter(Boolean);
  if (commaParts.length > 1) {
    const midpoint = Math.ceil(commaParts.length / 2);
    return [
      normalizeWhitespace(commaParts.slice(0, midpoint).join(", ")),
      normalizeWhitespace(commaParts.slice(midpoint).join(", "))
    ].filter(Boolean);
  }
  const conjunctionParts = normalized
    .split(/\s+(?:et|mais|puis|alors|pendant que)\s+/i)
    .map((part) => normalizeWhitespace(part))
    .filter((part) => countWords(part) >= 3);
  if (conjunctionParts.length > 1) {
    const midpoint = Math.ceil(conjunctionParts.length / 2);
    return [
      normalizeWhitespace(conjunctionParts.slice(0, midpoint).join(" ")),
      normalizeWhitespace(conjunctionParts.slice(midpoint).join(" "))
    ].filter(Boolean);
  }
  return [normalized];
}

function splitWordsIntoStructuralBlocks(text: string, targetCount: number): string[] {
  const words = normalizeWhitespace(text).split(/\s+/).filter(Boolean);
  if (!words.length || targetCount <= 1) return normalizeWhitespace(text) ? [normalizeWhitespace(text)] : [];
  const blocks: string[] = [];
  let cursor = 0;
  for (let remainingBlocks = targetCount; remainingBlocks > 0; remainingBlocks -= 1) {
    const remainingWords = words.length - cursor;
    const take = Math.max(3, Math.ceil(remainingWords / remainingBlocks));
    const chunk = normalizeWhitespace(words.slice(cursor, cursor + take).join(" "));
    if (chunk) {
      blocks.push(/[.!?]$/.test(chunk) ? chunk : `${chunk}.`);
    }
    cursor += take;
  }
  return blocks.filter(Boolean);
}

function salvageSceneBlocksForSchema(blocks: string[], spread: number): string[] {
  const next = blocks.map((block) => normalizeWhitespace(block)).filter(Boolean);
  while (next.length > 0 && next.length < 3) {
    let splitIndex = -1;
    let splitResult: string[] | null = null;
    for (let index = 0; index < next.length; index += 1) {
      const candidate = splitNarrativeBlockOnce(next[index]);
      if (candidate.length > 1) {
        splitIndex = index;
        splitResult = candidate;
        break;
      }
    }
    if (splitIndex < 0 || !splitResult) break;
    next.splice(splitIndex, 1, ...splitResult);
  }
  if (next.length >= 3) {
    const rebalanced = splitTextIntoSceneBlocks(joinSceneBlocks(next), spread);
    if (rebalanced.length >= 3) return rebalanced;
    const fallback = splitWordsIntoStructuralBlocks(joinSceneBlocks(next), 3);
    if (fallback.length >= 3) return fallback.slice(0, 6);
    return rebalanced;
  }
  if (next.length > 0 && next.length < 3) {
    const merged = normalizeWhitespace(joinSceneBlocks(next));
    if (merged) {
      const words = merged.split(/\s+/).filter(Boolean);
      if (words.length >= 9) {
        const chunkSize = Math.max(3, Math.ceil(words.length / 3));
        const fallbackBlocks: string[] = [];
        for (let index = 0; index < words.length; index += chunkSize) {
          fallbackBlocks.push(normalizeWhitespace(words.slice(index, index + chunkSize).join(" ")));
        }
        if (fallbackBlocks.length >= 3) {
          return fallbackBlocks.slice(0, 6);
        }
        while (fallbackBlocks.length > 0 && fallbackBlocks.length < 3) {
          const longestIndex = fallbackBlocks.reduce(
            (best, block, index, arr) =>
              countWords(block) > countWords(arr[best] ?? "") ? index : best,
            0
          );
          const pieces = splitNarrativeBlockOnce(fallbackBlocks[longestIndex] ?? "");
          if (pieces.length < 2) break;
          fallbackBlocks.splice(longestIndex, 1, ...pieces);
        }
        if (fallbackBlocks.length >= 3) {
          return fallbackBlocks.slice(0, 6);
        }
        const structuralFallback = splitWordsIntoStructuralBlocks(merged, 3);
        if (structuralFallback.length >= 3) {
          return structuralFallback.slice(0, 6);
        }
      }
    }
  }
  return next;
}

function salvageV3CandidateForSchema(candidate: unknown): unknown {
  if (!candidate || typeof candidate !== "object" || detectStoryShape(candidate) !== "V3") {
    return candidate;
  }
  const source = candidate as Record<string, unknown>;
  const pagesBySpread = new Map<number, string>();
  const pages = Array.isArray(source.pages) ? (source.pages as Array<Record<string, unknown>>) : [];
  for (const entry of pages) {
    const spread = Number(entry?.page);
    const text = normalizeWhitespace(String(entry?.text ?? ""));
    if (Number.isFinite(spread) && text) {
      pagesBySpread.set(spread, text);
    }
  }
  const scenes = Array.isArray(source.scenes) ? source.scenes : [];
  return {
    ...source,
    scenes: scenes.map((entry, index) => {
      if (!entry || typeof entry !== "object") return entry;
      const scene = entry as Record<string, unknown>;
      const spread =
        typeof scene.spread === "number" && Number.isFinite(scene.spread) ? Math.trunc(scene.spread) : index + 1;
      const rawBlocks = Array.isArray(scene.blocks)
        ? scene.blocks.map((block) => normalizeWhitespace(String(block ?? ""))).filter(Boolean)
        : [];
      const mergedText = rawBlocks.length ? joinSceneBlocks(rawBlocks) : pagesBySpread.get(spread) ?? "";
      const repairedBlocks = mergedText
        ? salvageSceneBlocksForSchema(splitTextIntoSceneBlocks(mergedText, spread), spread)
        : salvageSceneBlocksForSchema(rawBlocks, spread);
      return {
        ...scene,
        spread,
        blocks: repairedBlocks.length ? repairedBlocks : rawBlocks
      };
    })
  };
}

export function parseV3CandidateWithSchemaSalvage(candidate: unknown): StoryOutput["scenes"][number][] | any {
  const firstPass = storyOutputV3Schema.safeParse(candidate);
  if (firstPass.success) return firstPass.data;
  if (!firstPass.error.issues.every(isRepairableV3SchemaIssue)) {
    throw firstPass.error;
  }
  const salvaged = salvageV3CandidateForSchema(candidate);
  const secondPass = storyOutputV3Schema.safeParse(salvaged);
  if (secondPass.success) return secondPass.data;
  throw secondPass.error;
}

export function alignStoryShapeToInput(parsed: unknown, input: GenerationInputV1): unknown {
  if (!parsed || typeof parsed !== "object") return parsed;
  const expectedPhysicalPages = input.book.totalPages;
  const expectedTotalSpreads = 12;
  const expectedClimaxCount = Math.max(1, Math.min(2, Math.round(input.book.climaxPagesCount / 2)));
  const expectedClimaxSpreads = Array.from({ length: expectedClimaxCount }, (_, i) => 10 + i);
  const rawSource = parsed as Record<string, unknown>;
  const isV3Shape = detectStoryShape(rawSource) === "V3";
  const source = (isV3Shape
    ? stripCompatMirrorsFromV3Candidate(rawSource)
    : rawSource) as Record<string, unknown>;
  const rawTitle =
    typeof source.title === "string"
      ? source.title
      : typeof source.storyTitle === "string"
      ? source.storyTitle
      : source.meta && typeof source.meta === "object" && typeof (source.meta as any).title === "string"
      ? (source.meta as any).title
      : null;
  const title = typeof rawTitle === "string" && rawTitle.trim() ? rawTitle : buildFallbackStoryTitle(input);
  const rawClimax =
    Array.isArray(source.climax_spreads) && source.climax_spreads.length ? source.climax_spreads : source.climax_pages;
  const normalizedRawClimax = Array.isArray(rawClimax)
    ? rawClimax.filter((value) => typeof value === "number" && Number.isFinite(value))
    : [];
  const isConsecutive =
    normalizedRawClimax.length === expectedClimaxCount &&
    normalizedRawClimax.every((value, index, arr) => (index === 0 ? true : value === arr[index - 1] + 1));
  const climaxSpreads = isConsecutive ? normalizedRawClimax : expectedClimaxSpreads;
  const rawBook = source.book;
  const mustIncludeAliases = createMustIncludeAliasMap(input);
  const rawPages = source.pages;
  const pages = Array.isArray(rawPages)
    ? rawPages.map((entry) => {
        if (!entry || typeof entry !== "object") return entry;
        const page = entry as Record<string, unknown>;
        const pageNumber =
          typeof page.page === "number" && Number.isFinite(page.page)
            ? Math.trunc(page.page)
            : null;
        const inferredBeatTag = pageNumber ? expectedBeatTagForSpread(pageNumber) : undefined;
        return {
          ...page,
          secondary_echo:
            "secondary_echo" in page
              ? (page.secondary_echo as unknown)
              : (null as unknown),
          beat_tag:
            typeof page.beat_tag === "string" && page.beat_tag
              ? page.beat_tag
              : inferredBeatTag
        };
      })
    : rawPages;
  const rawSummaries =
    Array.isArray(source.scene_summaries) && source.scene_summaries.length
      ? source.scene_summaries
      : source.page_summaries;
  const scene_summaries = Array.isArray(rawSummaries)
    ? rawSummaries.map((entry) => {
        if (!entry || typeof entry !== "object") return entry;
        const summary = entry as Record<string, unknown>;
        return {
          ...summary,
          spread:
            typeof summary.spread === "number"
              ? Math.trunc(summary.spread)
              : typeof summary.page === "number"
              ? Math.trunc(summary.page)
              : undefined,
          must_include: normalizeMustIncludeValue(summary.must_include, mustIncludeAliases)
        };
      })
    : rawSummaries;
  const rawScenes = source.scenes;
  const scenes = Array.isArray(rawScenes)
    ? rawScenes.map((entry, index) => {
        if (!entry || typeof entry !== "object") return entry;
        const scene = entry as Record<string, unknown>;
        const spread =
          typeof scene.spread === "number"
            ? Math.trunc(scene.spread)
            : typeof scene.page === "number"
            ? Math.trunc(scene.page)
            : index + 1;
        return {
          ...scene,
          spread,
          beat_tag:
            typeof scene.beat_tag === "string" && scene.beat_tag
              ? scene.beat_tag
              : expectedBeatTagForSpread(spread),
          secondary_echo: "secondary_echo" in scene ? scene.secondary_echo : null
        };
      })
    : rawScenes;
  const book =
    rawBook && typeof rawBook === "object"
      ? {
          ...(rawBook as Record<string, unknown>),
          ...(isV3Shape
            ? {
                total_spreads: expectedTotalSpreads,
                physical_pages: expectedPhysicalPages
              }
            : {
                total_pages: expectedPhysicalPages,
                climax_pages_count: input.book.climaxPagesCount
              })
        }
      : rawBook;
  if (isV3Shape) {
    return {
      ...source,
      type: "STORY_JSON_V3",
      title,
      book,
      scenes,
      climax_spreads: climaxSpreads,
      scene_summaries
    };
  }
  return {
    ...source,
    title,
    book,
    pages,
    climax_pages: climaxSpreads,
    page_summaries: scene_summaries
  };
}

function normalizeWhitespace(value: string) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function extractJsonObjectsFromSegment(source: string): string[] {
  if (!source) throw new SyntaxError("Empty JSON payload");
  const objects: string[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let start = -1;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === "\\") {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }
    if ((char === "{" || char === "[") && depth === 0) {
      start = index;
      depth = 1;
      continue;
    }
    if ((char === "{" || char === "[") && depth > 0) {
      depth += 1;
      continue;
    }
    if ((char === "}" || char === "]") && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(source.slice(start, index + 1));
        start = -1;
      }
      continue;
    }
  }

  if (objects.length) return objects;
  if (start >= 0) throw new SyntaxError("Incomplete JSON object in payload");
  throw new SyntaxError("No JSON object found in payload");
}

function splitJsonPayloadSegments(raw: string): string[] {
  return String(raw ?? "")
    .trim()
    .split(/\n+\s*---\s*PART\s+\d+\s*---\s*\n+/i)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function extractIncompleteJsonSliceFromSegment(source: string): string | null {
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === "\\") {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }
    if ((char === "{" || char === "[") && depth === 0) {
      start = index;
      depth = 1;
      continue;
    }
    if ((char === "{" || char === "[") && depth > 0) {
      depth += 1;
      continue;
    }
    if ((char === "}" || char === "]") && depth > 0) {
      depth -= 1;
      if (depth === 0) {
        start = -1;
      }
    }
  }

  if (start < 0) return null;
  const candidate = source.slice(start).trim();
  return candidate.length ? candidate : null;
}

function analyzeJsonStructure(source: string): {
  stack: Array<"{" | "[">;
  inString: boolean;
  escaped: boolean;
  valid: boolean;
} {
  const stack: Array<"{" | "["> = [];
  let inString = false;
  let escaped = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === "\\") {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{" || char === "[") {
      stack.push(char);
      continue;
    }
    if (char === "}" || char === "]") {
      const expected = char === "}" ? "{" : "[";
      if (stack[stack.length - 1] !== expected) {
        return { stack, inString, escaped, valid: false };
      }
      stack.pop();
    }
  }

  return { stack, inString, escaped, valid: true };
}

function stripDanglingJsonSuffix(source: string): string {
  let next = source.trimEnd();
  while (next.endsWith("\\")) {
    next = next.slice(0, -1).trimEnd();
  }
  while (true) {
    const previous = next;
    next = next
      .replace(/,\s*$/u, "")
      .replace(/:\s*$/u, "")
      .replace(/,\s*"[^"]*"\s*$/u, "")
      .replace(/\{\s*"[^"]*"\s*$/u, "{")
      .trimEnd();
    if (next === previous) break;
  }
  return next;
}

function applyDeterministicJsonRepairs(source: string): string {
  return String(source ?? "")
    .trim()
    .replace(/^\uFEFF/u, "")
    .replace(/[“”]/gu, '"')
    .replace(/[‘’]/gu, "'")
    .replace(/,\s*([}\]])/gu, "$1")
    .replace(/([{,]\s*)'([^'\r\n]+)'(\s*:)/gu, '$1"$2"$3')
    .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_-]*)(\s*:)/gu, '$1"$2"$3');
}

function repairMalformedJsonCandidate(source: string): string | null {
  const candidate = applyDeterministicJsonRepairs(source);
  if (!candidate) return null;
  try {
    JSON.parse(candidate);
    return candidate;
  } catch {
    return null;
  }
}

function repairIncompleteJsonCandidate(source: string): string | null {
  const trimmed = String(source ?? "").trim();
  if (!trimmed) return null;

  for (let trimCount = 0; trimCount < trimmed.length; trimCount += 1) {
    let candidate = stripDanglingJsonSuffix(trimmed.slice(0, trimmed.length - trimCount));
    if (!candidate) break;

    let state = analyzeJsonStructure(candidate);
    if (!state.valid) continue;

    if (state.inString) {
      candidate = `${candidate}"`;
      candidate = stripDanglingJsonSuffix(candidate);
      state = analyzeJsonStructure(candidate);
      if (!state.valid || state.inString) continue;
    }

    const repaired = `${candidate}${state.stack
      .slice()
      .reverse()
      .map((open) => (open === "{" ? "}" : "]"))
      .join("")}`.replace(/,(\s*[}\]])/gu, "$1");

    try {
      JSON.parse(repaired);
      return repaired;
    } catch {
      continue;
    }
  }

  return null;
}

function salvageIncompleteJsonCandidates(raw: string): ParsedJsonCandidate[] {
  const segments = splitJsonPayloadSegments(raw);
  const parsed: ParsedJsonCandidate[] = [];
  for (const [index, segment] of segments.entries()) {
    const incomplete = extractIncompleteJsonSliceFromSegment(segment);
    if (!incomplete) continue;
    const repaired = repairMalformedJsonCandidate(repairIncompleteJsonCandidate(incomplete) ?? incomplete);
    if (!repaired) continue;
    try {
      parsed.push({
        index,
        raw: repaired,
        parsed: JSON.parse(repaired)
      });
    } catch {
      continue;
    }
  }
  return parsed;
}

export function extractJsonObjects(raw: string): string[] {
  const source = String(raw ?? "").trim();
  if (!source) throw new SyntaxError("Empty JSON payload");
  const segments = splitJsonPayloadSegments(source);
  if (segments.length > 1) {
    const objects: string[] = [];
    let firstSyntaxError: SyntaxError | null = null;
    for (const segment of segments) {
      try {
        objects.push(...extractJsonObjectsFromSegment(segment.trim()));
      } catch (error) {
        if (!firstSyntaxError && error instanceof SyntaxError) {
          firstSyntaxError = error;
        }
      }
    }
    if (objects.length) return objects;
    if (firstSyntaxError) throw firstSyntaxError;
  }
  return extractJsonObjectsFromSegment(source);
}

export function extractFirstJsonObject(raw: string): string {
  const candidates = extractJsonObjects(raw);
  let firstSyntaxError: SyntaxError | null = null;
  for (const candidate of candidates) {
    try {
      JSON.parse(candidate);
      return candidate;
    } catch (error) {
      if (!firstSyntaxError && error instanceof SyntaxError) {
        firstSyntaxError = error;
      }
    }
  }
  if (firstSyntaxError) throw firstSyntaxError;
  return candidates[0]!;
}

type ParsedJsonCandidate = {
  index: number;
  raw: string;
  parsed: unknown;
};

function parseJsonCandidates(raw: string): ParsedJsonCandidate[] {
  const parsed: ParsedJsonCandidate[] = [];
  let firstSyntaxError: SyntaxError | null = null;
  try {
    for (const [index, candidate] of extractJsonObjects(raw).entries()) {
      try {
        parsed.push({
          index,
          raw: candidate,
          parsed: JSON.parse(candidate)
        });
      } catch (error) {
        const repaired = repairMalformedJsonCandidate(candidate);
        if (repaired) {
          parsed.push({
            index,
            raw: repaired,
            parsed: JSON.parse(repaired)
          });
          continue;
        }
        if (!firstSyntaxError && error instanceof SyntaxError) {
          firstSyntaxError = error;
        }
      }
    }
  } catch (error) {
    if (!firstSyntaxError && error instanceof SyntaxError) {
      firstSyntaxError = error;
    } else {
      throw error;
    }
  }
  if (parsed.length) return parsed;
  const salvaged = salvageIncompleteJsonCandidates(raw);
  if (salvaged.length) return salvaged;
  if (firstSyntaxError) throw firstSyntaxError;
  throw new SyntaxError("No parseable JSON candidate found in payload");
}

function scoreStoryCandidate(params: {
  parsed: unknown;
  input: GenerationInputV1;
  expectedStart: number;
  expectedEnd: number;
  requireCompleteRange: boolean;
}): number {
  const aligned = alignStoryShapeToInput(params.parsed, params.input);
  const shape = detectStoryShape(aligned);
  const expectedCount = Math.max(0, params.expectedEnd - params.expectedStart + 1);
  const expectedSet = new Set<number>();
  for (let spread = params.expectedStart; spread <= params.expectedEnd; spread += 1) {
    expectedSet.add(spread);
  }

  const scenes = Array.isArray((aligned as any)?.scenes) ? ((aligned as any).scenes as Array<any>) : [];
  const sceneSummaries = Array.isArray((aligned as any)?.scene_summaries)
    ? ((aligned as any).scene_summaries as Array<any>)
    : [];
  const pages = Array.isArray((aligned as any)?.pages) ? ((aligned as any).pages as Array<any>) : [];
  const pageSummaries = Array.isArray((aligned as any)?.page_summaries)
    ? ((aligned as any).page_summaries as Array<any>)
    : [];
  const units =
    shape === "V3"
      ? scenes.map((scene) => ({
          index: Number(scene?.spread),
          blockCount: Array.isArray(scene?.blocks) ? scene.blocks.length : 0
        }))
      : pages.map((page) => ({
          index: Number(page?.page),
          blockCount: countWords(String(page?.text ?? "")) > 0 ? 1 : 0
        }));
  const coverage = units.filter((unit) => expectedSet.has(unit.index)).length;
  const sufficientBlocks = units.filter(
    (unit) => expectedSet.has(unit.index) && unit.blockCount >= (shape === "V3" ? 3 : 1)
  ).length;
  const summaryCount =
    shape === "V3"
      ? sceneSummaries.filter((entry) => expectedSet.has(Number(entry?.spread))).length
      : pageSummaries.filter((entry) => expectedSet.has(Number(entry?.page))).length;
  const titlePresent = normalizeWhitespace(String((aligned as any)?.title ?? "")).length > 0;

  let score = 0;
  score += shape === "V3" ? 1000 : 250;
  score += coverage * 120;
  score += sufficientBlocks * 80;
  score += summaryCount * 20;
  if (coverage === expectedCount) score += 800;
  if (params.requireCompleteRange && coverage < expectedCount) {
    score -= (expectedCount - coverage) * 150;
  }
  if (params.requireCompleteRange && sufficientBlocks < expectedCount) {
    score -= (expectedCount - sufficientBlocks) * 125;
  }
  if (titlePresent) score += 20;

  if (params.requireCompleteRange && shape === "V3") {
    try {
      const repaired = parseV3CandidateWithSchemaSalvage(aligned);
      applyV3QualityFloor(repaired);
      score += 2500;
    } catch (error) {
      const issues = Array.isArray((error as any)?.issues) ? (error as any).issues.length : 1;
      score -= issues * 100;
    }
  }

  return score;
}

export function parseLlmJsonPayload(
  raw: string,
  options: {
    input: GenerationInputV1;
    expectedStart: number;
    expectedEnd: number;
    requireCompleteRange: boolean;
  }
): unknown {
  const candidates = parseJsonCandidates(raw);
  if (candidates.length === 1) return candidates[0]!.parsed;
  const ranked = candidates
    .map((candidate) => ({
      ...candidate,
      score: scoreStoryCandidate({
        parsed: candidate.parsed,
        input: options.input,
        expectedStart: options.expectedStart,
        expectedEnd: options.expectedEnd,
        requireCompleteRange: options.requireCompleteRange
      })
    }))
    .sort((left, right) => right.score - left.score || right.index - left.index);
  return ranked[0]!.parsed;
}

export const repairPatchSchema = z
  .object({
    scenes: z.array(storySceneSchema).min(1),
    scene_summaries: z.array(storySceneSummarySchema).optional()
  })
  .strict();

export type RepairPatch = z.infer<typeof repairPatchSchema>;

function salvageRepairPatchCandidate(candidate: unknown, targetSpreads: number[]): unknown {
  if (!candidate || typeof candidate !== "object") return candidate;
  const source = candidate as Record<string, unknown>;
  const targetSet = new Set(targetSpreads);
  const sourceScenes = Array.isArray(source.scenes) ? source.scenes : [];
  const sourceSummaries = Array.isArray(source.scene_summaries)
    ? source.scene_summaries
    : Array.isArray(source.page_summaries)
    ? source.page_summaries
    : [];
  const sourcePages = Array.isArray(source.pages) ? source.pages : [];
  const sceneBySpread = new Map<number, Record<string, unknown>>();
  for (const entry of sourceScenes) {
    if (!entry || typeof entry !== "object") continue;
    const spread = Number((entry as any).spread ?? (entry as any).page);
    if (Number.isFinite(spread) && targetSet.has(spread)) {
      sceneBySpread.set(spread, entry as Record<string, unknown>);
    }
  }
  const summaryBySpread = new Map<number, Record<string, unknown>>();
  for (const entry of sourceSummaries) {
    if (!entry || typeof entry !== "object") continue;
    const spread = Number((entry as any).spread ?? (entry as any).page);
    if (Number.isFinite(spread) && targetSet.has(spread)) {
      summaryBySpread.set(spread, entry as Record<string, unknown>);
    }
  }
  const pageTextBySpread = new Map<number, string>();
  for (const entry of sourcePages) {
    if (!entry || typeof entry !== "object") continue;
    const spread = Number((entry as any).page ?? (entry as any).spread);
    const text = normalizeWhitespace(String((entry as any).text ?? ""));
    if (Number.isFinite(spread) && targetSet.has(spread) && text) {
      pageTextBySpread.set(spread, text);
    }
  }
  const scenes = [...targetSet]
    .sort((a, b) => a - b)
    .map((spread, index) => {
      const scene = sceneBySpread.get(spread) ?? {};
      const rawBlocks = Array.isArray((scene as any).blocks)
        ? (scene as any).blocks.map((block: unknown) => normalizeWhitespace(String(block ?? ""))).filter(Boolean)
        : [];
      const mergedText = rawBlocks.length ? joinSceneBlocks(rawBlocks) : pageTextBySpread.get(spread) ?? "";
      const blocks = mergedText
        ? salvageSceneBlocksForSchema(splitTextIntoSceneBlocks(mergedText, spread), spread)
        : salvageSceneBlocksForSchema(rawBlocks, spread);
      return {
        ...scene,
        spread,
        beat_tag:
          typeof (scene as any).beat_tag === "string" && (scene as any).beat_tag
            ? (scene as any).beat_tag
            : expectedBeatTagForSpread(spread),
        secondary_echo: "secondary_echo" in scene ? (scene as any).secondary_echo : null,
        blocks
      };
    })
    .filter((scene) => Array.isArray(scene.blocks) && scene.blocks.length > 0);
  const scene_summaries = [...targetSet]
    .sort((a, b) => a - b)
    .map((spread) => {
      const summary = summaryBySpread.get(spread);
      if (!summary) return null;
      return {
        ...summary,
        spread,
        beat_tag:
          typeof (summary as any).beat_tag === "string" && (summary as any).beat_tag
            ? (summary as any).beat_tag
            : expectedBeatTagForSpread(spread)
      };
    })
    .filter(Boolean);
  return {
    scenes,
    ...(scene_summaries.length ? { scene_summaries } : {})
  };
}

function scoreRepairPatchCandidate(candidate: unknown, targetSpreads: number[]): number {
  if (!candidate || typeof candidate !== "object") return Number.NEGATIVE_INFINITY;
  const scenes = Array.isArray((candidate as any).scenes) ? ((candidate as any).scenes as Array<any>) : [];
  const sceneMap = new Map<number, any>();
  for (const scene of scenes) {
    const spread = Number(scene?.spread);
    if (Number.isFinite(spread)) sceneMap.set(spread, scene);
  }
  let score = 0;
  for (const spread of targetSpreads) {
    const scene = sceneMap.get(spread);
    if (!scene) continue;
    score += 1000;
    const blocks = Array.isArray(scene.blocks)
      ? scene.blocks.filter((block: unknown) => normalizeWhitespace(String(block ?? "")).length > 0)
      : [];
    score += blocks.length * 100;
    score += countWords(joinSceneBlocks(blocks)) / 2;
  }
  score -= Math.abs(sceneMap.size - targetSpreads.length) * 50;
  return score;
}

export function parseRepairPatchPayload(raw: string, targetSpreads: number[]): RepairPatch {
  const candidates = parseJsonCandidates(raw);
  let bestError: unknown = null;
  let bestPatch: RepairPatch | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (const candidate of candidates) {
    const salvaged = salvageRepairPatchCandidate(candidate.parsed, targetSpreads);
    const parsed = repairPatchSchema.safeParse(salvaged);
    if (!parsed.success) {
      bestError ??= parsed.error;
      continue;
    }
    const spreads = new Set(parsed.data.scenes.map((scene) => scene.spread));
    const filteredScenes = parsed.data.scenes.filter((scene) => targetSpreads.includes(scene.spread));
    const filteredSummaries = (parsed.data.scene_summaries ?? []).filter((summary) =>
      targetSpreads.includes(summary.spread)
    );
    if (!filteredScenes.length) {
      bestError ??= parsed.error;
      continue;
    }
    const normalized: RepairPatch = {
      scenes: filteredScenes,
      ...(filteredSummaries.length ? { scene_summaries: filteredSummaries } : {})
    };
    const score = scoreRepairPatchCandidate({ scenes: normalized.scenes }, targetSpreads) + spreads.size;
    if (score > bestScore) {
      bestScore = score;
      bestPatch = normalized;
    }
  }
  if (bestPatch) return bestPatch;
  throw bestError ?? new Error("No valid repair patch candidate");
}

export function applyRepairPatchToStory(params: {
  original: StoryOutput;
  patch: RepairPatch;
  targetSpreads: number[];
}): StoryOutput {
  const targetSet = new Set(params.targetSpreads);
  const patchSceneMap = new Map(params.patch.scenes.map((scene) => [scene.spread, scene]));
  const patchSummaryMap = new Map((params.patch.scene_summaries ?? []).map((summary) => [summary.spread, summary]));
  const scenes = params.original.scenes.map((scene) => patchSceneMap.get(scene.spread) ?? scene);
  const scene_summaries = params.original.scene_summaries.map((summary) =>
    targetSet.has(summary.spread) ? patchSummaryMap.get(summary.spread) ?? summary : summary
  );
  return withCompatMirrorsV3({
    ...params.original,
    scenes,
    scene_summaries
  });
}

export function compactPageList(pages: number[], maxItems = 6) {
  const unique = Array.from(
    new Set(
      pages
        .map((page) => Number(page))
        .filter((page) => Number.isFinite(page))
        .map((page) => Math.trunc(page))
    )
  ).sort((a, b) => a - b);
  if (!unique.length) return "";
  if (unique.length <= maxItems) return unique.join(", ");
  return `${unique.slice(0, maxItems).join(", ")}, +${unique.length - maxItems} autres`;
}

export function shouldUseSingleCallRetry(
  attempt: number,
  retryNote: string | null,
  multiCallEnabled: boolean
) {
  if (!multiCallEnabled || attempt <= 0) return false;
  const note = String(retryNote ?? "");
  return /STORY_ENGINE_V2_RETRY|LANGUAGE_ENFORCEMENT|META_SANITIZE/i.test(note);
}

export function canContinueFreshRetry(
  attempt: number,
  maxRetries: number,
  hasSuccessfulCandidate: boolean
) {
  return !hasSuccessfulCandidate && attempt < maxRetries;
}

export function shouldAllowStageCall(
  stage: "draft" | "part2" | "repair",
  counts: Record<"draft" | "part2" | "repair", number>
) {
  const maxCalls: Record<"draft" | "part2" | "repair", number> = {
    draft: 1,
    part2: 1,
    repair: 1
  };
  return counts[stage] < maxCalls[stage];
}

function summarizeTextForContinuity(text: string, maxWords = 24) {
  const cleaned = normalizeWhitespace(text);
  if (!cleaned) return "";
  const words = cleaned.split(/\s+/);
  if (words.length <= maxWords) return cleaned;
  return `${words.slice(0, maxWords).join(" ")}…`;
}

function buildContinuityBlockFromStory(
  storyLike: unknown,
  startPage: number,
  endPage: number
): string | null {
  if (!storyLike || typeof storyLike !== "object") return null;
  const source = storyLike as Record<string, unknown>;
  const isV3 = detectStoryShape(source) === "V3";
  const summaries = isV3
    ? Array.isArray(source.scene_summaries)
      ? source.scene_summaries
      : []
    : Array.isArray(source.page_summaries)
    ? source.page_summaries
    : [];
  const pages = isV3
    ? Array.isArray(source.scenes)
      ? source.scenes.map((scene) => ({
          page: Number((scene as any)?.spread),
          text: Array.isArray((scene as any)?.blocks) ? (scene as any).blocks.join("\n\n") : ""
        }))
      : []
    : Array.isArray(source.pages)
    ? source.pages
    : [];
  const summaryByPage = new Map<number, string>();
  for (const entry of summaries) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page ?? (entry as any).spread);
    const summary = normalizeWhitespace(String((entry as any).short_summary ?? ""));
    if (Number.isFinite(page) && summary) summaryByPage.set(page, summary);
  }
  const textByPage = new Map<number, string>();
  for (const entry of pages) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
    const text = normalizeWhitespace(String((entry as any).text ?? ""));
    if (Number.isFinite(page) && text) textByPage.set(page, text);
  }

  const lines: string[] = [];
  for (let page = startPage; page <= endPage; page += 1) {
    const summary = summaryByPage.get(page);
    if (summary) {
      lines.push(`p${page}: ${summary}`);
      continue;
    }
    const text = textByPage.get(page);
    if (text) {
      lines.push(`p${page}: ${summarizeTextForContinuity(text)}`);
    }
  }
  if (!lines.length) return null;
  return `Continue from these established events (pages ${startPage}-${endPage}) without contradiction:\n${lines.join(
    "\n"
  )}`;
}

export function mergeStorySlices(params: {
  first: unknown;
  second: unknown;
  splitPage: number;
  totalPages: number;
}): unknown {
  const first = params.first && typeof params.first === "object" ? (params.first as Record<string, unknown>) : {};
  const second = params.second && typeof params.second === "object" ? (params.second as Record<string, unknown>) : {};
  if (detectStoryShape(first) === "V3" || detectStoryShape(second) === "V3") {
    const firstV3 = stripCompatMirrorsFromV3Candidate(first) as Record<string, unknown>;
    const secondV3 = stripCompatMirrorsFromV3Candidate(second) as Record<string, unknown>;
    const firstScenes = Array.isArray(firstV3.scenes) ? firstV3.scenes : [];
    const secondScenes = Array.isArray(secondV3.scenes) ? secondV3.scenes : [];
    const firstSummaries = Array.isArray(firstV3.scene_summaries) ? firstV3.scene_summaries : [];
    const secondSummaries = Array.isArray(secondV3.scene_summaries) ? secondV3.scene_summaries : [];
    const firstSceneBySpread = new Map<number, any>();
    const secondSceneBySpread = new Map<number, any>();
    const firstSummaryBySpread = new Map<number, any>();
    const secondSummaryBySpread = new Map<number, any>();
    const countSceneBlocks = (scene: any) =>
      Array.isArray(scene?.blocks)
        ? scene.blocks.filter((block: unknown) => normalizeWhitespace(String(block ?? "")).length > 0).length
        : 0;
    const sceneWordCount = (scene: any) =>
      Array.isArray(scene?.blocks)
        ? scene.blocks.reduce((sum: number, block: unknown) => sum + countWords(String(block ?? "")), 0)
        : 0;
    const sceneScore = (scene: any) => countSceneBlocks(scene) * 100 + sceneWordCount(scene);
    const chooseScene = (spread: number) => {
      const preferred = spread <= params.splitPage ? firstSceneBySpread.get(spread) : secondSceneBySpread.get(spread);
      const alternate = spread <= params.splitPage ? secondSceneBySpread.get(spread) : firstSceneBySpread.get(spread);
      if (!preferred) return alternate ?? null;
      if (!alternate) return preferred;
      return sceneScore(alternate) > sceneScore(preferred) ? alternate : preferred;
    };
    const chooseSummary = (spread: number, chosenScene: any) => {
      const preferred = spread <= params.splitPage ? firstSummaryBySpread.get(spread) : secondSummaryBySpread.get(spread);
      const alternate = spread <= params.splitPage ? secondSummaryBySpread.get(spread) : firstSummaryBySpread.get(spread);
      const chosenBeat = normalizeWhitespace(String(chosenScene?.beat_tag ?? ""));
      if (preferred && normalizeWhitespace(String(preferred?.beat_tag ?? "")) === chosenBeat) return preferred;
      if (alternate && normalizeWhitespace(String(alternate?.beat_tag ?? "")) === chosenBeat) return alternate;
      return preferred ?? alternate ?? null;
    };

    for (const entry of firstScenes) {
      if (!entry || typeof entry !== "object") continue;
      const spread = Number((entry as any).spread);
      if (Number.isFinite(spread)) firstSceneBySpread.set(spread, entry);
    }
    for (const entry of secondScenes) {
      if (!entry || typeof entry !== "object") continue;
      const spread = Number((entry as any).spread);
      if (Number.isFinite(spread)) secondSceneBySpread.set(spread, entry);
    }
    for (const entry of firstSummaries) {
      if (!entry || typeof entry !== "object") continue;
      const spread = Number((entry as any).spread);
      if (Number.isFinite(spread)) firstSummaryBySpread.set(spread, entry);
    }
    for (const entry of secondSummaries) {
      if (!entry || typeof entry !== "object") continue;
      const spread = Number((entry as any).spread);
      if (Number.isFinite(spread)) secondSummaryBySpread.set(spread, entry);
    }

    const scenes: unknown[] = [];
    const scene_summaries: unknown[] = [];
    for (let spread = 1; spread <= params.totalPages; spread += 1) {
      const scene = chooseScene(spread);
      if (scene) scenes.push(scene);
      const summary = chooseSummary(spread, scene);
      if (summary) scene_summaries.push(summary);
    }

    return {
      ...firstV3,
      ...secondV3,
      type: "STORY_JSON_V3",
      scenes,
      scene_summaries,
      climax_spreads: Array.from(
        new Set([
          ...(Array.isArray(firstV3.climax_spreads) ? firstV3.climax_spreads : []),
          ...(Array.isArray(secondV3.climax_spreads) ? secondV3.climax_spreads : [])
        ])
      )
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value))
        .sort((a, b) => a - b)
    };
  }
  const firstPages = Array.isArray(first.pages) ? first.pages : [];
  const secondPages = Array.isArray(second.pages) ? second.pages : [];
  const firstSummaries = Array.isArray(first.page_summaries) ? first.page_summaries : [];
  const secondSummaries = Array.isArray(second.page_summaries) ? second.page_summaries : [];

  const pageByNum = new Map<number, unknown>();
  for (const entry of firstPages) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
    if (!Number.isFinite(page)) continue;
    if (page <= params.splitPage) pageByNum.set(page, entry);
  }
  for (const entry of secondPages) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
    if (!Number.isFinite(page)) continue;
    if (page > params.splitPage) pageByNum.set(page, entry);
  }
  for (const entry of firstPages) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
    if (!Number.isFinite(page)) continue;
    if (!pageByNum.has(page)) pageByNum.set(page, entry);
  }
  for (const entry of secondPages) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
    if (!Number.isFinite(page)) continue;
    if (!pageByNum.has(page)) pageByNum.set(page, entry);
  }

  const mergedPages: unknown[] = [];
  for (let page = 1; page <= params.totalPages; page += 1) {
    const entry = pageByNum.get(page);
    if (entry) mergedPages.push(entry);
  }

  const summaryByNum = new Map<number, unknown>();
  for (const entry of firstSummaries) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
    if (!Number.isFinite(page)) continue;
    if (page <= params.splitPage) summaryByNum.set(page, entry);
  }
  for (const entry of secondSummaries) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
    if (!Number.isFinite(page)) continue;
    if (page > params.splitPage) summaryByNum.set(page, entry);
  }
  for (const entry of firstSummaries) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
    if (!Number.isFinite(page)) continue;
    if (!summaryByNum.has(page)) summaryByNum.set(page, entry);
  }
  for (const entry of secondSummaries) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
    if (!Number.isFinite(page)) continue;
    if (!summaryByNum.has(page)) summaryByNum.set(page, entry);
  }
  const mergedSummaries: unknown[] = [];
  for (let page = 1; page <= params.totalPages; page += 1) {
    const entry = summaryByNum.get(page);
    if (entry) mergedSummaries.push(entry);
  }

  return {
    ...first,
    ...second,
    pages: mergedPages.length ? mergedPages : firstPages,
    page_summaries: mergedSummaries.length ? mergedSummaries : firstSummaries
  };
}

function promptMetaFromText(text: string) {
  const sectionIds = Array.from(text.matchAll(/^###\s+([^#\n]+?)\s+###$/gm)).map((m) => m[1]?.trim() ?? "");
  const versionMatch = text.match(/PROMPT_SPEC_VERSION:\s*([A-Za-z0-9._-]+)/);
  const version = versionMatch?.[1] ?? "unknown";
  const hash = createHash("sha256").update(text).digest("hex");
  return {
    version,
    mode: String(process.env.PROMPT_MODE ?? "dev"),
    hash,
    charLen: text.length,
    sectionIds
  };
}

function formatStoryEngineV2Invalid(validation: {
  errors: string[];
  underMinPages: number[];
  overMaxPages: number[];
  depthIssues: string[];
}) {
  const parts: string[] = [];
  if (validation.errors.length) {
    parts.push(...validation.errors.slice(0, 8));
  }
  if (validation.underMinPages.length) {
    parts.push(`WORD_UNDER_MIN@${compactPageList(validation.underMinPages)}`);
  }
  if (validation.overMaxPages.length) {
    parts.push(`WORD_OVER_MAX@${compactPageList(validation.overMaxPages)}`);
  }
  if (validation.depthIssues.length) {
    parts.push(`DEPTH@${validation.depthIssues.slice(0, 6).join(",")}`);
  }
  return parts.length ? parts.join("; ") : "unknown Story Engine V2 validation failure";
}

function attachStoryCandidateToError(
  err: Error,
  candidate: StoryOutput,
  validation: {
    errors: string[];
    underMinPages: number[];
    overMaxPages: number[];
    depthIssues: string[];
  },
  debug: StoryGenerationDebugSnapshot | null
) {
  (err as any).storyCandidate = candidate;
  (err as any).storyValidation = {
    errors: [...validation.errors],
    underMinPages: [...validation.underMinPages],
    overMaxPages: [...validation.overMaxPages],
    depthIssues: [...validation.depthIssues]
  };
  if (debug) {
    (err as any).storyDebug = debug;
  }
  return err;
}

function extractSpreadNumbersFromText(text: string): number[] {
  const numbers = Array.from(
    new Set(
      Array.from(String(text ?? "").matchAll(/\b([1-9]|1[0-2])\b/g))
        .map((match) => Number(match[1]))
        .filter((value) => Number.isFinite(value) && value >= 1 && value <= 12)
    )
  );
  return numbers.sort((a, b) => a - b);
}

function inferRepairSpreadsFromIssueText(issue: string): number[] {
  const normalized = String(issue ?? "").toUpperCase();
  if (!normalized) return [];
  if (normalized.includes("MISSING_SUBTLE_OPENING") || normalized.includes("ENDING_SUBTLE_OPENING_MISSING")) {
    return [12];
  }
  if (normalized.includes("MISSING_FAILED_ATTEMPT")) {
    return [7, 8, 9];
  }
  if (normalized.includes("MISSING_DECISION") || normalized.includes("FEAR_DECISION_ACTION_MISSING")) {
    return [10];
  }
  if (normalized.includes("FEAR_TRIGGER_MISSING")) {
    return [7];
  }
  if (normalized.includes("SYMBOL_MISSING_EARLY")) {
    return [1];
  }
  return [];
}

function collectRepairIssueSpreads(issues: string[]): number[] {
  const spreads = new Set<number>();
  for (const issue of issues) {
    for (const spread of extractSpreadNumbersFromText(issue)) {
      spreads.add(spread);
    }
    if (!extractSpreadNumbersFromText(issue).length) {
      for (const spread of inferRepairSpreadsFromIssueText(issue)) {
        spreads.add(spread);
      }
    }
  }
  return [...spreads].sort((a, b) => a - b);
}

export function collectRepairTargetSpreads(params: {
  candidate: StoryOutput;
  blockingErrors: string[];
  depthIssues: string[];
  underMinPages?: number[];
  overMaxPages?: number[];
}): number[] {
  const spreads = new Set<number>();
  for (const page of [...(params.underMinPages ?? []), ...(params.overMaxPages ?? [])]) {
    if (Number.isFinite(page) && page >= 1 && page <= 12) spreads.add(page);
  }
  for (const spread of collectRepairIssueSpreads([...params.blockingErrors, ...params.depthIssues])) {
    spreads.add(spread);
  }
  if (!spreads.size) {
    return params.candidate.scenes.slice(-1).map((scene) => scene.spread);
  }
  return [...spreads].sort((a, b) => a - b);
}

export function mergeRepairCandidatePreservingHealthySpreads(params: {
  original: StoryOutput;
  repaired: StoryOutput;
  targetSpreads: number[];
  minWordsPerSpread?: number;
  densityCriticalSpreads?: number[];
  explicitIssueSpreads?: number[];
}): StoryOutput {
  const targetSet = new Set(params.targetSpreads);
  const densityCriticalSet = new Set(params.densityCriticalSpreads ?? []);
  const explicitIssueSet = new Set(params.explicitIssueSpreads ?? []);
  const minWordsPerSpread = Math.max(1, Math.trunc(params.minWordsPerSpread ?? 0));
  const originalScenes = new Map(params.original.scenes.map((scene) => [scene.spread, scene]));
  const originalSummaries = new Map(
    params.original.scene_summaries.map((summary) => [summary.spread, summary])
  );
  const sceneStats = (scene: StoryOutput["scenes"][number]) => {
    const words = countWords(joinSceneBlocks(scene.blocks));
    return {
      words,
      blockCount: scene.blocks.length,
      schemaSafe: scene.blocks.length >= 3 && scene.blocks.length <= 6,
      meetsMin: minWordsPerSpread <= 0 || words >= minWordsPerSpread
    };
  };
  const mergedScenes = params.repaired.scenes.map((scene) => {
    const original = originalScenes.get(scene.spread);
    if (!original) return scene;
    if (!targetSet.has(scene.spread)) return original;
    const originalStats = sceneStats(original);
    const repairedStats = sceneStats(scene);
    if (!repairedStats.schemaSafe) {
      return original;
    }
    const isDensityCritical = densityCriticalSet.has(scene.spread);
    const isExplicitIssue = explicitIssueSet.has(scene.spread);
    if (!isDensityCritical && !isExplicitIssue) return original;
    if (isDensityCritical) {
      if (repairedStats.words < originalStats.words) return original;
      if (repairedStats.meetsMin) return scene;
      if (repairedStats.words >= originalStats.words) return scene;
      return original;
    }
    const maxAllowedShortening = Math.max(18, Math.floor(originalStats.words * 0.15));
    if (repairedStats.words + maxAllowedShortening < originalStats.words) {
      return original;
    }
    if (originalStats.meetsMin && !repairedStats.meetsMin) return original;
    return scene;
  });
  const mergedSummaries = params.repaired.scene_summaries.map((summary) =>
    targetSet.has(summary.spread) ? summary : (originalSummaries.get(summary.spread) ?? summary)
  );
  return withCompatMirrorsV3({
    ...params.repaired,
    scenes: mergedScenes,
    scene_summaries: mergedSummaries,
    book: {
      total_spreads: params.repaired.book.total_spreads,
      physical_pages: params.repaired.book.physical_pages,
      pegi_level: params.repaired.book.pegi_level
    }
  });
}

export function preserveUntargetedRepairSourceExact(params: {
  original: StoryOutput;
  repaired: StoryOutput;
  targetSpreads: number[];
}): StoryOutput {
  const targetSet = new Set(params.targetSpreads);
  const originalSceneMap = new Map(params.original.scenes.map((scene) => [scene.spread, scene]));
  const originalSummaryMap = new Map(
    params.original.scene_summaries.map((summary) => [summary.spread, summary])
  );
  const originalPageMap = new Map(params.original.pages.map((page) => [page.page, page]));

  const scenes = params.repaired.scenes.map((scene) =>
    targetSet.has(scene.spread) ? scene : (originalSceneMap.get(scene.spread) ?? scene)
  );
  const scene_summaries = params.repaired.scene_summaries.map((summary) =>
    targetSet.has(summary.spread) ? summary : (originalSummaryMap.get(summary.spread) ?? summary)
  );
  const pages = params.repaired.pages.map((page) =>
    targetSet.has(page.page) ? page : (originalPageMap.get(page.page) ?? page)
  );

  return syncCompatTextIntoScenes({
    ...params.repaired,
    scenes,
    scene_summaries,
    pages
  } as StoryOutput);
}

function buildStoryRepairPrompt(params: {
  locale: string;
  candidate: StoryOutput;
  passionLabels: Array<string | null | undefined>;
  targetSpreads: number[];
  blockingErrors: string[];
  depthIssues: string[];
  underMinPages?: number[];
  overMaxPages?: number[];
}) {
  const languageBlock = params.locale.startsWith("fr")
    ? "Toute la sortie doit etre en fr. N'utilise aucune phrase dans une autre langue."
    : "Keep the whole output in the requested locale.";
  const passionDisciplineBlock = resolveRepairPassionDisciplineBlock({
    locale: params.locale,
    candidate: params.candidate,
    passionLabels: params.passionLabels
  });
  const exactEndingBlock = params.locale.startsWith("fr")
    ? [
        'For spread 12 in FR, keep an explicit subtle opening line equivalent to: "Au loin, une autre aube laisse encore quelque chose a apprendre."',
        'For spread 12 in FR, keep an explicit direction-symbol callback line equivalent to: "Le meme repere revient encore: {directionSymbol}."'
      ].join("\n")
    : [
        'For spread 12, keep an explicit subtle opening line equivalent to: "Another dawn waits quietly, with more room to learn."',
        'For spread 12, keep an explicit direction-symbol callback line equivalent to: "The same landmark returns: {directionSymbol}."'
      ].join("\n");
  const issuesBlock = params.blockingErrors.map((issue) => `- ${issue}`).join("\n");
  const preserveBlock = params.locale.startsWith("fr")
    ? [
        `Corrige en priorite les spreads suivants: ${params.targetSpreads.join(", ")}.`,
        "Ne reecris pas les spreads sains.",
        "Pour chaque spread hors cible, recopie le texte existant presque mot pour mot.",
        "Pour tout spread non liste, preserve le nombre de blocs et la densite generale deja presentes.",
        "N'ecourte jamais un spread sain pour faire rentrer la reparation."
      ].join("\n")
    : [
        `Prioritize these spreads for repair: ${params.targetSpreads.join(", ")}.`,
        "Do not rewrite healthy spreads.",
        "For every spread outside the target list, copy the existing text almost verbatim.",
        "For every spread not listed, preserve the existing block count and overall density.",
        "Never shorten a healthy spread just to make the repair fit."
      ].join("\n");
  const depthBlock = params.depthIssues.length
    ? `\n### depth_issues ###\n${params.depthIssues.map((issue) => `- ${issue}`).join("\n")}`
    : "";
  const candidateJson = JSON.stringify(params.candidate, null, 2);
  return [
    "### stage_repair ###",
    "Stage=repair. Repair only the targeted spreads so local validation passes.",
    "Return strict JSON only. No markdown. No prose outside JSON.",
    "Return a repair patch object only, not the full book.",
    'Schema exact: {"scenes":[...],"scene_summaries":[...optional...]}',
    "Each returned scene must keep its original spread number and valid 3-6 blocks.",
    "For every targeted spread, keep at least the same narrative density and roughly the same amount of text as before repair.",
    "Do not shorten a targeted spread. If a spread was already thin, expand it rather than compress it.",
    "Do not add extra fields. Do not include healthy spreads. Fix only what blocks validation.",
    "If a failed-attempt is missing in spreads 7-9, add a concrete setback/resistance and a visible hesitation inside those spreads.",
    "If spread 7 is under the minimum word count, expand spread 7 first with concrete sensory/action detail. Do not shorten spread 7.",
    "If the resolution must echo the selected direction symbol, add a subtle final callback in spread 12 that echoes the earlier direction cue naturally.",
    "If the ending lacks a subtle opening toward future growth, add one quiet final movement in spread 12 that suggests more can still be learned tomorrow, without sequel-bait or marketing language.",
    "In spread 12, keep both the direction-symbol echo and the subtle future opening in the final JSON. Do not remove them in cleanup.",
    exactEndingBlock,
    "Preserve 3-6 blocks per spread and keep the prose premium, in-world, and non-meta.",
    languageBlock,
    passionDisciplineBlock,
    preserveBlock,
    "",
    "### blocking_issues ###",
    issuesBlock,
    depthBlock,
    "",
    "### current_candidate_json ###",
    candidateJson
  ].join("\n");
}

function titleCaseLabel(value: string): string {
  return normalizeWhitespace(value)
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function resolveRepairPassionDisciplineBlock(params: {
  locale: string;
  candidate: StoryOutput;
  passionLabels: Array<string | null | undefined>;
}): string {
  const labels = Array.from(
    new Set(
      params.passionLabels
        .map((label) => titleCaseLabel(String(label ?? "")))
        .filter(Boolean)
    )
  );
  const storyText = params.candidate.pages.map((page) => page.text ?? "").join("\n");
  const counts = labels.map((label) => {
    const matches = storyText.match(new RegExp(`\\b${escapeRegExp(label)}\\b`, "gi"));
    return { label, count: matches?.length ?? 0 };
  });
  const countedBlock = counts
    .map(({ label, count }) =>
      params.locale.startsWith("fr")
        ? `- Label passion "${label}" : ${count} occurrence(s) actuelles dans le candidat.`
        : `- Passion label "${label}": ${count} current occurrence(s) in the candidate.`
    )
    .join("\n");
  const cappedLabels = counts.filter(({ count }) => count >= 2).map(({ label }) => label);

  if (params.locale.startsWith("fr")) {
    return [
      "N'utilise jamais un label de passion comme slogan repetitif.",
      "Chaque label de passion explicite peut apparaitre au maximum 2 fois dans tout le JSON final.",
      countedBlock,
      cappedLabels.length
        ? `Les labels suivants sont deja au plafond ou au-dessus: ${cappedLabels.join(", ")}. Ne les reutilise plus nulle part dans la reparation.`
        : "Si un label atteint 2 occurrences, n'ajoute plus aucune occurrence supplementaire.",
      "Pour les passions, remplace le label litteral par des objets, gestes, outils, textures ou details concrets lies a cette passion.",
      "Exemple: au lieu de repeter Pirates, utilise voile, carte, boussole, cordage, pont, ecume, cap, sillage.",
      "Exemple: au lieu de repeter Bricolage, utilise ciseaux, colle, papier, carton, ficelle, atelier, plier, assembler."
    ]
      .filter(Boolean)
      .join("\n");
  }

  return [
    "Never use a passion label as repetitive slogan text.",
    "Each explicit passion label may appear at most 2 times in the final JSON.",
    countedBlock,
    cappedLabels.length
      ? `These labels are already at or above the cap: ${cappedLabels.join(", ")}. Do not use them again anywhere in the repair.`
      : "If a label already appears 2 times, do not add any further literal occurrence.",
    "For passions, replace the literal label with concrete objects, gestures, tools, textures, or in-world details tied to that passion.",
    "Example: instead of repeating Pirates, use sail, map, compass, rope, deck, foam, heading, wake.",
    "Example: instead of repeating Crafts, use scissors, glue, paper, cardboard, string, workshop, fold, assemble."
  ]
    .filter(Boolean)
    .join("\n");
}

function hasQualityFailureTemplateLeak(story: StoryOutput): boolean {
  return inspectTemplateLeakReasons(story).length > 0;
}

function inspectTemplateLeakReasons(story: StoryOutput): string[] {
  const all = story.pages.map((p) => p.text ?? "").join("\n");
  const notes = String((story as any)?.safety?.notes ?? "");
  const reasons: string[] = [];
  if (notes.toLowerCase().includes("fallback")) reasons.push("safety.notes=fallback");
  const patterns = [
    { key: "english_template", pattern: /\bThe rhythm\b/i },
    { key: "template_handlebars", pattern: /{{[^}]*}}/ },
    { key: "count_breaths", pattern: /\bcount three (?:calm )?breaths\b/i },
    { key: "generic_child_step_en", pattern: /\bthe child watches, breathes, then takes one chosen step\b/i },
    { key: "generic_child_step_fr", pattern: /\bl'enfant observe le lieu et choisit son rythme\b/i },
    { key: "generic_cap_fr", pattern: /\bil avance avec prudence et garde son cap\b/i },
    { key: "imaginary_voice_meta", pattern: /\bDans son imagination,\s*\*/i },
    { key: "scene_edge_meta", pattern: /\breste en lisiere de la scene\b/i },
    { key: "utility_template_fr", pattern: /\bAu bon moment, l'enfant utiliser\b/i },
    { key: "echo_template_fr", pattern: /\bEn echo final\b/i }
  ];
  for (const { key, pattern } of patterns) {
    if (pattern.test(all)) reasons.push(key);
  }
  return reasons;
}

export async function generateStory(params: {
  generationInput: GenerationInputV1;
  llm?: LLMProvider;
  seasonAddon?: string;
  continuityBlock?: string;
  seedSource?: string;
  variationSeed?: string;
  variationPack?: VariationPack;
  traceContext?: { orderId?: string; runId?: string };
  onLlmCallEvent?: (event: StoryLlmCallEvent) => Promise<void> | void;
}): Promise<StoryOutput> {
  const llm =
    params.llm ??
    createLLMProvider({
      provider: env.LLM_PROVIDER,
      apiKey: env.OPENAI_API_KEY,
      baseUrl: env.OPENAI_BASE_URL,
      model: env.OPENAI_MODEL,
      timeoutMs: env.LLM_TIMEOUT_MS
    });

  const totalSpreads = 12;
  const physicalPages = 24;
  const languagePrimary = String(params.generationInput.languages.primary ?? "fr")
    .trim()
    .toLowerCase();
  const densityProfile = ageProfile(params.generationInput.child.age);
  const hardWordTolerance = 25;
  const mustIncludeAliases = createMustIncludeAliasMap(params.generationInput);
  const warnings: StoryWarningItem[] = [];
  const rawStageOutputs: string[] = [];
  const parsedStageOutputs: Record<string, unknown> = {};
  const seedBase = params.variationSeed
    ? params.variationSeed
    : `${normalizeSeedSource(params.seedSource)}:${env.SEED_SALT ?? "dev"}`;
  const seasonTag = (() => {
    const raw = (params.seasonAddon ?? "").toUpperCase();
    if (raw.includes("NOEL")) return "NOEL";
    if (raw.includes("HALLOWEEN")) return "HALLOWEEN";
    return null;
  })();
  const baseVariationPack =
    params.variationPack ??
    buildVariationPack({
      seed: seedBase,
      bump: 0,
      totalPages: params.generationInput.book.totalPages,
      ageMode: params.generationInput.aging.mode,
      universeId: params.generationInput.narrative.universeCategory ?? "",
      seasonId: seasonTag
    });
  const variationBlock = formatVariationBlock(baseVariationPack);
  const basePrompt = buildStoryPrompt(
    params.generationInput,
    params.seasonAddon,
    params.continuityBlock,
    variationBlock
  );
  const traceContext = {
    ...(params.traceContext?.orderId ? { orderId: params.traceContext.orderId } : {}),
    ...(params.traceContext?.runId ? { runId: params.traceContext.runId } : {})
  };
  const planSummarySchema = storySceneSummarySchema.extend({
    target_word_range: z
      .object({
        min: z.number().int().positive(),
        max: z.number().int().positive()
      })
      .strict()
  });
  const planSchema = z
    .object({
      type: z.literal("PLAN_JSON").optional(),
      title: z.string().min(1).optional(),
      scene_summaries: z.array(planSummarySchema).length(totalSpreads),
      climax_spreads: z.array(z.number().int().min(1).max(totalSpreads)).min(1).max(2).optional(),
      final_badge: z.string().min(1).optional(),
      closing_mantra: z.string().min(1).optional()
    })
    .strict();
  const stageSceneSchema = z
    .object({
      spread: z.number().int().min(1).max(totalSpreads),
      beat_tag: z.enum(["intro", "explore", "challenge", "bond", "climax", "resolution"]).optional(),
      blocks: z.union([z.array(z.string().min(1)).min(1), z.string().min(1)]).optional(),
      text: z.string().min(1).optional(),
      secondary_echo: z.string().nullable().optional()
    })
    .passthrough();
  const stageImageDirectiveSchema = partialImageDirectiveSchema.extend({
    spread: z.number().int().min(1).max(totalSpreads)
  });
  const segmentSchema = z
    .object({
      scenes: z.array(stageSceneSchema).min(1),
      scene_summaries: z.array(storySceneSummarySchema).optional(),
      image_directives: z.array(stageImageDirectiveSchema).optional()
    })
    .strict();
  type PlanOutput = z.infer<typeof planSchema>;
  type SegmentOutput = z.infer<typeof segmentSchema>;
  type StageName =
    | "plan"
    | "write_1_4"
    | "write_5_8"
    | "write_9_12"
    | "density_repair"
    | "boundary_repair";

  const targetRangeForSpread = (spread: number) => {
    const min = densityProfile.minWordsPerSpread;
    const max = densityProfile.maxWordsPerSpread;
    if (densityProfile.bucket === "AGE_3_5") {
      if (spread <= 6) {
        return { min: min + 10, max: max + 10 };
      }
      if (spread <= 11) {
        return { min: min + 5, max: max + 5 };
      }
    }
    if (spread === 12) {
      return { min: Math.max(80, min - 20), max };
    }
    return { min, max };
  };

  const storageHardWindow =
    params.generationInput.aging.mode === "COCON"
      ? { min: 80, max: 185 }
      : params.generationInput.aging.mode === "HEROIQUE"
      ? { min: 210, max: 355 }
      : { min: 125, max: 265 };

  const emitStageLog = (
    event:
      | "PLAN_OK"
      | "WRITE_1_4_OK"
      | "WRITE_5_8_OK"
      | "WRITE_9_12_OK"
      | "DENSITY_REPAIR_OK"
      | "BOUNDARY_REPAIR_OK"
      | "BOUNDARY_REPAIR_SKIPPED"
      | "LOCAL_STORAGE_STABILIZE_OK"
      | "LOCAL_STORAGE_RETRY_OK",
    extra: Record<string, unknown> = {}
  ) => {
    console.log(
      JSON.stringify({
        event,
        ...traceContext,
        ...extra
      })
    );
  };

  const buildWarning = (
    stage: StoryWarningItem["stage"],
    code: string,
    message: string,
    spread?: number
  ): StoryWarningItem => ({ stage, code, message, ...(typeof spread === "number" ? { spread } : {}) });

  const callStage = async <T>(
    stage: StageName,
    userPromptText: string,
    parseRaw: (raw: string) => T
  ): Promise<{ parsed: T; rawText: string; promptMeta: ReturnType<typeof promptMetaFromText> }> => {
    const promptMeta = promptMetaFromText(userPromptText);
    assertNoForbiddenTerms(`story.${stage}.system`, basePrompt.system);
    assertNoForbiddenTerms(`story.${stage}.user`, userPromptText);
    const requestId = randomUUID();
    const timeoutMs = env.LLM_TIMEOUT_MS;
    const startedAt = Date.now();
    console.log(
      JSON.stringify({
        event: "provider_call_start",
        provider: "llm:generic",
        stage,
        requestId,
        attempt: 1,
        timeoutMs,
        ...traceContext
      })
    );
    await params.onLlmCallEvent?.({
      phase: "start",
      stage,
      provider: "generic_llm",
      requestId,
      attempt: 1,
      timeoutMs,
      ...traceContext
    });
    try {
      const rawText = await llm.generate({
        system: basePrompt.system,
        user: userPromptText,
        timeoutMs,
        retryAttempts: 1
      });
      const parsed = parseRaw(rawText);
      const durationMs = Date.now() - startedAt;
      console.log(
        JSON.stringify({
          event: "provider_call_ok",
          provider: "llm:generic",
          stage,
          requestId,
          attempt: 1,
          durationMs,
          ...traceContext
        })
      );
      await params.onLlmCallEvent?.({
        phase: "success",
        stage,
        provider: "generic_llm",
        requestId,
        attempt: 1,
        timeoutMs,
        durationMs,
        ...traceContext
      });
      rawStageOutputs.push(`### ${stage} ###\n${rawText}`);
      parsedStageOutputs[stage] = parsed as unknown;
      return { parsed, rawText, promptMeta };
    } catch (error: any) {
      const durationMs = Date.now() - startedAt;
      console.log(
        JSON.stringify({
          event: "provider_call_error",
          provider: "llm:generic",
          stage,
          requestId,
          attempt: 1,
          durationMs,
          errorCode: String(error?.code ?? error?.status ?? "unknown"),
          errorMessage: String(error?.message ?? "Unknown error"),
          ...traceContext
        })
      );
      await params.onLlmCallEvent?.({
        phase: "error",
        stage,
        provider: "generic_llm",
        requestId,
        attempt: 1,
        timeoutMs,
        durationMs,
        errorCode: String(error?.code ?? error?.status ?? "unknown"),
        errorMessage: String(error?.message ?? "Unknown error"),
        ...traceContext
      });
      throw error;
    }
  };

  const buildPlanFallback = (): PlanOutput => ({
    type: "PLAN_JSON",
    title: buildFallbackStoryTitle(params.generationInput),
    scene_summaries: Array.from({ length: totalSpreads }, (_, index) => ({
      spread: index + 1,
      beat_tag: expectedBeatTagForSpread(index + 1),
      short_summary: `Spread ${index + 1}`,
      must_include: index === 11 ? ["HERO", "FINAL_BADGE"] : ["HERO"],
      target_word_range: targetRangeForSpread(index + 1)
    })),
    climax_spreads: [10, 11],
    final_badge: params.generationInput.symbolism.finalBadge ?? undefined,
    closing_mantra: params.generationInput.anchors.parent.phraseRefuge ?? "Un pas, puis un autre."
  });

  const parsePlanPayload = (raw: string): PlanOutput => {
    const candidates = parseJsonCandidates(raw);
    let lastIssue: unknown = null;
    for (const candidate of candidates) {
      try {
        const payload = candidate.parsed;
        if (payload && typeof payload === "object" && (payload as Record<string, unknown>).type === "STORY_JSON_V3") {
          const story = storyOutputV3Schema.parse(stripCompatMirrorsFromV3Candidate(payload));
          return planSchema.parse({
            type: "PLAN_JSON",
            title: story.title,
            scene_summaries: story.scene_summaries.map((summary) => ({
              ...summary,
              target_word_range: targetRangeForSpread(summary.spread)
            })),
            climax_spreads: story.climax_spreads,
            final_badge: story.final_badge,
            closing_mantra: story.closing_mantra
          });
        }
        const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
        return planSchema.parse({
          ...record,
          type: "PLAN_JSON",
          title:
            typeof record.title === "string" && record.title.trim()
              ? record.title
              : buildFallbackStoryTitle(params.generationInput),
          scene_summaries: Array.isArray(record.scene_summaries)
            ? record.scene_summaries.map((summary, index) => ({
                ...(summary as Record<string, unknown>),
                spread:
                  typeof (summary as Record<string, unknown>).spread === "number"
                    ? (summary as Record<string, unknown>).spread
                    : index + 1,
                beat_tag:
                  typeof (summary as Record<string, unknown>).beat_tag === "string"
                    ? (summary as Record<string, unknown>).beat_tag
                    : expectedBeatTagForSpread(index + 1),
                target_word_range:
                  (summary as Record<string, unknown>).target_word_range ?? targetRangeForSpread(index + 1)
              }))
            : buildPlanFallback().scene_summaries,
          climax_spreads: Array.isArray(record.climax_spreads) ? record.climax_spreads : [10, 11],
          final_badge:
            typeof record.final_badge === "string" && record.final_badge.trim()
              ? record.final_badge
              : params.generationInput.symbolism.finalBadge,
          closing_mantra:
            typeof record.closing_mantra === "string" && record.closing_mantra.trim()
              ? record.closing_mantra
              : params.generationInput.anchors.parent.phraseRefuge ?? "Un pas, puis un autre."
        });
      } catch (error) {
        lastIssue = error;
      }
    }
    throw lastIssue ?? new Error("PLAN_JSON_INVALID");
  };

  const parseSegmentPayload = (raw: string, spreads: number[]): SegmentOutput => {
    const spreadSet = new Set(spreads);
    const candidates = parseJsonCandidates(raw);
    let lastIssue: unknown = null;
    const normalizeStageSceneSummaries = (source: unknown, pageField: "spread" | "page") =>
      Array.isArray(source)
        ? source
            .filter((summary) => spreadSet.has(Number((summary as Record<string, unknown>)[pageField])))
            .map((summary) => {
              const record = summary as Record<string, unknown>;
              const spread = Number(record[pageField]);
              return {
                ...record,
                spread,
                beat_tag:
                  typeof record.beat_tag === "string" && record.beat_tag
                    ? record.beat_tag
                    : expectedBeatTagForSpread(spread),
                must_include: normalizeMustIncludeValue(record.must_include, mustIncludeAliases)
              };
            })
        : undefined;
    const salvageSegmentScenes = (value: unknown) => {
      const sourceScenes = Array.isArray(value) ? value : [];
      return sourceScenes
        .filter((scene) => {
          const spread = Number((scene as Record<string, unknown>)?.spread);
          return spreadSet.has(spread);
        })
        .map((scene) => {
          const record = scene as Record<string, unknown>;
          const spread = Number(record.spread);
          const rawBlocks = Array.isArray(record.blocks)
            ? record.blocks.map((block) => normalizeWhitespace(String(block ?? ""))).filter(Boolean)
            : [];
          const mergedText = rawBlocks.length ? joinSceneBlocks(rawBlocks) : "";
          const blocks = mergedText
            ? salvageSceneBlocksForSchema(splitTextIntoSceneBlocks(mergedText, spread), spread)
            : salvageSceneBlocksForSchema(rawBlocks, spread);
          return {
            ...record,
            spread,
            beat_tag:
              typeof record.beat_tag === "string" && record.beat_tag
                ? record.beat_tag
                : expectedBeatTagForSpread(spread),
            secondary_echo: "secondary_echo" in record ? record.secondary_echo : null,
            blocks
          };
        });
    };
    const parsePartialStorySegmentPayload = (payload: Record<string, unknown>) => {
      const pages = Array.isArray(payload.pages) ? payload.pages : [];
      const scenes =
        Array.isArray(payload.scenes) && payload.scenes.length
          ? salvageSegmentScenes(payload.scenes)
          : salvageSegmentScenes(
              pages.map((page) => ({
                spread: (page as Record<string, unknown>).page ?? (page as Record<string, unknown>).spread,
                beat_tag: (page as Record<string, unknown>).beat_tag,
                text: (page as Record<string, unknown>).text,
                secondary_echo: (page as Record<string, unknown>).secondary_echo
              }))
            );
      return segmentSchema.parse({
        scenes,
        scene_summaries:
          normalizeStageSceneSummaries(payload.scene_summaries, "spread") ??
          normalizeStageSceneSummaries(payload.page_summaries, "page"),
        image_directives: Array.isArray(payload.image_directives)
          ? payload.image_directives.filter((directive) =>
              spreadSet.has(Number((directive as Record<string, unknown>).spread))
            )
          : undefined
      });
    };
    for (const candidate of candidates) {
      try {
        const payload = candidate.parsed;
        if (payload && typeof payload === "object" && (payload as Record<string, unknown>).type === "STORY_JSON_V3") {
          try {
            const story = parseV3CandidateWithSchemaSalvage(stripCompatMirrorsFromV3Candidate(payload));
            return segmentSchema.parse({
              scenes: story.scenes.filter((scene: (typeof story.scenes)[number]) => spreadSet.has(scene.spread)),
              scene_summaries: story.scene_summaries.filter(
                (summary: (typeof story.scene_summaries)[number]) => spreadSet.has(summary.spread)
              ),
              image_directives: Array.isArray(story.image_directives)
                ? story.image_directives.filter((directive: CanonicalImageDirective) =>
                    spreadSet.has(directive.spread)
                  )
                : undefined
            });
          } catch {
            return parsePartialStorySegmentPayload(payload as Record<string, unknown>);
          }
        }
        if (Array.isArray(payload)) {
          return segmentSchema.parse({ scenes: salvageSegmentScenes(payload) });
        }
        const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
        const scenes = salvageSegmentScenes(Array.isArray(record.scenes) ? record.scenes : []);
        return segmentSchema.parse({
          scenes,
          scene_summaries: normalizeStageSceneSummaries(record.scene_summaries, "spread"),
          image_directives: Array.isArray(record.image_directives)
            ? record.image_directives.filter((directive) =>
                spreadSet.has(Number((directive as Record<string, unknown>).spread))
              )
            : undefined
        });
      } catch (error) {
        lastIssue = error;
      }
    }
    throw lastIssue ?? new Error("SEGMENT_JSON_INVALID");
  };

  const sanitizeAndNormalizeScene = (
    stage: StoryWarningItem["stage"],
    sceneLike: Record<string, unknown>,
    plan: PlanOutput
  ) => {
    const spread = Number(sceneLike.spread);
    const planSummary = plan.scene_summaries.find((item) => item.spread === spread);
    if (!Number.isFinite(spread) || spread < 1 || spread > totalSpreads || !planSummary) {
      throw new Error(`MISSING_SPREAD_${spread}`);
    }
    const rawText = Array.isArray(sceneLike.blocks)
      ? (sceneLike.blocks as unknown[]).map((block) => String(block ?? "")).join("\n\n")
      : typeof sceneLike.blocks === "string"
      ? sceneLike.blocks
      : typeof sceneLike.text === "string"
      ? sceneLike.text
      : "";
    const sanitized = sanitizeNarrativeText(rawText, languagePrimary);
    const cleanedText = normalizeWhitespace(sanitized.text);
    if (!cleanedText) {
      throw new Error(`EMPTY_SCENE_${spread}`);
    }
    if (hasMetaLeak(cleanedText)) {
      throw new Error(`META_LEAK@${spread}`);
    }
    if (languagePrimary.startsWith("fr") && hasEnglishLeak(cleanedText, languagePrimary)) {
      throw new Error(`ENGLISH_LEAK@${spread}`);
    }
    const split = salvageSceneBlocksForSchema(splitTextIntoSceneBlocks(cleanedText, spread), spread)
      .map((block) => normalizeWhitespace(block))
      .filter(Boolean);
    if (split.length < 3 || split.length > 6) {
      throw new Error(`INVALID_BLOCK_COUNT@${spread}`);
    }
    const joined = joinSceneBlocks(split);
    const wordCount = countWords(joined);
    const target = planSummary.target_word_range;
    if (wordCount < target.min - hardWordTolerance || wordCount > target.max + hardWordTolerance) {
      warnings.push(
        buildWarning(
          stage,
          "WORD_RANGE_HARD",
          `spread ${spread} words ${wordCount} far outside target ${target.min}-${target.max}`,
          spread
        )
      );
    }
    const canDeferToBoundaryRepair =
      (stage === "write_1_4" || stage === "write_5_8" || stage === "write_9_12") &&
      isBoundaryRepairSpread(spread);
    if (wordCount < target.min && !canDeferToBoundaryRepair) {
      throw new Error(`FAILED_QUALITY: spread ${spread} under target min ${target.min} after local cleanup`);
    }
    if (wordCount < target.min || wordCount > target.max) {
      warnings.push(
        buildWarning(
          stage,
          "WORD_RANGE_SOFT",
          `spread ${spread} words ${wordCount} outside target ${target.min}-${target.max}`,
          spread
        )
      );
    }
    return storySceneSchema.parse({
      spread,
      beat_tag:
        typeof sceneLike.beat_tag === "string" && sceneLike.beat_tag
          ? sceneLike.beat_tag
          : planSummary.beat_tag,
      blocks: split,
      secondary_echo:
        typeof sceneLike.secondary_echo === "string" && sceneLike.secondary_echo.trim()
          ? normalizeWhitespace(sceneLike.secondary_echo)
          : null
    });
  };

  const normalizeSegmentScenes = (
    stage: StoryWarningItem["stage"],
    segment: SegmentOutput,
    spreads: number[],
    plan: PlanOutput
  ) => {
    const spreadSet = new Set(spreads);
    const scenes = segment.scenes
      .filter((scene) => spreadSet.has(scene.spread))
      .map((scene) => sanitizeAndNormalizeScene(stage, scene as Record<string, unknown>, plan));
    if (scenes.length !== spreads.length) {
      const present = new Set(scenes.map((scene) => scene.spread));
      const missing = spreads.filter((spread) => !present.has(spread));
      throw new Error(`MISSING_SPREADS:${missing.join(",")}`);
    }
    return scenes.sort((left, right) => left.spread - right.spread);
  };

  const normalizeSegmentDirectives = (
    segment: SegmentOutput,
    spreads: number[],
    plan: PlanOutput,
    params?: {
      existingDirectivesBySpread?: Map<number, CanonicalImageDirective>;
      preserveVisualLocksOnly?: boolean;
    }
  ): CanonicalImageDirective[] =>
    spreads.map((spread) => {
      const summary = plan.scene_summaries.find((item) => item.spread === spread);
      if (!summary) {
        throw new Error(`MISSING_SPREAD_${spread}`);
      }
      const scene = segment.scenes.find((item) => item.spread === spread);
      const candidate = Array.isArray(segment.image_directives)
        ? segment.image_directives.find((item) => item.spread === spread)
        : undefined;
      const existingDirective =
        candidate ??
        (params?.preserveVisualLocksOnly
          ? preserveVisualDirectiveLocks(params.existingDirectivesBySpread?.get(spread))
          : params?.existingDirectivesBySpread?.get(spread));
      return buildCanonicalImageDirective({
        spread,
        beatTag: summary.beat_tag,
        shortSummary: summary.short_summary,
        mustInclude: summary.must_include,
        sceneText: scene
          ? Array.isArray(scene.blocks)
            ? joinSceneBlocks(scene.blocks.map((block) => normalizeWhitespace(String(block ?? ""))).filter(Boolean))
            : typeof scene.text === "string"
            ? scene.text
            : ""
          : "",
        context: directiveContext,
        existing: existingDirective
      });
    });

  const resolveFinalImageDirectives = (
    plan: PlanOutput,
    scenesBySpread: Map<number, z.infer<typeof storySceneSchema>>,
    imageDirectivesBySpread: Map<number, CanonicalImageDirective>
  ) => {
    const missingSpreads: number[] = [];
    const directives = plan.scene_summaries.map((summary) => {
      const scene = scenesBySpread.get(summary.spread);
      const existing = imageDirectivesBySpread.get(summary.spread);
      if (!existing) missingSpreads.push(summary.spread);
      return buildCanonicalImageDirective({
        spread: summary.spread,
        beatTag: summary.beat_tag,
        shortSummary: summary.short_summary,
        mustInclude: summary.must_include,
        sceneText: scene ? joinSceneBlocks(scene.blocks) : "",
        context: directiveContext,
        existing
      });
    });
    return {
      directives,
      missingSpreads
    };
  };

  const buildPlanPromptText = () => {
    const targetRanges = Array.from({ length: totalSpreads }, (_, index) => {
      const spread = index + 1;
      const range = targetRangeForSpread(spread);
      return `- spread ${spread}: ${range.min}-${range.max} words, beat=${expectedBeatTagForSpread(spread)}`;
    }).join("\n");
    return [
      basePrompt.user,
      "### stage_plan ###",
      "Return strict JSON only.",
      "Build PLAN_JSON for 12 spreads, not the final prose book.",
      "Return exactly 12 scene_summaries with spread, beat_tag, short_summary, must_include, target_word_range.",
      "Do not write the final narrative blocks yet.",
      "Keep a coherent 12-spread arc with climax on spreads 10-11 and resolution on spread 12.",
      "For ages 3-6, plan for full, written spreads rather than airy cinematic fragments.",
      "Spreads 1-6 must be especially dense enough to support 4 to 5 substantial blocks when written.",
      "Do not create any spread plan that would naturally lead to fewer than 110 words once written, except spread 12 which may close a little lower while staying emotionally complete.",
      "Plan at least 3 meaningful encounters beyond the hero's default companion across the book.",
      "Do not keep the cast limited to HERO plus the default companion/pet for all 12 spreads.",
      "Include at least one encounter before spread 4, one during spreads 5-8, and one after spread 8.",
      "Encounters can be helper figures, guardians, creatures, rivals, witnesses, or families, but they must create a visible interaction or decision on the spread.",
      "When you plan an encounter, name the role concretely inside short_summary, for example ferry keeper, guardian crab, lighthouse family, rival pirate, or witness dolphin.",
      "Target ranges:",
      targetRanges,
      "JSON shape:",
      '{"type":"PLAN_JSON","title":"...","scene_summaries":[{"spread":1,"beat_tag":"intro","short_summary":"...","must_include":["HERO"],"target_word_range":{"min":110,"max":150}}],"climax_spreads":[10,11],"final_badge":"...","closing_mantra":"..."}'
    ].join("\n\n");
  };

  const buildWritePromptText = (
    stageLabel: "write_1_4" | "write_5_8" | "write_9_12",
    spreads: number[],
    plan: PlanOutput,
    scenesBySpread: Map<number, z.infer<typeof storySceneSchema>>
  ) => {
    const summaries = plan.scene_summaries
      .filter((summary) => spreads.includes(summary.spread))
      .map((summary) => {
        const target = summary.target_word_range;
        return `spread ${summary.spread} | beat=${summary.beat_tag} | words=${target.min}-${target.max} | summary=${summary.short_summary} | must_include=${summary.must_include.join(", ")}`;
      })
      .join("\n");
    const previousSceneJson = Array.from(scenesBySpread.values())
      .filter((scene) => scene.spread < spreads[0])
      .map((scene) => ({ spread: scene.spread, beat_tag: scene.beat_tag, blocks: scene.blocks }))
      .sort((left, right) => left.spread - right.spread);
    return [
      basePrompt.user,
      buildNarrativeCalibrationBlockForStage("write"),
      `### ${stageLabel} ###`,
      "Return strict JSON only.",
      "Write only the requested spreads.",
      `Requested spreads: ${spreads.join(", ")}`,
      "Return image_directives for the same spreads in the same JSON payload.",
      "Each scene must contain 3 to 6 short narrative blocks.",
      "Each block must stay in-world, with 1 to 2 sentences, concrete and non-meta.",
      "Meet the requested word range for every spread before returning JSON.",
      "Do not return terse cinematic fragments or underwritten spreads.",
      "For age 3-6, each spread should usually land around 4 to 5 blocks and feel fully written on its own page.",
      "For spreads 1-6, aim closer to 125-160 words unless the plan range is higher.",
      "For spreads 7-11, aim closer to 115-155 words unless the plan range is higher.",
      "If a spread feels short, expand it with concrete action, sensory detail, obstacle texture, consequence, and emotional progression already implied by the plan.",
      "Before returning JSON, self-check each requested spread and expand any spread that still feels below target density.",
      "Do not summarize. Do not compress. Do not skip setup, challenge, or consequence beats inside a spread.",
      "Do not add any extra spreads.",
      "Keep the plan's encounter cadence alive on the page: do not collapse the cast into only the hero plus the default companion.",
      "When a spread introduces a helper, creature, guide, rival, or witness, show that encounter physically on-page and let it change the situation.",
      "If the plan summary names a helper, guardian, family, creature, rival, or witness, keep that exact encounter readable in the final scene blocks and in image_directives.subject.",
      "Each image directive must stay visual and deterministic: subject, setting, visible_action, visible_emotion, required_props, continuity, composition, lighting, palette_words, avoid.",
      "Use shown emotion and physical action only. No abstract prose.",
      "Previous validated scenes for continuity:",
      JSON.stringify(previousSceneJson, null, 2),
      "Plan excerpts to write now:",
      summaries,
      "JSON shape:",
      '{"scenes":[{"spread":1,"beat_tag":"intro","blocks":["...","...","..."],"secondary_echo":null}],"image_directives":[{"spread":1,"subject":"...","setting":"...","visible_action":"...","visible_emotion":"...","required_props":["HERO"],"continuity":{"hero_markers":"...","recurring_object":"..."},"composition":"...","lighting":"...","palette_words":["...","...","..."],"avoid":["...","...","...","...","..."]}]}'
    ].join("\n\n");
  };

  const buildBoundaryRepairPromptText = (
    plan: PlanOutput,
    currentStory: StoryOutput,
    targetSpreads: number[]
  ) => {
    const targetSet = new Set(targetSpreads);
    const currentScenes = currentStory.scenes
      .filter((scene) => targetSet.has(scene.spread))
      .map((scene) => ({ spread: scene.spread, beat_tag: scene.beat_tag, blocks: scene.blocks }));
    const planSlices = plan.scene_summaries
      .filter((summary) => targetSet.has(summary.spread))
      .map((summary) => ({
        spread: summary.spread,
        beat_tag: summary.beat_tag,
        short_summary: summary.short_summary,
        must_include: summary.must_include,
        target_word_range: summary.target_word_range
      }));
    return [
      basePrompt.user,
      buildNarrativeCalibrationBlockForStage("boundary_repair"),
      "### boundary_repair ###",
      "Return strict JSON only.",
      `Repair only these spreads: ${targetSpreads.join(", ")}`,
      "Keep all other spreads unchanged.",
      "Return repaired image_directives for the same spreads in the same JSON payload.",
      "Preserve or improve density. Do not shorten the selected spreads.",
      "Each repaired spread must be at least as dense as its current version.",
      "If a target spread is under target, expand it. Never compress it.",
      "If a target spread is already strong, keep its narrative substance and only adjust the exact weak point.",
      "If a spread now includes a character or encounter beat, the repaired image directive must reflect that current spread and not an older scene state.",
      "Do not erase secondary encounters already present in the spread. Keep helpers, creatures, rivals, or witnesses visible when they matter to the scene.",
      "Self-check each repaired spread against its target range before returning JSON.",
      "Keep the current narrative substance and add only what is needed to reach density, clarity, and transition quality.",
      "Focus on the transitions around spreads 5 and 9 and the ending quality on spread 12.",
      "Current target spreads:",
      JSON.stringify(currentScenes, null, 2),
      "Plan constraints:",
      JSON.stringify(planSlices, null, 2),
      "JSON shape:",
      '{"scenes":[{"spread":5,"beat_tag":"challenge","blocks":["...","...","..."],"secondary_echo":null}],"image_directives":[{"spread":5,"subject":"...","setting":"...","visible_action":"...","visible_emotion":"...","required_props":["HERO"],"continuity":{"hero_markers":"...","recurring_object":"..."},"composition":"...","lighting":"...","palette_words":["...","...","..."],"avoid":["...","...","...","...","..."]}]}'
    ].join("\n\n");
  };

  const buildDensityRepairPromptText = (
    plan: PlanOutput,
    currentStory: StoryOutput,
    targetSpreads: number[]
  ) => {
    const targetSet = new Set(targetSpreads);
    const currentScenes = currentStory.scenes
      .filter((scene) => targetSet.has(scene.spread))
      .map((scene) => ({ spread: scene.spread, beat_tag: scene.beat_tag, blocks: scene.blocks }));
    const planSlices = plan.scene_summaries
      .filter((summary) => targetSet.has(summary.spread))
      .map((summary) => ({
        spread: summary.spread,
        beat_tag: summary.beat_tag,
        short_summary: summary.short_summary,
        must_include: summary.must_include,
        target_word_range: summary.target_word_range
      }));
    return [
      basePrompt.user,
      "### density_repair ###",
      "Return strict JSON only.",
      `Repair only these spreads: ${targetSpreads.join(", ")}`,
      "Keep all other spreads unchanged.",
      "Return repaired image_directives for the same spreads in the same JSON payload.",
      "Your only goal is density and completeness on the selected spreads.",
      "Do not compress. Do not summarize. Do not remove existing events or imagery.",
      "Each repaired spread must keep 3 to 6 blocks and be at least as dense as the current version.",
      "Expand thin spreads with concrete action, sensory detail, immediate consequence, and emotional progression already implied by the current text and the plan.",
      "If the repaired scene changes the visible action or encounter, update the image directive to match the repaired scene exactly.",
      "If the current spread already contains a helper, creature, rival, or witness, keep that encounter visible while densifying.",
      "Do not add meta text, directives, or generic filler.",
      "Self-check each repaired spread against its target range before returning JSON.",
      "Current target spreads:",
      JSON.stringify(currentScenes, null, 2),
      "Plan constraints:",
      JSON.stringify(planSlices, null, 2),
      "JSON shape:",
      '{"scenes":[{"spread":3,"beat_tag":"explore","blocks":["...","...","..."],"secondary_echo":null}],"image_directives":[{"spread":3,"subject":"...","setting":"...","visible_action":"...","visible_emotion":"...","required_props":["HERO"],"continuity":{"hero_markers":"...","recurring_object":"..."},"composition":"...","lighting":"...","palette_words":["...","...","..."],"avoid":["...","...","...","...","..."]}]}'
    ].join("\n\n");
  };

  const toStoryWarnings = (validation: ReturnType<typeof validateStoryEngineV2>): StoryWarningItem[] =>
    (validation.warnings ?? []).map((message) => {
      const spreads = extractSpreadNumbersFromText(message);
      return buildWarning("final_validation", "STORY_ENGINE_WARNING", message, spreads[0]);
    });

  const collectStageBoundaryRepairSpreads = () =>
    Array.from(
      new Set(
        warnings
          .filter(
            (warning) =>
              (warning.code === "WORD_RANGE_HARD" || warning.code === "WORD_RANGE_SOFT") &&
              typeof warning.spread === "number"
          )
          .map((warning) => warning.spread as number)
          .filter((spread) => spread >= 1 && spread <= totalSpreads)
          .filter((spread) => isBoundaryRepairSpread(spread))
      )
    ).sort((left, right) => left - right);

  const collectStageDensityRepairSpreads = () =>
    Array.from(
      new Set(
        warnings
          .filter(
            (warning) =>
              (warning.code === "WORD_RANGE_HARD" || warning.code === "WORD_RANGE_SOFT") &&
              typeof warning.spread === "number"
          )
          .map((warning) => warning.spread as number)
          .filter((spread) => spread >= 1 && spread <= totalSpreads)
      )
    ).sort((left, right) => left - right);

  const isBoundaryRepairSpread = (spread: number) => [5, 9, 12].includes(spread);

  const finalStorageSchema = createStoryOutputSchema({
    totalSpreads,
    physicalPages,
    climaxSpreadsCount: 2
  });
  const directiveContext = createImageDirectiveContextFromInput(params.generationInput);
  const imageDirectivesRequired =
    env.IMAGE_DIRECTIVES_REQUIRED &&
    env.NODE_ENV === "production" &&
    !env.ODYSSEY_SIM_MODE &&
    !env.AI_SIM_MODE;

  const collectStorageBoundaryRepairSpreads = (story: StoryOutput) => {
    const parseResult = finalStorageSchema.safeParse(story);
    if (parseResult.success) return [] as number[];
    const spreads = new Set<number>();
    for (const issue of parseResult.error.issues) {
      const message = String(issue.message ?? "");
      if (!/scene\s+\d+\s+words outside hard window/i.test(message)) continue;
      const match = message.match(/scene\s+(\d+)/i);
      if (!match) continue;
      const spread = Number(match[1]);
      if (!Number.isFinite(spread) || spread < 1 || spread > totalSpreads) continue;
      if (!isBoundaryRepairSpread(spread)) continue;
      spreads.add(spread);
      warnings.push(
        buildWarning(
          "final_validation",
          "STORAGE_WORD_RANGE_HARD",
          message,
          spread
        )
      );
    }
    return Array.from(spreads).sort((left, right) => left - right);
  };

  const collectStorageWordWindowSpreadsFromIssues = (issues: readonly z.ZodIssue[]) => {
    const spreads = new Set<number>();
    for (const issue of issues) {
      const message = String(issue.message ?? "");
      if (!/scene\s+\d+\s+words outside hard window/i.test(message)) continue;
      const match = message.match(/scene\s+(\d+)/i);
      if (!match) continue;
      const spread = Number(match[1]);
      if (!Number.isFinite(spread) || spread < 1 || spread > totalSpreads) continue;
      spreads.add(spread);
    }
    return Array.from(spreads).sort((left, right) => left - right);
  };

  const collectStorageDensityRepairSpreads = (story: StoryOutput) => {
    const parseResult = finalStorageSchema.safeParse(story);
    if (parseResult.success) return [] as number[];
    const spreads = new Set<number>();
    for (const issue of parseResult.error.issues) {
      const message = String(issue.message ?? "");
      if (!/scene\s+\d+\s+words outside hard window/i.test(message)) continue;
      const match = message.match(/scene\s+(\d+)/i);
      if (!match) continue;
      const spread = Number(match[1]);
      if (!Number.isFinite(spread) || spread < 1 || spread > totalSpreads) continue;
      spreads.add(spread);
      warnings.push(buildWarning("final_validation", "STORAGE_WORD_RANGE_HARD", message, spread));
    }
    return Array.from(spreads).sort((left, right) => left - right);
  };

  const shouldRunDensityRepair = (
    validation: ReturnType<typeof validateStoryEngineV2>,
    stageRepairSpreads: number[],
    storageRepairSpreads: number[]
  ) =>
    stageRepairSpreads.length > 0 ||
    storageRepairSpreads.length > 0 ||
    validation.underMinPages.length > 0 ||
    validation.overMaxPages.length > 0;

  const targetSpreadsForDensityRepair = (
    validation: ReturnType<typeof validateStoryEngineV2>,
    stageRepairSpreads: number[],
    storageRepairSpreads: number[]
  ) => {
    const spreads = new Set<number>([...stageRepairSpreads, ...storageRepairSpreads]);
    for (const page of validation.underMinPages) {
      if (page >= 1 && page <= totalSpreads) spreads.add(page);
    }
    for (const page of validation.overMaxPages) {
      if (page >= 1 && page <= totalSpreads) spreads.add(page);
    }
    return Array.from(spreads).sort((left, right) => left - right);
  };

  const shouldRunBoundaryRepair = (
    validation: ReturnType<typeof validateStoryEngineV2>,
    stageRepairSpreads: number[],
    storageRepairSpreads: number[]
  ) =>
    stageRepairSpreads.length > 0 ||
    storageRepairSpreads.length > 0 ||
    validation.underMinPages.some((page) => isBoundaryRepairSpread(page)) ||
    validation.overMaxPages.some((page) => isBoundaryRepairSpread(page));

  const targetSpreadsForBoundaryRepair = (
    validation: ReturnType<typeof validateStoryEngineV2>,
    stageRepairSpreads: number[],
    storageRepairSpreads: number[]
  ) => {
    const spreads = new Set<number>(
      [5, 9, 12, ...stageRepairSpreads, ...storageRepairSpreads].filter(isBoundaryRepairSpread)
    );
    for (const page of validation.underMinPages) {
      if (isBoundaryRepairSpread(page)) spreads.add(page);
    }
    for (const page of validation.overMaxPages) {
      if (isBoundaryRepairSpread(page)) spreads.add(page);
    }
    for (const message of validation.warnings ?? []) {
      for (const spread of extractSpreadNumbersFromText(message)) {
        if (spread >= 1 && spread <= totalSpreads && isBoundaryRepairSpread(spread)) spreads.add(spread);
      }
    }
    return Array.from(spreads).sort((left, right) => left - right);
  };

  const sceneWordCount = (scene: z.infer<typeof storySceneSchema>) => countWords(joinSceneBlocks(scene.blocks));

  const wordDistanceToTargetRange = (
    words: number,
    targetRange: { min: number; max: number }
  ) => {
    if (words < targetRange.min) return targetRange.min - words;
    if (words > targetRange.max) return words - targetRange.max;
    return 0;
  };

  const mergeBoundaryRepairScenes = (
    currentScenesBySpread: Map<number, z.infer<typeof storySceneSchema>>,
    repairedScenes: z.infer<typeof storySceneSchema>[],
    plan: PlanOutput
  ) => {
    const acceptedSpreads = new Set<number>();
    for (const repairedScene of repairedScenes) {
      const currentScene = currentScenesBySpread.get(repairedScene.spread);
      const planSummary = plan.scene_summaries.find((summary) => summary.spread === repairedScene.spread);
      if (!currentScene || !planSummary) {
        currentScenesBySpread.set(repairedScene.spread, repairedScene);
        acceptedSpreads.add(repairedScene.spread);
        continue;
      }
      const currentWords = sceneWordCount(currentScene);
      const repairedWords = sceneWordCount(repairedScene);
      const targetRange = planSummary.target_word_range;
      const targetMin = targetRange.min;
      const currentNearTargetFloor = Math.max(1, targetMin - hardWordTolerance);
      const currentDistance = wordDistanceToTargetRange(currentWords, targetRange);
      const repairedDistance = wordDistanceToTargetRange(repairedWords, targetRange);
      if (repairedWords < currentWords) {
        currentScenesBySpread.set(repairedScene.spread, currentScene);
        continue;
      }
      if (repairedDistance > currentDistance) {
        currentScenesBySpread.set(repairedScene.spread, currentScene);
        continue;
      }
      if (currentWords >= currentNearTargetFloor && repairedWords < currentNearTargetFloor) {
        currentScenesBySpread.set(repairedScene.spread, currentScene);
        continue;
      }
      currentScenesBySpread.set(repairedScene.spread, repairedScene);
      acceptedSpreads.add(repairedScene.spread);
    }
    return acceptedSpreads;
  };

  const mergeDensityRepairScenes = (
    currentScenesBySpread: Map<number, z.infer<typeof storySceneSchema>>,
    repairedScenes: z.infer<typeof storySceneSchema>[],
    plan: PlanOutput
  ) => {
    const acceptedSpreads = new Set<number>();
    for (const repairedScene of repairedScenes) {
      const currentScene = currentScenesBySpread.get(repairedScene.spread);
      const planSummary = plan.scene_summaries.find((summary) => summary.spread === repairedScene.spread);
      if (!currentScene || !planSummary) {
        currentScenesBySpread.set(repairedScene.spread, repairedScene);
        acceptedSpreads.add(repairedScene.spread);
        continue;
      }
      const currentWords = sceneWordCount(currentScene);
      const repairedWords = sceneWordCount(repairedScene);
      const targetRange = planSummary.target_word_range;
      const targetMin = targetRange.min;
      const currentDistance = wordDistanceToTargetRange(currentWords, targetRange);
      const repairedDistance = wordDistanceToTargetRange(repairedWords, targetRange);
      if (repairedWords < currentWords) continue;
      if (repairedDistance > currentDistance) continue;
      if (currentWords >= targetMin && repairedWords < targetMin) continue;
      currentScenesBySpread.set(repairedScene.spread, repairedScene);
      acceptedSpreads.add(repairedScene.spread);
    }
    return acceptedSpreads;
  };

  type StorySceneRecord = z.infer<typeof storySceneSchema>;

  const registerSceneCandidates = (
    candidatesBySpread: Map<number, StorySceneRecord[]>,
    scenes: StorySceneRecord[]
  ) => {
    for (const scene of scenes) {
      const candidates = candidatesBySpread.get(scene.spread) ?? [];
      const nextText = joinSceneBlocks(scene.blocks);
      if (!candidates.some((candidate) => joinSceneBlocks(candidate.blocks) === nextText)) {
        candidates.push(scene);
      }
      candidatesBySpread.set(scene.spread, candidates);
    }
  };

  const splitSceneSentences = (text: string) =>
    normalizeWhitespace(String(text ?? ""))
      .replace(/\r\n/g, "\n")
      .split(/(?<=[.!?])\s+|\n+/)
      .map((sentence) => normalizeWhitespace(sentence))
      .filter(Boolean);

  const normalizeSentenceKey = (sentence: string) =>
    normalizeWhitespace(sentence)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s'-]/gu, "")
      .replace(/\s+/g, " ")
      .trim();

  const ensureSentencePunctuation = (sentence: string) => {
    const normalized = normalizeWhitespace(sentence);
    if (!normalized) return "";
    return /[.!?]$/.test(normalized) ? normalized : `${normalized}.`;
  };

  const sceneHardRangeForSummary = (summary: z.infer<typeof planSummarySchema>) => ({
    min: Math.max(storageHardWindow.min, summary.target_word_range.min - hardWordTolerance),
    max: Math.min(storageHardWindow.max, summary.target_word_range.max + hardWordTolerance)
  });

  const scoreSceneForStorage = (
    scene: StorySceneRecord,
    summary: z.infer<typeof planSummarySchema>
  ) => {
    const words = sceneWordCount(scene);
    const hardRange = sceneHardRangeForSummary(summary);
    const hardDistance = wordDistanceToTargetRange(words, hardRange);
    const targetDistance = wordDistanceToTargetRange(words, summary.target_word_range);
    return {
      words,
      hardDistance,
      targetDistance
    };
  };

  const chooseBestSceneForStorage = (
    currentScene: StorySceneRecord,
    candidates: StorySceneRecord[],
    summary: z.infer<typeof planSummarySchema>
  ) => {
    const ranked = [currentScene, ...candidates].sort((left, right) => {
      const leftScore = scoreSceneForStorage(left, summary);
      const rightScore = scoreSceneForStorage(right, summary);
      if (leftScore.hardDistance !== rightScore.hardDistance) {
        return leftScore.hardDistance - rightScore.hardDistance;
      }
      if (leftScore.targetDistance !== rightScore.targetDistance) {
        return leftScore.targetDistance - rightScore.targetDistance;
      }
      if (leftScore.words !== rightScore.words) {
        return rightScore.words - leftScore.words;
      }
      return 0;
    });
    return ranked[0] ?? currentScene;
  };

  const buildStorageStableScene = (params: {
    scene: StorySceneRecord;
    candidates: StorySceneRecord[];
    summary: z.infer<typeof planSummarySchema>;
  }): StorySceneRecord => {
    const bestScene = chooseBestSceneForStorage(params.scene, params.candidates, params.summary);
    const bestScore = scoreSceneForStorage(bestScene, params.summary);
    if (bestScore.hardDistance === 0) {
      return bestScene;
    }

    const hardRange = sceneHardRangeForSummary(params.summary);
    const candidatePool = [bestScene, ...params.candidates];
    const currentText = joinSceneBlocks(bestScene.blocks);
    const currentSentences = splitSceneSentences(currentText);
    const closingSentence =
      bestScene.spread === 12 ? ensureSentencePunctuation(currentSentences.at(-1) ?? "") : "";
    const baseSentences =
      bestScene.spread === 12 && closingSentence
        ? currentSentences.slice(0, -1).map((sentence) => ensureSentencePunctuation(sentence))
        : currentSentences.map((sentence) => ensureSentencePunctuation(sentence));
    const seen = new Set(baseSentences.map((sentence) => normalizeSentenceKey(sentence)));
    if (closingSentence) seen.add(normalizeSentenceKey(closingSentence));
    const extraSentences: string[] = [];
    for (const candidate of candidatePool) {
      for (const sentence of splitSceneSentences(joinSceneBlocks(candidate.blocks))) {
        const normalized = ensureSentencePunctuation(sentence);
        const key = normalizeSentenceKey(normalized);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        extraSentences.push(normalized);
      }
    }
    const summarySentence = ensureSentencePunctuation(params.summary.short_summary);
    const summaryKey = normalizeSentenceKey(summarySentence);
    if (summaryKey && !seen.has(summaryKey) && countWords(summarySentence) >= 5) {
      extraSentences.push(summarySentence);
      seen.add(summaryKey);
    }

    const assembled =
      countWords([...baseSentences, ...(closingSentence ? [closingSentence] : [])].join(" ")) > hardRange.max
        ? (() => {
            const trimmed = [...baseSentences];
            while (
              trimmed.length > 3 &&
              countWords([...trimmed, ...(closingSentence ? [closingSentence] : [])].join(" ")) > hardRange.max
            ) {
              trimmed.pop();
            }
            return trimmed;
          })()
        : [...baseSentences];

    for (const sentence of extraSentences) {
      const nextSentences = [...assembled, sentence, ...(closingSentence ? [closingSentence] : [])];
      const nextWords = countWords(nextSentences.join(" "));
      if (nextWords > hardRange.max) continue;
      assembled.push(sentence);
      if (nextWords >= hardRange.min) {
        break;
      }
    }

    const finalSentences = [...assembled, ...(closingSentence ? [closingSentence] : [])].filter(Boolean);
    const stabilizedText = normalizeWhitespace(finalSentences.join(" "));
    if (!stabilizedText) {
      return bestScene;
    }
    const stabilizedBlocks = salvageSceneBlocksForSchema(
      splitTextIntoSceneBlocks(stabilizedText, bestScene.spread),
      bestScene.spread
    )
      .map((block) => normalizeWhitespace(block))
      .filter(Boolean);
    if (stabilizedBlocks.length < 3 || stabilizedBlocks.length > 6) {
      return bestScene;
    }
    const stabilizedScene = storySceneSchema.parse({
      ...bestScene,
      blocks: stabilizedBlocks
    });
    const stabilizedScore = scoreSceneForStorage(stabilizedScene, params.summary);
    if (stabilizedScore.hardDistance > bestScore.hardDistance) {
      return bestScene;
    }
    if (stabilizedScore.hardDistance === bestScore.hardDistance && stabilizedScore.targetDistance >= bestScore.targetDistance) {
      return bestScene;
    }
    return stabilizedScene;
  };

  const stabilizeStoryForStorage = (
    plan: PlanOutput,
    currentScenesBySpread: Map<number, StorySceneRecord>,
    sceneCandidatesBySpread: Map<number, StorySceneRecord[]>,
    currentImageDirectivesBySpread: Map<number, CanonicalImageDirective>,
    targetSpreads?: Iterable<number>
  ) => {
    const targetSet = targetSpreads ? new Set<number>(targetSpreads) : null;
    const changedSpreads = new Set<number>();
    for (const summary of plan.scene_summaries) {
      if (targetSet && !targetSet.has(summary.spread)) continue;
      const currentScene = currentScenesBySpread.get(summary.spread);
      if (!currentScene) continue;
      const stabilizedScene = buildStorageStableScene({
        scene: currentScene,
        candidates: sceneCandidatesBySpread.get(summary.spread) ?? [],
        summary
      });
      if (joinSceneBlocks(stabilizedScene.blocks) === joinSceneBlocks(currentScene.blocks)) {
        continue;
      }
      currentScenesBySpread.set(summary.spread, stabilizedScene);
      changedSpreads.add(summary.spread);
      const existingDirective = currentImageDirectivesBySpread.get(summary.spread);
      currentImageDirectivesBySpread.set(
        summary.spread,
        buildCanonicalImageDirective({
          spread: summary.spread,
          beatTag: summary.beat_tag,
          shortSummary: summary.short_summary,
          mustInclude: summary.must_include,
          sceneText: joinSceneBlocks(stabilizedScene.blocks),
          context: directiveContext,
          existing: preserveVisualDirectiveLocks(existingDirective)
        })
      );
    }
    return changedSpreads;
  };

  let visualCoherenceLogged = false;

  const buildFinalStory = (
    plan: PlanOutput,
    scenesBySpread: Map<number, z.infer<typeof storySceneSchema>>,
    imageDirectivesBySpread: Map<number, CanonicalImageDirective>
  ): StoryOutput => {
    const scenes = Array.from({ length: totalSpreads }, (_, index) => {
      const spread = index + 1;
      const scene = scenesBySpread.get(spread);
      if (!scene) {
        throw new Error(`MISSING_SPREAD_${spread}`);
      }
      return scene;
    });
    const finalImageDirectives = resolveFinalImageDirectives(plan, scenesBySpread, imageDirectivesBySpread);
    const imageDirectiveValidation = validateImageDirectives(finalImageDirectives.directives);
    if (!imageDirectiveValidation.ok) {
      if (imageDirectivesRequired) {
        throw new Error(`FAILED_QUALITY_IMAGE_DIRECTIVES: ${imageDirectiveValidation.errors.join("; ")}`);
      }
      console.warn(
        JSON.stringify({
          event: "IMAGE_DIRECTIVES_MISSING_FALLBACK",
          ...traceContext,
          reason: imageDirectiveValidation.errors.join("; ")
        })
      );
    }
    const finalCandidateBase = {
      type: "STORY_JSON_V3" as const,
      title: resolveStoryTitle({
        candidate: plan.title,
        input: params.generationInput,
        locale: languagePrimary
      }),
      age_mode: params.generationInput.aging.mode,
      universe_category: params.generationInput.narrative.universeCategory ?? "FOREST",
      narrative_archetype: params.generationInput.narrative.archetype ?? "tiny_explorer",
      hero: {
        name: params.generationInput.child.name,
        age: params.generationInput.child.age,
        gender: (params.generationInput.child.gender as "M" | "F" | "Neutre" | "Unknown") ?? "Unknown",
        avatar_description: params.generationInput.child.avatarDescription ?? "",
        aura_color: params.generationInput.symbolism.auraColor ?? "blue",
        magic_symbol: params.generationInput.symbolism.magicSymbol ?? "spirale"
      },
      book: {
        total_spreads: totalSpreads,
        physical_pages: physicalPages,
        pegi_level: params.generationInput.safety.pegiLevel as 3 | 7
      },
      scenes,
      climax_spreads:
        Array.isArray(plan.climax_spreads) && plan.climax_spreads.length ? plan.climax_spreads : [10, 11],
      final_badge: plan.final_badge ?? params.generationInput.symbolism.finalBadge ?? "badge",
      closing_mantra:
        plan.closing_mantra ?? params.generationInput.anchors.parent.phraseRefuge ?? "Un pas, puis un autre.",
      scene_summaries: plan.scene_summaries.map((summary) =>
        storySceneSummarySchema.parse({
          spread: summary.spread,
          beat_tag: summary.beat_tag,
          short_summary: normalizeWhitespace(summary.short_summary),
          must_include: summary.must_include
        })
      ),
      ...(imageDirectiveValidation.ok
        ? { image_directives: imageDirectiveValidation.directives }
        : {}),
      safety: {
        content_filter_strict: params.generationInput.safety.contentFilterStrict,
        hallucination_guard: params.generationInput.safety.hallucinationGuard,
        notes: "final"
      }
    };
    const visualCoherence = buildVisualCoherence({
      orderId: traceContext.orderId,
      story: finalCandidateBase,
      ageMode: params.generationInput.aging.mode,
      universeCategory: params.generationInput.narrative.universeCategory,
      narrativeArchetype: params.generationInput.narrative.archetype,
      heroName: params.generationInput.child.name,
      heroAuraColor: params.generationInput.symbolism.auraColor,
      heroMagicSymbol: params.generationInput.symbolism.magicSymbol
    });
    if (!visualCoherenceLogged) {
      console.log(
        JSON.stringify({
          event: "VISUAL_COHERENCE_READY",
          ...traceContext,
          style_id: visualCoherence.style_id,
          seed_base: visualCoherence.seed_base,
          palette_words: visualCoherence.base_palette_words
        })
      );
      visualCoherenceLogged = true;
    }
    const finalCandidate = {
      ...finalCandidateBase,
      visual_coherence: visualCoherence
    };
    return normalizeStoryOutput(withCompatMirrorsV3(storyOutputV3Schema.parse(finalCandidate)));
  };

  if (env.ODYSSEY_SIM_MODE && env.LLM_PROVIDER === "mock" && !params.llm) {
    const simPlan = buildPlanFallback();
    const simScenes = new Map<number, z.infer<typeof storySceneSchema>>();
    const simImageDirectives = new Map<number, CanonicalImageDirective>();
    for (const summary of simPlan.scene_summaries) {
      const text = `${params.generationInput.child.name} observe ${summary.short_summary.toLowerCase()} et avance avec un geste simple. ${params.generationInput.inclusion.companionName} reste proche et le monde garde un repere clair. ${params.generationInput.anchors.comfortObject.name} accompagne ce passage sans bruit. ${summary.spread === 12 ? "Une autre aube laisse encore quelque chose a apprendre." : "Le prochain pas reste possible."}`;
      simScenes.set(
        summary.spread,
        storySceneSchema.parse({
          spread: summary.spread,
          beat_tag: summary.beat_tag,
          blocks: salvageSceneBlocksForSchema(splitTextIntoSceneBlocks(text, summary.spread), summary.spread).slice(0, 6),
          secondary_echo: null
        })
      );
      simImageDirectives.set(
        summary.spread,
        buildCanonicalImageDirective({
          spread: summary.spread,
          beatTag: summary.beat_tag,
          shortSummary: summary.short_summary,
          mustInclude: summary.must_include,
          sceneText: text,
          context: directiveContext
        })
      );
    }
    const simStory = buildFinalStory(simPlan, simScenes, simImageDirectives);
    attachStoryWarnings(simStory as unknown as object, []);
    attachStoryGenerationDebug(
      simStory as unknown as object,
      buildStoryGenerationDebugSnapshot({
        attempt: 0,
        promptMeta: promptMetaFromText("SIM_PLAN_WRITE_PIPELINE"),
        rawText: null,
        parsed: simStory
      })
    );
    return simStory;
  }

  let finalPromptMeta = promptMetaFromText(buildPlanPromptText());
  try {
    const planResponse = await callStage("plan", buildPlanPromptText(), parsePlanPayload);
    finalPromptMeta = planResponse.promptMeta;
    const plan = planResponse.parsed;
    emitStageLog("PLAN_OK", { spreads: plan.scene_summaries.length });

    const scenesBySpread = new Map<number, z.infer<typeof storySceneSchema>>();
    const imageDirectivesBySpread = new Map<number, CanonicalImageDirective>();
    const sceneCandidatesBySpread = new Map<number, StorySceneRecord[]>();
    const writeStages: Array<{
      stage: "write_1_4" | "write_5_8" | "write_9_12";
      spreads: number[];
      okEvent: "WRITE_1_4_OK" | "WRITE_5_8_OK" | "WRITE_9_12_OK";
    }> = [
      { stage: "write_1_4", spreads: [1, 2, 3, 4], okEvent: "WRITE_1_4_OK" },
      { stage: "write_5_8", spreads: [5, 6, 7, 8], okEvent: "WRITE_5_8_OK" },
      { stage: "write_9_12", spreads: [9, 10, 11, 12], okEvent: "WRITE_9_12_OK" }
    ];

    for (const writeStage of writeStages) {
      const writePrompt = buildWritePromptText(writeStage.stage, writeStage.spreads, plan, scenesBySpread);
      const response = await callStage(writeStage.stage, writePrompt, (raw) =>
        parseSegmentPayload(raw, writeStage.spreads)
      );
      finalPromptMeta = response.promptMeta;
      const normalizedScenes = normalizeSegmentScenes(writeStage.stage, response.parsed, writeStage.spreads, plan);
      registerSceneCandidates(sceneCandidatesBySpread, normalizedScenes);
      const normalizedDirectives = normalizeSegmentDirectives(response.parsed, writeStage.spreads, plan);
      for (const scene of normalizedScenes) scenesBySpread.set(scene.spread, scene);
      for (const directive of normalizedDirectives) imageDirectivesBySpread.set(directive.spread, directive);
      emitStageLog(writeStage.okEvent, { spreads: writeStage.spreads });
    }

    let finalStory = buildFinalStory(plan, scenesBySpread, imageDirectivesBySpread);
    let validation = validateStoryEngineV2(
      normalizeRepeatedPassionLabels(normalizeRepeatedFearLabel(finalStory, params.generationInput), params.generationInput),
      params.generationInput
    );
    warnings.push(...toStoryWarnings(validation));

    const stageRepairSpreads = collectStageBoundaryRepairSpreads();
    const storageRepairSpreads = collectStorageBoundaryRepairSpreads(finalStory);
    warnings.push(...toStoryWarnings(validation));

    if (shouldRunBoundaryRepair(validation, stageRepairSpreads, storageRepairSpreads)) {
      const targetSpreads = targetSpreadsForBoundaryRepair(validation, stageRepairSpreads, storageRepairSpreads);
      const boundaryPrompt = buildBoundaryRepairPromptText(plan, finalStory, targetSpreads);
      const response = await callStage("boundary_repair", boundaryPrompt, (raw) =>
        parseSegmentPayload(raw, targetSpreads)
      );
      finalPromptMeta = response.promptMeta;
      const repairedScenes = normalizeSegmentScenes("boundary_repair", response.parsed, targetSpreads, plan);
      registerSceneCandidates(sceneCandidatesBySpread, repairedScenes);
      const repairedDirectives = normalizeSegmentDirectives(response.parsed, targetSpreads, plan, {
        existingDirectivesBySpread: imageDirectivesBySpread,
        preserveVisualLocksOnly: true
      });
      const acceptedDirectiveSpreads = mergeBoundaryRepairScenes(scenesBySpread, repairedScenes, plan);
      for (const directive of repairedDirectives) {
        if (acceptedDirectiveSpreads.has(directive.spread)) {
          imageDirectivesBySpread.set(directive.spread, directive);
        }
      }
      finalStory = buildFinalStory(plan, scenesBySpread, imageDirectivesBySpread);
      validation = validateStoryEngineV2(
        normalizeRepeatedPassionLabels(
          normalizeRepeatedFearLabel(finalStory, params.generationInput),
          params.generationInput
        ),
        params.generationInput
      );
      collectStorageBoundaryRepairSpreads(finalStory);
      warnings.push(...toStoryWarnings(validation));
      if (!validation.ok) {
        throw attachStoryCandidateToError(
          new Error(`STORY_ENGINE_V2_INVALID: ${formatStoryEngineV2Invalid(validation)}`),
          finalStory,
          validation,
          buildStoryGenerationDebugSnapshot({
            attempt: 0,
            promptMeta: finalPromptMeta,
            rawText: rawStageOutputs.join("\n\n"),
            parsed: parsedStageOutputs
          })
        );
      }
      emitStageLog("BOUNDARY_REPAIR_OK", { spreads: targetSpreads });
    } else {
      emitStageLog("BOUNDARY_REPAIR_SKIPPED", { spreads: [] });
    }

    const stabilizedSpreads = stabilizeStoryForStorage(
      plan,
      scenesBySpread,
      sceneCandidatesBySpread,
      imageDirectivesBySpread
    );
    if (stabilizedSpreads.size > 0) {
      finalStory = buildFinalStory(plan, scenesBySpread, imageDirectivesBySpread);
      validation = validateStoryEngineV2(
        normalizeRepeatedPassionLabels(
          normalizeRepeatedFearLabel(finalStory, params.generationInput),
          params.generationInput
        ),
        params.generationInput
      );
      emitStageLog("LOCAL_STORAGE_STABILIZE_OK", {
        spreads: Array.from(stabilizedSpreads).sort((a, b) => a - b)
      });
    }

    if (!validation.ok) {
      throw attachStoryCandidateToError(
        new Error(`STORY_ENGINE_V2_INVALID: ${formatStoryEngineV2Invalid(validation)}`),
        finalStory,
        validation,
        buildStoryGenerationDebugSnapshot({
          attempt: 0,
          promptMeta: finalPromptMeta,
          rawText: rawStageOutputs.join("\n\n"),
          parsed: parsedStageOutputs
        })
      );
    }

    const finalStorageParse = finalStorageSchema.safeParse(finalStory);
    let finalStorageResult = finalStorageParse;
    if (!finalStorageResult.success) {
      const targetedSpreads = collectStorageWordWindowSpreadsFromIssues(finalStorageResult.error.issues);
      if (targetedSpreads.length > 0) {
        const targetedStabilizedSpreads = stabilizeStoryForStorage(
          plan,
          scenesBySpread,
          sceneCandidatesBySpread,
          imageDirectivesBySpread,
          targetedSpreads
        );
        if (targetedStabilizedSpreads.size > 0) {
          finalStory = buildFinalStory(plan, scenesBySpread, imageDirectivesBySpread);
          validation = validateStoryEngineV2(
            normalizeRepeatedPassionLabels(
              normalizeRepeatedFearLabel(finalStory, params.generationInput),
              params.generationInput
            ),
            params.generationInput
          );
          emitStageLog("LOCAL_STORAGE_RETRY_OK", {
            spreads: Array.from(targetedStabilizedSpreads).sort((a, b) => a - b)
          });
          finalStorageResult = finalStorageSchema.safeParse(finalStory);
        }
      }
    }
    if (!finalStorageResult.success) {
      const message = finalStorageResult.error.issues.map((issue) => String(issue.message ?? "")).join("; ");
      const storageError = new Error(message || "FINAL_STORY_STORAGE_INVALID");
      (storageError as any).code = "FINAL_STORY_STORAGE_INVALID";
      throw attachStoryCandidateToError(
        storageError,
        finalStory,
        {
          errors: finalStorageResult.error.issues.map((issue) => String(issue.message ?? "")),
          underMinPages: [],
          overMaxPages: [],
          depthIssues: []
        },
        buildStoryGenerationDebugSnapshot({
          attempt: 0,
          promptMeta: finalPromptMeta,
          rawText: rawStageOutputs.join("\n\n"),
          parsed: parsedStageOutputs
        })
      );
    }

    const finalDirectiveValidation = validateImageDirectives(finalStory);
    const missingDirectiveSpreads = Array.from({ length: totalSpreads }, (_, index) => index + 1).filter(
      (spread) => !imageDirectivesBySpread.has(spread)
    );
    if (!finalDirectiveValidation.ok) {
      if (imageDirectivesRequired) {
        throw new Error(`FAILED_QUALITY_IMAGE_DIRECTIVES: ${finalDirectiveValidation.errors.join("; ")}`);
      }
      console.warn(
        JSON.stringify({
          event: "IMAGE_DIRECTIVES_MISSING_FALLBACK",
          ...traceContext,
          reason: finalDirectiveValidation.errors.join("; ")
        })
      );
    } else if (missingDirectiveSpreads.length > 0) {
      console.warn(
        JSON.stringify({
          event: "IMAGE_DIRECTIVES_MISSING_FALLBACK",
          ...traceContext,
          reason: `missing_spreads:${missingDirectiveSpreads.join(",")}`
        })
      );
    }
    console.log(
      JSON.stringify({
        event: "IMAGE_DIRECTIVES_STATUS",
        ...traceContext,
        present: finalDirectiveValidation.ok,
        source: missingDirectiveSpreads.length === 0 && finalDirectiveValidation.ok ? "llm" : "deterministic_fallback",
        count: finalDirectiveValidation.directives.length
      })
    );

    attachStoryWarnings(finalStory as unknown as object, warnings);
    attachStoryGenerationDebug(
      finalStory as unknown as object,
      buildStoryGenerationDebugSnapshot({
        attempt: 0,
        promptMeta: finalPromptMeta,
        rawText: rawStageOutputs.join("\n\n"),
        parsed: parsedStageOutputs
      })
    );
    return finalStory;
  } catch (err: any) {
    if (err && (typeof err === "object" || typeof err === "function")) {
      attachStoryGenerationDebug(
        err,
        buildStoryGenerationDebugSnapshot({
          attempt: 0,
          promptMeta: finalPromptMeta,
          rawText: rawStageOutputs.join("\n\n"),
          parsed: parsedStageOutputs,
          error: err
        })
      );
    }
    throw err;
  }
}
