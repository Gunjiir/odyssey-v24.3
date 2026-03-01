import { z } from "zod";
import {
  beatTag,
  storyOutputV3Schema,
  type StoryOutputV3Core,
  type StoryScene,
  type StorySceneSummary
} from "./storyOutputV3.schema.js";
import { validateImageDirectives } from "./imageDirectives.js";

const tokenEnum = z.enum([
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
]);

const pageSchema = z
  .object({
    page: z.number().int().positive(),
    text: z.string(),
    secondary_echo: z.string().nullable(),
    beat_tag: beatTag,
    sceneIntent: z.string().optional(),
    secondaryCharacters: z.array(z.string()).optional(),
    externalChallenge: z.string().optional(),
    internalChallenge: z.string().optional()
  })
  .strict();

const pageSummarySchema = z
  .object({
    page: z.number().int().positive(),
    beat_tag: beatTag,
    short_summary: z.string(),
    must_include: z.array(tokenEnum).min(1)
  })
  .strict();

const legacyStorySchema = z
  .object({
    type: z.literal("STORY_JSON"),
    title: z.string(),
    age_mode: z.enum(["COCON", "ACTION", "HEROIQUE"]),
    universe_category: z.string(),
    narrative_archetype: z.string(),
    hero: z
      .object({
        name: z.string(),
        age: z.number(),
        gender: z.enum(["M", "F", "Neutre", "Unknown"]),
        avatar_description: z.string(),
        aura_color: z.string(),
        magic_symbol: z.string()
      })
      .strict(),
    book: z
      .object({
        total_pages: z.number().int().positive(),
        climax_pages_count: z.number().int().positive(),
        pegi_level: z.union([z.literal(3), z.literal(7)])
      })
      .strict(),
    pages: z.array(pageSchema),
    climax_pages: z.array(z.number().int().positive()),
    final_badge: z.string(),
    closing_mantra: z.string(),
    page_summaries: z.array(pageSummarySchema),
    safety: z
      .object({
        content_filter_strict: z.boolean(),
        hallucination_guard: z.boolean(),
        notes: z.string()
      })
      .strict()
  })
  .strict();

const FRENCH_STOPWORDS = new Set([
  "alors",
  "avec",
  "aussi",
  "dans",
  "de",
  "des",
  "du",
  "elle",
  "elles",
  "encore",
  "entre",
  "et",
  "eux",
  "il",
  "ils",
  "je",
  "la",
  "le",
  "les",
  "leur",
  "lui",
  "mais",
  "meme",
  "mes",
  "mon",
  "ne",
  "nous",
  "notre",
  "ou",
  "par",
  "pas",
  "plus",
  "pour",
  "que",
  "qui",
  "sa",
  "se",
  "ses",
  "son",
  "sur",
  "tes",
  "toi",
  "ton",
  "tu",
  "un",
  "une",
  "vers",
  "vos",
  "votre"
]);

const DIRECTIVE_LEAK_PATTERNS: RegExp[] = [
  /\bdirective\b/i,
  /\bbeat_tag\b/i,
  /\boutput json\b/i,
  /\bsceneintent\b/i,
  /\bvariation_pack\b/i,
  /\bseed_used\b/i,
  /\btemplate_id\b/i,
  /^\s*[A-Z0-9_]+:\s*.+$/m
];

const ENGLISH_LEAK_PATTERNS: RegExp[] = [
  /\bNearby\b/i,
  /\bThe rhythm\b/i,
  /\bsoftens\b/i,
  /\bsteadily\b/i,
  /\bOutput\b/i,
  /\bReturn\b/i
];

const SYNTHETIC_FILLER_PATTERNS: RegExp[] = [
  /\bCe detail relie\b/i,
  /\brepere discret\b/i,
  /\bLe lieu montre alors comment\b/i,
  /\ben memoire pour mieux comprendre la suite\b/i,
  /\ble pas suivant devient plus lisible\b/i,
  /\bAutour de .+ devient plus lisible\b/i
];

export type StoryCompatPage = z.infer<typeof pageSchema>;
export type StoryCompatSummary = z.infer<typeof pageSummarySchema>;
export type StoryShape = "V3" | "LEGACY";
export type StoryOutput = StoryOutputV3Core & {
  pages: StoryCompatPage[];
  page_summaries: StoryCompatSummary[];
  climax_pages: number[];
  book: StoryOutputV3Core["book"] & {
    total_pages: number;
    climax_pages_count: number;
  };
};

function omitRecordKeys<T extends Record<string, unknown>>(source: T, keys: string[]): T {
  const next = { ...source };
  for (const key of keys) {
    delete next[key];
  }
  return next;
}

function normalizeSpaces(value: string): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function countWords(text: string): number {
  const matches = String(text ?? "").match(/\p{L}[\p{L}'-]*/gu);
  return matches ? matches.length : 0;
}

function splitSentences(text: string): string[] {
  return String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => normalizeSpaces(sentence))
    .filter(Boolean);
}

function sentenceCount(text: string): number {
  return splitSentences(text).length;
}

function maxSentencesPerBlock(spread: number): number {
  return spread === 12 ? 3 : 2;
}

function sceneBlockBounds(spread: number): { min: number; max: number } {
  if (spread >= 1 && spread <= 3) return { min: 4, max: 6 };
  if (spread >= 10 && spread <= 11) return { min: 4, max: 6 };
  if (spread === 12) return { min: 3, max: 4 };
  return { min: 3, max: 5 };
}

function storyWordBounds(ageMode: StoryOutputV3Core["age_mode"]): { min: number; max: number } {
  if (ageMode === "COCON") return { min: 110, max: 150 };
  if (ageMode === "HEROIQUE") return { min: 250, max: 300 };
  return { min: 160, max: 220 };
}

function storyHardWordWindow(ageMode: StoryOutputV3Core["age_mode"]): { min: number; max: number } {
  const target = storyWordBounds(ageMode);
  if (ageMode === "COCON") {
    return { min: Math.max(60, target.min - 30), max: target.max + 35 };
  }
  if (ageMode === "HEROIQUE") {
    return { min: Math.max(140, target.min - 40), max: target.max + 55 };
  }
  return { min: Math.max(100, target.min - 35), max: target.max + 45 };
}

export function detectStoryShape(value: unknown): StoryShape {
  if (
    value &&
    typeof value === "object" &&
    ((value as any).type === "STORY_JSON_V3" || Array.isArray((value as any).scenes))
  ) {
    return "V3";
  }
  return "LEGACY";
}

export function stripCompatMirrorsFromV3Candidate(value: unknown): unknown {
  if (detectStoryShape(value) !== "V3" || !value || typeof value !== "object") return value;
  const source = omitRecordKeys(value as Record<string, unknown>, [
    "pages",
    "page_summaries",
    "climax_pages"
  ]);
  if (!source.book || typeof source.book !== "object") return source;
  return {
    ...source,
    book: omitRecordKeys(source.book as Record<string, unknown>, ["total_pages", "climax_pages_count"])
  };
}

function splitTextIntoParagraphBlocks(text: string): string[] {
  const explicit = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/g)
    .map((paragraph) => normalizeSpaces(paragraph))
    .filter(Boolean);
  if (!explicit.length) return [];
  const blocks: string[] = [];
  for (const paragraph of explicit) {
    const sentences = splitSentences(paragraph);
    if (sentences.length <= 2) {
      blocks.push(paragraph);
      continue;
    }
    for (let index = 0; index < sentences.length; index += 2) {
      blocks.push(sentences.slice(index, index + 2).join(" "));
    }
  }
  return blocks;
}

function rebalanceBlocks(blocks: string[], spread: number): string[] {
  const bounds = sceneBlockBounds(spread);
  const sentences = blocks.flatMap((block) => splitSentences(block));
  if (!sentences.length) return [];
  const target = Math.max(bounds.min, Math.min(bounds.max, blocks.length || bounds.min));
  const chunkSize = Math.max(1, Math.min(2, Math.ceil(sentences.length / target)));
  const rebalanced: string[] = [];
  for (let index = 0; index < sentences.length; index += chunkSize) {
    rebalanced.push(sentences.slice(index, index + chunkSize).join(" "));
  }
  if (spread === 12 && rebalanced.length >= 2) {
    const last = rebalanced[rebalanced.length - 1];
    const lastSentences = splitSentences(last);
    if (lastSentences.length > 1) {
      rebalanced.splice(rebalanced.length - 1, 1, ...lastSentences.slice(0, -1), lastSentences.at(-1) ?? last);
    }
  }
  return rebalanced.slice(0, bounds.max);
}

export function splitTextIntoSceneBlocks(text: string, spread: number): string[] {
  const normalized = normalizeSpaces(String(text ?? "").replace(/\r\n/g, "\n"));
  if (!normalized) return [];
  const bounds = sceneBlockBounds(spread);
  const explicit = splitTextIntoParagraphBlocks(text);
  let blocks = explicit.length ? explicit : splitSentences(normalized);
  if (!blocks.length) return [];
  if (
    blocks.some((block) => sentenceCount(block) > maxSentencesPerBlock(spread)) ||
    blocks.length < bounds.min ||
    blocks.length > bounds.max
  ) {
    blocks = rebalanceBlocks(blocks, spread);
  }
  return blocks
    .map((block) => normalizeSpaces(block))
    .filter(Boolean)
    .slice(0, bounds.max);
}

export function joinSceneBlocks(blocks: string[]): string {
  return blocks.map((block) => normalizeSpaces(block)).filter(Boolean).join("\n\n");
}

function trimTextToWordLimit(text: string, maxWords: number): string {
  if (maxWords <= 0) return "";
  const sentences = splitSentences(text);
  if (!sentences.length) return "";
  const kept: string[] = [];
  let total = 0;
  for (const sentence of sentences) {
    const words = countWords(sentence);
    if (total + words <= maxWords || kept.length === 0) {
      kept.push(sentence);
      total += words;
      continue;
    }
    break;
  }
  const merged = normalizeSpaces(kept.join(" "));
  if (countWords(merged) <= maxWords) return merged;
  const tokens = merged.split(/\s+/).filter(Boolean).slice(0, maxWords);
  return normalizeSpaces(tokens.join(" ")).replace(/[.!?]*$/g, ".").trim();
}

function stripSyntheticFillerFromBlock(block: string): string {
  const sentences = splitSentences(block).filter(
    (sentence) => !SYNTHETIC_FILLER_PATTERNS.some((pattern) => pattern.test(sentence))
  );
  return normalizeSpaces(sentences.join(" "));
}

function compactSceneToWordBounds(
  scene: StoryScene,
  ageMode: StoryOutputV3Core["age_mode"]
): StoryScene {
  const wordBounds = storyWordBounds(ageMode);
  const blockBounds = sceneBlockBounds(scene.spread);
  let blocks = scene.blocks.map((block) => normalizeSpaces(block)).filter(Boolean);
  let words = countWords(joinSceneBlocks(blocks));
  if (words <= wordBounds.max) {
    return {
      ...scene,
      blocks
    };
  }

  while (words > wordBounds.max && blocks.length > blockBounds.min) {
    const last = blocks[blocks.length - 1] ?? "";
    if (!SYNTHETIC_FILLER_PATTERNS.some((pattern) => pattern.test(last))) break;
    const nextBlocks = blocks.slice(0, -1);
    const nextWords = countWords(joinSceneBlocks(nextBlocks));
    if (nextWords < wordBounds.min) break;
    blocks = nextBlocks;
    words = nextWords;
  }

  blocks = blocks
    .map((block) => stripSyntheticFillerFromBlock(block))
    .filter(Boolean);
  words = countWords(joinSceneBlocks(blocks));

  if (words > wordBounds.max && blocks.length) {
    const trimmedBlocks = [...blocks];
    const prefixWords = trimmedBlocks.slice(0, -1).reduce((sum, block) => sum + countWords(block), 0);
    const remainingBudget = Math.max(1, wordBounds.max - prefixWords);
    trimmedBlocks[trimmedBlocks.length - 1] = trimTextToWordLimit(
      trimmedBlocks[trimmedBlocks.length - 1] ?? "",
      remainingBudget
    );
    blocks = trimmedBlocks.filter(Boolean);
  }

  return {
    ...scene,
    blocks: splitTextIntoSceneBlocks(joinSceneBlocks(blocks), scene.spread)
  };
}

function splitBlockOnce(block: string): string[] {
  const normalized = normalizeSpaces(block);
  if (!normalized) return [];
  const sentences = splitSentences(normalized);
  if (sentences.length > 1) {
    const midpoint = Math.ceil(sentences.length / 2);
    return [
      normalizeSpaces(sentences.slice(0, midpoint).join(" ")),
      normalizeSpaces(sentences.slice(midpoint).join(" "))
    ].filter(Boolean);
  }
  const commaParts = normalized
    .split(/,\s+/)
    .map((part) => normalizeSpaces(part))
    .filter(Boolean);
  if (commaParts.length > 1) {
    const midpoint = Math.ceil(commaParts.length / 2);
    return [
      normalizeSpaces(commaParts.slice(0, midpoint).join(", ")),
      normalizeSpaces(commaParts.slice(midpoint).join(", "))
    ].filter(Boolean);
  }
  return [normalized];
}

function extractSceneKeywords(text: string, heroName: string): string[] {
  const heroParts = normalizeSpaces(heroName)
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const genericKeywords = new Set([
    "scene",
    "avance",
    "avancee",
    "avancees",
    "regarde",
    "regarder",
    "doucement",
    "autour",
    "geste",
    "petit",
    "petite",
    "utile"
  ]);
  const words = Array.from(text.matchAll(/\p{L}[\p{L}'-]*/gu))
    .map((match) =>
      normalizeSpaces(match[0])
        .toLowerCase()
        .replace(/^(?:d|l|qu|n|j|t|s|m|c)'/i, "")
    )
    .filter((word) => word.length >= 4)
    .filter((word) => !FRENCH_STOPWORDS.has(word))
    .filter((word) => !genericKeywords.has(word))
    .filter((word) => !heroParts.includes(word));
  return Array.from(new Set(words)).slice(0, 8);
}

function sentenceCase(value: string): string {
  const normalized = normalizeSpaces(value);
  if (!normalized) return normalized;
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function lowerCaseFirst(value: string): string {
  const normalized = normalizeSpaces(value);
  if (!normalized) return normalized;
  return normalized.charAt(0).toLowerCase() + normalized.slice(1);
}

function trimSentenceEnding(value: string): string {
  return normalizeSpaces(value).replace(/[.!?]+$/g, "");
}

function buildSceneAnchor(keywords: string[], blockIndex: number): string {
  const primary = keywords[blockIndex % keywords.length] ?? keywords[0] ?? "le lieu";
  const secondary = keywords[(blockIndex + 1) % keywords.length];
  if (secondary && secondary !== primary) {
    return `${primary} et ${secondary}`;
  }
  return primary;
}

function pickReferenceFragment(sourceBlocks: string[], blockIndex: number, heroName: string): string {
  const heroParts = normalizeSpaces(heroName)
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const candidates = sourceBlocks
    .flatMap((block) => splitSentences(block))
    .map((sentence) => trimSentenceEnding(sentence))
    .filter((sentence) => countWords(sentence) >= 5)
    .filter((sentence) => !DIRECTIVE_LEAK_PATTERNS.some((pattern) => pattern.test(sentence)))
    .filter((sentence) => !ENGLISH_LEAK_PATTERNS.some((pattern) => pattern.test(sentence)))
    .filter((sentence) => {
      const lower = sentence.toLowerCase();
      return !heroParts.some((part) => part && lower === part);
    });
  return candidates[blockIndex % candidates.length] ?? trimSentenceEnding(sourceBlocks[0] ?? "");
}

function buildExpansionSentences(params: {
  heroName: string;
  keywords: string[];
  spread: number;
  blockIndex: number;
  sourceBlocks: string[];
}): [string, string] {
  const anchor = buildSceneAnchor(params.keywords, params.blockIndex);
  const fragment = lowerCaseFirst(
    pickReferenceFragment(params.sourceBlocks, params.blockIndex, params.heroName) ||
      `${params.heroName} avance en suivant ${anchor}`
  );
  const firstVariants = [
    `${params.heroName} reprend ce repere autour de ${anchor}, tandis que ${fragment}`,
    `Autour de ${anchor}, ${fragment}, et le pas suivant devient plus lisible`,
    `${fragment}, avec ${anchor} qui revient comme un repere discret pour ${params.heroName}`
  ];
  const secondVariants = [
    `Ce detail relie ${anchor} au mouvement qui vient juste apres`,
    `${params.heroName} garde ${anchor} en memoire pour mieux comprendre la suite`,
    `Le lieu montre alors comment ${anchor} peut guider le prochain choix`
  ];
  const first = sentenceCase(firstVariants[params.blockIndex % firstVariants.length] ?? firstVariants[0]);
  const second = sentenceCase(secondVariants[params.blockIndex % secondVariants.length] ?? secondVariants[0]);
  return [`${first}.`, `${second}.`];
}

function buildLongExpansionSentence(params: {
  heroName: string;
  keywords: string[];
  blockIndex: number;
  sourceBlocks: string[];
}): string {
  const anchor = buildSceneAnchor(params.keywords, params.blockIndex);
  const echo = buildSceneAnchor(params.keywords, params.blockIndex + 2);
  const fragment = lowerCaseFirst(
    pickReferenceFragment(params.sourceBlocks, params.blockIndex + 1, params.heroName) ||
      `${params.heroName} revient a ${anchor}`
  );
  const variants = [
    `${params.heroName} relit ${anchor} dans le meme elan, pendant que ${fragment}, et ${echo} donne plus d'epaisseur a la suite`,
    `En suivant ${anchor}, ${fragment}, puis ${echo} revient comme une preuve discrete que le chemin continue d'apprendre quelque chose a ${params.heroName}`,
    `${fragment}, et ${params.heroName} comprend alors que ${anchor} et ${echo} appartiennent au meme mouvement`
  ];
  return `${sentenceCase(variants[params.blockIndex % variants.length] ?? variants[0])}.`;
}

function buildExpandedTwoSentenceBlock(params: {
  heroName: string;
  keywords: string[];
  blockIndex: number;
  sourceBlocks: string[];
}): string {
  const [, secondSentence] = buildExpansionSentences({
    heroName: params.heroName,
    keywords: params.keywords,
    spread: 0,
    blockIndex: params.blockIndex,
    sourceBlocks: params.sourceBlocks
  });
  const longSentence = buildLongExpansionSentence({
    heroName: params.heroName,
    keywords: params.keywords,
    blockIndex: params.blockIndex,
    sourceBlocks: params.sourceBlocks
  });
  return normalizeSpaces(`${longSentence} ${secondSentence}`);
}

function densifyEndingBlock(params: {
  block: string;
  heroName: string;
  keywords: string[];
  blockIndex: number;
}): string {
  const sentences = splitSentences(params.block);
  const primary = sentenceCase(
    normalizeSpaces(sentences[0] ?? `${params.heroName} garde ce qu'il vient d'apprendre`)
  ).replace(/[.!?]+$/g, "");
  const secondary = buildLongExpansionSentence({
    heroName: params.heroName,
    keywords: params.keywords,
    blockIndex: params.blockIndex,
    sourceBlocks: [params.block, ...params.keywords.map((keyword) => `${params.heroName} remarque ${keyword}`)]
  });
  return normalizeSpaces(`${primary}. ${secondary}`);
}

function expandSceneBlocks(scene: StoryScene, heroName: string, ageMode: StoryOutputV3Core["age_mode"]): string[] {
  const bounds = sceneBlockBounds(scene.spread);
  const originalBlocks = scene.blocks.map((block) => normalizeSpaces(block)).filter(Boolean);
  let blocks = [...originalBlocks];

  while (blocks.length < bounds.min) {
    const candidateIndex = blocks.findIndex((block) => splitBlockOnce(block).length > 1);
    if (candidateIndex === -1) break;
    const parts = splitBlockOnce(blocks[candidateIndex]);
    if (parts.length < 2) break;
    blocks.splice(candidateIndex, 1, ...parts);
  }

  if (scene.spread === 12 && blocks.length) {
    blocks = blocks.map((block, index) => {
      const sentences = splitSentences(block);
      if (index < blocks.length - 1) {
        const maxSentences = maxSentencesPerBlock(scene.spread);
        return normalizeSpaces(sentences.slice(0, maxSentences).join(" "));
      }
      return `${sentenceCase(sentences.at(-1) ?? block).replace(/[.!?]+$/g, "")}.`;
    });
    const last = blocks[blocks.length - 1];
    if (countWords(last) > 12) {
      const words = last.match(/\p{L}[\p{L}'-]*/gu) ?? [];
      blocks[blocks.length - 1] = `${sentenceCase(words.slice(0, 12).join(" ")).replace(/[.!?]+$/g, "")}.`;
    }
  }

  return blocks
    .map((block) => normalizeSpaces(block))
    .filter(Boolean)
    .slice(0, bounds.max);
}

function collapseSummaries(summaries: StoryCompatSummary[]): string {
  const unique = Array.from(
    new Set(
      summaries
        .map((summary) => normalizeSpaces(summary.short_summary))
        .filter(Boolean)
    )
  );
  return unique.join(" / ");
}

function unionMustInclude(summaries: StoryCompatSummary[]): StoryCompatSummary["must_include"] {
  const out = new Set<StoryCompatSummary["must_include"][number]>();
  for (const summary of summaries) {
    for (const token of summary.must_include) {
      out.add(token);
    }
  }
  return out.size ? Array.from(out.values()) : ["HERO"];
}

function mapLegacyBeatTagToSummary(
  pages: StoryCompatPage[],
  summaries: StoryCompatSummary[]
): StoryScene["beat_tag"] {
  return summaries[0]?.beat_tag ?? pages[0]?.beat_tag ?? "explore";
}

export function withCompatMirrors(story: StoryOutputV3Core): StoryOutput {
  const pages: StoryCompatPage[] = story.scenes.map((scene) => ({
    page: scene.spread,
    text: joinSceneBlocks(scene.blocks),
    secondary_echo: scene.secondary_echo,
    beat_tag: scene.beat_tag
  }));
  const page_summaries: StoryCompatSummary[] = story.scene_summaries.map((summary) => ({
    page: summary.spread,
    beat_tag: summary.beat_tag,
    short_summary: summary.short_summary,
    must_include: summary.must_include
  }));
  return {
    ...story,
    pages,
    page_summaries,
    climax_pages: [...story.climax_spreads],
    book: {
      ...story.book,
      total_pages: story.book.physical_pages,
      climax_pages_count: story.climax_spreads.length
    }
  };
}

export function withCompatMirrorsV3(story: StoryOutputV3Core): StoryOutput {
  return withCompatMirrors(story);
}

export function applyV3QualityFloor(story: StoryOutputV3Core): StoryOutputV3Core {
  // Structural only: keep the LLM prose intact and avoid synthetic narrative expansion.
  return {
    ...story,
    scenes: story.scenes.map((scene) => ({
      ...scene,
      blocks: expandSceneBlocks(scene, story.hero.name, story.age_mode)
    }))
  };
}

export function compactV3StoryForStorage(story: StoryOutputV3Core): StoryOutputV3Core {
  return {
    ...story,
    scenes: story.scenes.map((scene) => compactSceneToWordBounds(scene, story.age_mode))
  };
}

export function syncCompatTextIntoScenes(story: StoryOutput): StoryOutput {
  const pagesBySpread = new Map(
    (Array.isArray(story.pages) ? story.pages : []).map((page) => [page.page, page])
  );
  const scenes = story.scenes.map((scene) => {
    const page = pagesBySpread.get(scene.spread);
    if (!page) return scene;
    return {
      ...scene,
      secondary_echo: page.secondary_echo ?? scene.secondary_echo,
      beat_tag: page.beat_tag,
      blocks: splitTextIntoSceneBlocks(page.text, scene.spread)
    };
  });
  return withCompatMirrors({
    ...story,
    scenes,
    scene_summaries: story.scene_summaries
  });
}

export function adaptLegacyStoryToV3(legacy: z.infer<typeof legacyStorySchema>): StoryOutput {
  const pagesPerScene = legacy.pages.length === 24 ? 2 : 1;
  const totalSpreads = 12;
  const scenes: StoryScene[] = [];
  const sceneSummaries: StorySceneSummary[] = [];
  for (let spread = 1; spread <= totalSpreads; spread += 1) {
    const start = (spread - 1) * pagesPerScene;
    const pageGroup = legacy.pages.slice(start, start + pagesPerScene);
    const summaryGroup = legacy.page_summaries.slice(start, start + pagesPerScene);
    const mergedText = joinSceneBlocks(pageGroup.map((page) => page.text));
    scenes.push({
      spread,
      beat_tag: mapLegacyBeatTagToSummary(pageGroup, summaryGroup),
      blocks: splitTextIntoSceneBlocks(mergedText, spread),
      secondary_echo: pageGroup.find((page) => page.secondary_echo)?.secondary_echo ?? null
    });
    sceneSummaries.push({
      spread,
      beat_tag: mapLegacyBeatTagToSummary(pageGroup, summaryGroup),
      short_summary: collapseSummaries(summaryGroup),
      must_include: unionMustInclude(summaryGroup)
    });
  }
  const climaxSpreads = Array.from(
    new Set(
      legacy.climax_pages.map((page) =>
        Math.max(1, Math.min(12, Math.ceil(Number(page) / Math.max(1, pagesPerScene))))
      )
    )
  ).sort((a, b) => a - b);
  return withCompatMirrors({
    type: "STORY_JSON_V3",
    title: legacy.title,
    age_mode: legacy.age_mode,
    universe_category: legacy.universe_category,
    narrative_archetype: legacy.narrative_archetype,
    hero: legacy.hero,
    book: {
      total_spreads: totalSpreads,
      physical_pages: 24,
      pegi_level: legacy.book.pegi_level
    },
    scenes,
    climax_spreads: climaxSpreads.length ? climaxSpreads : [10, 11],
    final_badge: legacy.final_badge,
    closing_mantra: legacy.closing_mantra,
    scene_summaries: sceneSummaries,
    safety: legacy.safety
  });
}

function validateBlocks(story: StoryOutputV3Core) {
  const wordBounds = storyWordBounds(story.age_mode);
  const hardWordWindow = storyHardWordWindow(story.age_mode);
  const sceneErrors: string[] = [];
  for (const scene of story.scenes) {
    const bounds = sceneBlockBounds(scene.spread);
    if (scene.blocks.length < bounds.min || scene.blocks.length > bounds.max) {
      sceneErrors.push(`scene ${scene.spread} blocks must be ${bounds.min}-${bounds.max}`);
    }
    const merged = joinSceneBlocks(scene.blocks);
    const words = countWords(merged);
    if (words < hardWordWindow.min || words > hardWordWindow.max) {
      sceneErrors.push(
        `scene ${scene.spread} words outside hard window ${hardWordWindow.min}-${hardWordWindow.max} (target ${wordBounds.min}-${wordBounds.max})`
      );
    }
    for (const block of scene.blocks) {
      const normalized = normalizeSpaces(block);
      if (!normalized) {
        sceneErrors.push(`scene ${scene.spread} contains an empty block`);
        continue;
      }
      const sentences = sentenceCount(normalized);
      const maxSentences = maxSentencesPerBlock(scene.spread);
      if (sentences < 1 || sentences > maxSentences) {
        sceneErrors.push(
          `scene ${scene.spread} blocks must contain 1-${maxSentences} sentences`
        );
      }
      if (DIRECTIVE_LEAK_PATTERNS.some((pattern) => pattern.test(normalized))) {
        sceneErrors.push(`scene ${scene.spread} contains directive leakage`);
      }
      if (ENGLISH_LEAK_PATTERNS.some((pattern) => pattern.test(normalized))) {
        sceneErrors.push(`scene ${scene.spread} contains English leakage`);
      }
    }
    if (scene.spread === 12) {
      const lastBlock = scene.blocks.at(-1) ?? "";
      if (countWords(lastBlock) > 12) {
        sceneErrors.push("scene 12 last block must stay iconic and short");
      }
    }
  }
  if (sceneErrors.length) {
    throw new Error(sceneErrors.join("; "));
  }
}

function validateStoryCounts(
  story: StoryOutputV3Core,
  params: { totalSpreads: number; physicalPages: number; climaxSpreadsCount: number }
) {
  const errors: string[] = [];
  if (story.book.total_spreads !== params.totalSpreads) {
    errors.push(`book.total_spreads must be ${params.totalSpreads}`);
  }
  if (story.book.physical_pages !== params.physicalPages) {
    errors.push(`book.physical_pages must be ${params.physicalPages}`);
  }
  if (story.scenes.length !== params.totalSpreads) {
    errors.push(`scenes length must be ${params.totalSpreads}`);
  }
  if (story.scene_summaries.length !== params.totalSpreads) {
    errors.push(`scene_summaries length must be ${params.totalSpreads}`);
  }
  if (story.climax_spreads.length !== params.climaxSpreadsCount) {
    errors.push(`climax_spreads length must be ${params.climaxSpreadsCount}`);
  }
  if (errors.length) {
    throw new Error(errors.join("; "));
  }
}

function normalizeV3Story(
  story: StoryOutputV3Core,
  params: { totalSpreads: number; physicalPages: number; climaxSpreadsCount: number }
): StoryOutput {
  const floored = compactV3StoryForStorage(applyV3QualityFloor(story));
  if (Array.isArray(floored.image_directives)) {
    const validation = validateImageDirectives(floored.image_directives);
    if (!validation.ok) {
      throw new Error(validation.errors.join("; "));
    }
  }
  validateStoryCounts(floored, params);
  validateBlocks(floored);
  return withCompatMirrorsV3(floored);
}

function isV3StoryCandidate(value: unknown): boolean {
  return !!value && typeof value === "object" && (value as any).type === "STORY_JSON_V3";
}

export function createStoryOutputSchema(params: {
  totalSpreads?: number;
  physicalPages?: number;
  climaxSpreadsCount?: number;
}) {
  const totalSpreads = Math.max(1, Math.trunc(params.totalSpreads ?? 12));
  const physicalPages = Math.max(1, Math.trunc(params.physicalPages ?? 24));
  const climaxSpreadsCount = Math.max(1, Math.trunc(params.climaxSpreadsCount ?? 2));
  return z.any().transform((value, ctx) => {
    try {
      if (isV3StoryCandidate(value)) {
        return normalizeV3Story(storyOutputV3Schema.parse(stripCompatMirrorsFromV3Candidate(value)), {
          totalSpreads,
          physicalPages,
          climaxSpreadsCount
        });
      }
      return normalizeV3Story(adaptLegacyStoryToV3(legacyStorySchema.parse(value)), {
        totalSpreads,
        physicalPages,
        climaxSpreadsCount
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        for (const issue of error.issues) {
          ctx.addIssue(issue);
        }
      } else {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: String((error as Error)?.message ?? "Invalid story output")
        });
      }
      return z.NEVER;
    }
  });
}

export {
  beatTag,
  legacyStorySchema,
  pageSchema,
  pageSummarySchema,
  storyOutputV3Schema
};
