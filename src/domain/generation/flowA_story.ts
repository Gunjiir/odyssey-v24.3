import { env } from "../../infra/env.js";
import { createLLMProvider, LLMProvider } from "../../providers/llm/factory.js";
import { GenerationInputV1 } from "./generationInput.js";
import { buildStoryPrompt } from "./promptBuilder.js";
import { createStoryOutputSchema, StoryOutput } from "./storyOutput.schema.js";
import { normalizeStoryOutput } from "./normalizeStoryOutput.js";
import { getStoryJsonSchema, STORY_JSON_SCHEMA_NAME } from "./story.schema.js";
import { generateJsonWithSchema } from "../../providers/openaiResponses.js";
import { detectFrenchDrift, strengthenLanguageBlock } from "./languageDriftGuard.js";
import { assertNoForbiddenTerms } from "../safety/promptSanitizer.js";
import { buildVariationPack, formatVariationBlock, type VariationPack } from "../variation/variationPack.js";
import { createHash } from "node:crypto";
import {
  hasEnglishLeak,
  hasMetaLeak,
  sanitizeNarrativeText
} from "../story/sanitize/sanitizePageText.js";
import {
  buildFallbackStoryTitle,
  resolveStoryTitle,
  stripTitleFromNarrativeText
} from "../story/title.js";
import {
  ageProfile,
  countWords,
  applyStoryEngineV2SoftFixes,
  enforceStoryEngineV2,
  validateStoryEngineV2,
  getStrictOutline24,
  resolveCentralSymbol
} from "./storyEngineV2.js";

const STORY_GENERATION_DEBUG_KEY = "__odysseyStoryGenerationDebug";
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

function alignStoryShapeToInput(parsed: unknown, input: GenerationInputV1): unknown {
  if (!parsed || typeof parsed !== "object") return parsed;
  const expectedTotalPages = input.book.totalPages;
  const expectedClimaxCount = input.book.climaxPagesCount;
  const expectedClimaxStart = Math.max(1, expectedTotalPages - expectedClimaxCount + 1);
  const expectedClimaxPages = Array.from({ length: expectedClimaxCount }, (_, i) => expectedClimaxStart + i);
  const source = parsed as Record<string, unknown>;
  const rawTitle =
    typeof source.title === "string"
      ? source.title
      : typeof source.storyTitle === "string"
      ? source.storyTitle
      : source.meta && typeof source.meta === "object" && typeof (source.meta as any).title === "string"
      ? (source.meta as any).title
      : null;
  const title = typeof rawTitle === "string" && rawTitle.trim() ? rawTitle : buildFallbackStoryTitle(input);
  const rawClimax = source.climax_pages;
  const normalizedRawClimax = Array.isArray(rawClimax)
    ? rawClimax.filter((value) => typeof value === "number" && Number.isFinite(value))
    : [];
  const isConsecutive =
    normalizedRawClimax.length === expectedClimaxCount &&
    normalizedRawClimax.every((value, index, arr) => (index === 0 ? true : value === arr[index - 1] + 1));
  const climaxPages = isConsecutive ? normalizedRawClimax : expectedClimaxPages;
  const rawBook = source.book;
  const mustIncludeAliases = createMustIncludeAliasMap(input);
  const outline = getStrictOutline24(expectedClimaxCount, resolveCentralSymbol(input));
  const beatTagByPage = new Map(outline.map((entry) => [entry.page, entry.beatTag]));
  const rawPages = source.pages;
  const pages = Array.isArray(rawPages)
    ? rawPages.map((entry) => {
        if (!entry || typeof entry !== "object") return entry;
        const page = entry as Record<string, unknown>;
        const pageNumber =
          typeof page.page === "number" && Number.isFinite(page.page)
            ? Math.trunc(page.page)
            : null;
        const inferredBeatTag =
          pageNumber && beatTagByPage.has(pageNumber) ? beatTagByPage.get(pageNumber) : undefined;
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
  const rawSummaries = source.page_summaries;
  const page_summaries = Array.isArray(rawSummaries)
    ? rawSummaries.map((entry) => {
        if (!entry || typeof entry !== "object") return entry;
        const summary = entry as Record<string, unknown>;
        return {
          ...summary,
          must_include: normalizeMustIncludeValue(summary.must_include, mustIncludeAliases)
        };
      })
    : rawSummaries;
  const book =
    rawBook && typeof rawBook === "object"
      ? {
          ...(rawBook as Record<string, unknown>),
          total_pages: expectedTotalPages,
          climax_pages_count: expectedClimaxCount
        }
      : rawBook;
  return {
    ...source,
    title,
    book,
    pages,
    climax_pages: climaxPages,
    page_summaries
  };
}

function normalizeWhitespace(value: string) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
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
  const summaries = Array.isArray(source.page_summaries) ? source.page_summaries : [];
  const pages = Array.isArray(source.pages) ? source.pages : [];
  const summaryByPage = new Map<number, string>();
  for (const entry of summaries) {
    if (!entry || typeof entry !== "object") continue;
    const page = Number((entry as any).page);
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

function mergeStorySlices(params: {
  first: unknown;
  second: unknown;
  splitPage: number;
  totalPages: number;
}): unknown {
  const first = params.first && typeof params.first === "object" ? (params.first as Record<string, unknown>) : {};
  const second = params.second && typeof params.second === "object" ? (params.second as Record<string, unknown>) : {};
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

function hasQualityFailureTemplateLeak(story: StoryOutput): boolean {
  const all = story.pages.map((p) => p.text ?? "").join("\n");
  const notes = String((story as any)?.safety?.notes ?? "");
  if (notes.toLowerCase().includes("fallback")) return true;
  const patterns = [
    /\bThe rhythm\b/i,
    /{{[^}]*}}/,
    /\bcount three (?:calm )?breaths\b/i,
    /\bthe child watches, breathes, then takes one chosen step\b/i,
    /\bl'enfant observe le lieu et choisit son rythme\b/i,
    /\bil avance avec prudence et garde son cap\b/i
  ];
  return patterns.some((pattern) => pattern.test(all));
}

export async function generateStory(params: {
  generationInput: GenerationInputV1;
  llm?: LLMProvider;
  seasonAddon?: string;
  continuityBlock?: string;
  seedSource?: string;
  variationSeed?: string;
  variationPack?: VariationPack;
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

  const schema = createStoryOutputSchema({
    totalPages: params.generationInput.book.totalPages,
    climaxPagesCount: params.generationInput.book.climaxPagesCount
  });
  const maxRetries = env.NODE_ENV === "test" ? 2 : 1;
  const repairInstruction =
    "IMPORTANT: Reply with valid JSON only. Follow the schema exactly. Do not add extra fields.";
  const languagePrimary = String(params.generationInput.languages.primary ?? "fr")
    .trim()
    .toLowerCase();
  const languageBlockTarget: "fr" | "en" | "es" | "de" = languagePrimary.startsWith("en")
    ? "en"
    : languagePrimary.startsWith("es")
    ? "es"
    : languagePrimary.startsWith("de")
    ? "de"
    : "fr";
  const enforceNonFrenchLanguage = !languagePrimary.startsWith("fr");
  const strengthenedBlock = strengthenLanguageBlock(languageBlockTarget);
  let languageRetryUsed = false;
  let lastError: unknown = null;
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
  const prompt = buildStoryPrompt(
    params.generationInput,
    params.seasonAddon,
    params.continuityBlock,
    variationBlock
  );
  const densityProfile = ageProfile(params.generationInput.child.age);
  let storyEngineRetryNote: string | null = null;
  const multiCallEnabled = Boolean(env.STORY_MULTI_CALL) && params.generationInput.book.totalPages > 1;
  const totalPages = params.generationInput.book.totalPages;
  const splitPage = Math.floor(totalPages / 2);

  const callStoryLlm = async (systemPrompt: string, userPromptText: string) => {
    if (env.LLM_PROVIDER === "openai" && env.LLM_USE_STRUCTURED_OUTPUTS) {
      if (!env.OPENAI_API_KEY) {
        throw new Error("OPENAI_API_KEY is required for structured outputs");
      }
      const requireChallenges = env.STORY_PROMPT_VERSION === "v2";
      const jsonSchema = getStoryJsonSchema({ requireChallenges }) as unknown as Record<string, unknown>;
      const parsed = await generateJsonWithSchema({
        apiKey: env.OPENAI_API_KEY,
        baseUrl: env.OPENAI_BASE_URL,
        model: env.OPENAI_RESPONSES_MODEL ?? env.OPENAI_MODEL ?? "gpt-4o-mini",
        temperature: env.OPENAI_RESPONSES_TEMPERATURE,
        timeoutMs: env.LLM_TIMEOUT_MS,
        system: systemPrompt,
        user: userPromptText,
        schemaName: STORY_JSON_SCHEMA_NAME,
        jsonSchema
      });
      return { parsed, rawText: null };
    }

    const raw = await llm.generate({ system: systemPrompt, user: userPromptText });
    return { parsed: JSON.parse(raw.trim()), rawText: raw };
  };

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    let rawLlmText: string | null = null;
    let parsedForDebug: unknown = null;
    const extraBlocks: string[] = [];
    if (attempt > 0) extraBlocks.push(repairInstruction);
    if (languageRetryUsed) extraBlocks.push(strengthenedBlock);
    if (storyEngineRetryNote) extraBlocks.push(storyEngineRetryNote);
    const userPrompt = [prompt.user, ...extraBlocks].filter(Boolean).join("\n\n");
    const promptMeta = promptMetaFromText(userPrompt);
    console.log(
      JSON.stringify({
        event: "prompt_built",
        PROMPT_SPEC_VERSION: promptMeta.version,
        PROMPT_VERSION: promptMeta.version,
        PROMPT_MODE: promptMeta.mode,
        PROMPT_CHAR_LEN: promptMeta.charLen,
        PROMPT_SHA256: promptMeta.hash,
        PROMPT_SECTION_IDS: promptMeta.sectionIds,
        STORY_SYSTEM_PROMPT: prompt.system,
        STORY_USER_PROMPT: userPrompt
      })
    );
    assertNoForbiddenTerms("story.system", prompt.system);
    assertNoForbiddenTerms("story.user", userPrompt);
    try {
      let parsed: unknown;
      if (multiCallEnabled) {
        const part1 = await callStoryLlm(prompt.system, userPrompt);
        const alignedPart1 = alignStoryShapeToInput(part1.parsed, params.generationInput);
        const continuityFromPart1 = buildContinuityBlockFromStory(alignedPart1, 1, splitPage);
        const mergedContinuity = [params.continuityBlock, continuityFromPart1]
          .filter((entry) => typeof entry === "string" && entry.trim())
          .join("\n");
        const promptPart2 = buildStoryPrompt(
          params.generationInput,
          params.seasonAddon,
          mergedContinuity || undefined,
          variationBlock
        );
        const userPromptPart2 = [promptPart2.user, ...extraBlocks].filter(Boolean).join("\n\n");
        const promptMeta2 = promptMetaFromText(userPromptPart2);
        console.log(
          JSON.stringify({
            event: "prompt_built_part2",
            PROMPT_SPEC_VERSION: promptMeta2.version,
            PROMPT_VERSION: promptMeta2.version,
            PROMPT_MODE: promptMeta2.mode,
            PROMPT_CHAR_LEN: promptMeta2.charLen,
            PROMPT_SHA256: promptMeta2.hash,
            PROMPT_SECTION_IDS: promptMeta2.sectionIds,
            STORY_SYSTEM_PROMPT: promptPart2.system,
            STORY_USER_PROMPT: userPromptPart2
          })
        );

        const part2 = await callStoryLlm(promptPart2.system, userPromptPart2);
        const alignedPart2 = alignStoryShapeToInput(part2.parsed, params.generationInput);
        parsed = mergeStorySlices({
          first: alignedPart1,
          second: alignedPart2,
          splitPage,
          totalPages
        });
        const rawParts = [part1.rawText, part2.rawText].filter(Boolean);
        rawLlmText = rawParts.length ? rawParts.join("\n\n--- PART 2 ---\n\n") : null;
        parsedForDebug = { part1: alignedPart1, part2: alignedPart2 };
      } else {
        const single = await callStoryLlm(prompt.system, userPrompt);
        rawLlmText = single.rawText;
        parsed = single.parsed;
      }
      parsedForDebug = parsed;
      const validated = schema.parse(alignStoryShapeToInput(parsed, params.generationInput));
      const normalized = normalizeStoryOutput(validated);
      const sanitizedPages = normalized.pages.map((page) => {
        const sanitized = sanitizeNarrativeText(page.text ?? "", languagePrimary);
        return {
          ...page,
          text: sanitized.text,
          __sanitizeRemovedRatio: sanitized.removedRatio,
          __sanitizeMetaLeak: sanitized.hadMetaLeak,
          __sanitizeEnglishLeak: sanitized.hadEnglishLeak
        };
      });
      const heavilySanitizedPages = sanitizedPages
        .filter((page) => Number((page as any).__sanitizeRemovedRatio ?? 0) > 0.3)
        .map((page) => page.page);
      if (heavilySanitizedPages.length && attempt < maxRetries) {
        storyEngineRetryNote =
          `STORY_ENGINE_V2_RETRY: Remove template/meta leakage and regenerate pages ${heavilySanitizedPages.join(
            ", "
          )} as pure in-world narrative prose only.`;
        lastError = new Error("STORY_ENGINE_V2_META_SANITIZE_HEAVY");
        continue;
      }
      const normalizedSanitized = {
        ...normalized,
        title: resolveStoryTitle({
          candidate: normalized.title,
          input: params.generationInput,
          locale: languagePrimary
        }),
        pages: sanitizedPages.map((page) => {
          const next = { ...page } as Record<string, unknown>;
          delete next.__sanitizeRemovedRatio;
          delete next.__sanitizeMetaLeak;
          delete next.__sanitizeEnglishLeak;
          return next;
        })
      } as StoryOutput;
      const underMinPages = normalizedSanitized.pages
        .filter((page) => countWords(page.text ?? "") < densityProfile.minWordsPerSpread)
        .map((page) => page.page);
      const overMaxPages = normalizedSanitized.pages
        .filter((page) => countWords(page.text ?? "") > densityProfile.maxWordsPerSpread)
        .map((page) => page.page);

      if (
        env.NODE_ENV !== "test" &&
        !env.ODYSSEY_SIM_MODE &&
        (underMinPages.length > 0 || overMaxPages.length > 0) &&
        attempt < maxRetries
      ) {
        const underBlock = underMinPages.length
          ? `under minimum density (${underMinPages.join(", ")})`
          : "";
        const overBlock = overMaxPages.length
          ? `over maximum density (${overMaxPages.join(", ")})`
          : "";
        const joiner = underBlock && overBlock ? " and " : "";
        storyEngineRetryNote =
          `STORY_ENGINE_V2_RETRY: Pages ${underBlock}${joiner}${overBlock}. ` +
          `Regenerate only those pages with strict word bounds and keep deterministic 12-page outline.`;
        lastError = new Error("STORY_ENGINE_V2_DENSITY_OUT_OF_RANGE");
        continue;
      }

      if (enforceNonFrenchLanguage && !languageRetryUsed) {
        const concatenated = normalizedSanitized.pages.map((page) => page.text ?? "").join(" ");
        if (detectFrenchDrift(concatenated)) {
          languageRetryUsed = true;
          lastError = new Error("LANGUAGE_ENFORCEMENT_FAILED");
          if (attempt < maxRetries) {
            continue;
          }
        }
      }
      if (languagePrimary.startsWith("fr")) {
        const leakPages = normalizedSanitized.pages
          .filter((page) => hasEnglishLeak(page.text ?? "", languagePrimary))
          .map((page) => page.page);
        if (leakPages.length && attempt < maxRetries) {
          languageRetryUsed = true;
          storyEngineRetryNote =
            `STORY_ENGINE_V2_RETRY: French-only output required. Regenerate pages ${leakPages.join(
              ", "
            )} without English words.`;
          lastError = new Error("LANGUAGE_ENFORCEMENT_FR_LEAK");
          continue;
        }
      }
      const enforced = shouldRewriteStoryWithEngineV2()
        ? enforceStoryEngineV2(normalizedSanitized, params.generationInput)
        : normalizedSanitized;
      const enforcedTitle = resolveStoryTitle({
        candidate: enforced.title,
        input: params.generationInput,
        locale: languagePrimary
      });
      const postSanitizedPages = enforced.pages.map((page) => ({
        ...page,
        text: sanitizeNarrativeText(
          stripTitleFromNarrativeText(page.text ?? "", enforcedTitle),
          languagePrimary
        ).text
      }));
      const postSanitizedStory = { ...enforced, title: enforcedTitle, pages: postSanitizedPages };
      const metaLeakPages = postSanitizedStory.pages
        .filter((page) => hasMetaLeak(page.text ?? ""))
        .map((page) => page.page);
      const englishLeakPages = languagePrimary.startsWith("fr")
        ? postSanitizedStory.pages
            .filter((page) => hasEnglishLeak(page.text ?? "", languagePrimary))
            .map((page) => page.page)
        : [];
      if ((metaLeakPages.length || englishLeakPages.length) && attempt < maxRetries) {
        storyEngineRetryNote =
          "STORY_ENGINE_V2_RETRY: Rewrite failing pages as pure in-world prose, no meta labels/instructions, FR only.";
        lastError = new Error("STORY_ENGINE_V2_META_LANGUAGE_LEAK");
        continue;
      }
      let validation = validateStoryEngineV2(postSanitizedStory, params.generationInput);
      let finalStory = postSanitizedStory;
      let softenedValidation = validation;
      let softenedApplied = false;
      if (!validation.ok) {
        const softened = applyStoryEngineV2SoftFixes(postSanitizedStory, params.generationInput);
        if (softened.applied.length) {
          softenedApplied = true;
          softenedValidation = validateStoryEngineV2(softened.story, params.generationInput);
          if (softenedValidation.ok) {
            finalStory = softened.story;
          } else {
            finalStory = softened.story;
          }
        }
      }
      if (!softenedValidation.ok) {
        const enforceBase = softenedApplied ? finalStory : postSanitizedStory;
        const enforced = enforceStoryEngineV2(enforceBase, params.generationInput);
        const enforcedValidation = validateStoryEngineV2(enforced, params.generationInput);
        if (enforcedValidation.ok) {
          finalStory = enforced;
          validation = enforcedValidation;
          softenedValidation = enforcedValidation;
        } else {
          validation = enforcedValidation;
          softenedValidation = enforcedValidation;
        }
      }
      if (!softenedValidation.ok) {
        const depthHint = softenedValidation.depthIssues.length
          ? ` Depth issues: ${softenedValidation.depthIssues.slice(0, 3).join(", ")}.`
          : "";
        storyEngineRetryNote =
          `STORY_ENGINE_V2_RETRY: Fix structural/depth/density errors: ` +
          `${softenedValidation.errors.slice(0, 6).join("; ")}.${depthHint}`;
        lastError = new Error(
          `STORY_ENGINE_V2_INVALID: ${softenedValidation.errors.slice(0, 8).join("; ")}`
        );
        if (attempt < maxRetries) {
          continue;
        }
        throw lastError;
      }
      if (env.NODE_ENV !== "test" && hasQualityFailureTemplateLeak(finalStory)) {
        const qualityErr = new Error("FAILED_QUALITY");
        (qualityErr as any).code = "FAILED_QUALITY";
        throw qualityErr;
      }

      attachStoryGenerationDebug(
        finalStory as unknown as object,
        buildStoryGenerationDebugSnapshot({
          attempt,
          promptMeta,
          rawText: rawLlmText,
          parsed: parsedForDebug
        })
      );

      return finalStory;
    } catch (err: any) {
      if (err && (typeof err === "object" || typeof err === "function")) {
        attachStoryGenerationDebug(
          err,
          buildStoryGenerationDebugSnapshot({
            attempt,
            promptMeta,
            rawText: rawLlmText,
            parsed: parsedForDebug,
            error: err
          })
        );
      }
      if (String(err?.message ?? "").includes("LLM_REFUSAL") || err?.code === "LLM_REFUSAL") {
        throw err;
      }
      lastError = err;
      if (attempt >= maxRetries) break;
    }
  }
  throw lastError ?? new Error("LLM output validation failed");
}
