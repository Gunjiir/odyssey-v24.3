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
  enforceStoryEngineV2,
  validateStoryEngineV2
} from "./storyEngineV2.js";

function normalizeSeedSource(value: string | null | undefined): string {
  const trimmed = (value ?? "").trim();
  return trimmed.length ? trimmed : "seed";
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
  const climaxPages =
    Array.isArray(rawClimax) && rawClimax.length === expectedClimaxCount
      ? rawClimax
      : expectedClimaxPages;
  const rawBook = source.book;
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
    climax_pages: climaxPages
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
  const patterns = [/\bLe heros\b/i, /\bpremiere tentative echoue\b/i, /\bThe rhythm\b/i, /{{.*}}/];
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

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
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
      if (env.LLM_PROVIDER === "openai" && env.LLM_USE_STRUCTURED_OUTPUTS) {
        if (!env.OPENAI_API_KEY) {
          throw new Error("OPENAI_API_KEY is required for structured outputs");
        }
        const requireChallenges = env.STORY_PROMPT_VERSION === "v2";
        const jsonSchema = getStoryJsonSchema({ requireChallenges }) as unknown as Record<string, unknown>;
        parsed = await generateJsonWithSchema({
          apiKey: env.OPENAI_API_KEY,
          baseUrl: env.OPENAI_BASE_URL,
          model: env.OPENAI_RESPONSES_MODEL ?? env.OPENAI_MODEL ?? "gpt-4o-mini",
          temperature: env.OPENAI_RESPONSES_TEMPERATURE,
          timeoutMs: env.LLM_TIMEOUT_MS,
          system: prompt.system,
          user: userPrompt,
          schemaName: STORY_JSON_SCHEMA_NAME,
          jsonSchema
        });
      } else {
        const raw = await llm.generate({ system: prompt.system, user: userPrompt });
        parsed = JSON.parse(raw.trim());
      }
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
      const validation = validateStoryEngineV2(postSanitizedStory, params.generationInput);
      if (!validation.ok) {
        const depthHint = validation.depthIssues.length
          ? ` Depth issues: ${validation.depthIssues.slice(0, 3).join(", ")}.`
          : "";
        storyEngineRetryNote =
          `STORY_ENGINE_V2_RETRY: Fix structural/depth/density errors: ` +
          `${validation.errors.slice(0, 6).join("; ")}.${depthHint}`;
        lastError = new Error(
          `STORY_ENGINE_V2_INVALID: ${validation.errors.slice(0, 8).join("; ")}`
        );
        if (attempt < maxRetries) {
          continue;
        }
        throw lastError;
      }
      if (env.NODE_ENV !== "test" && hasQualityFailureTemplateLeak(postSanitizedStory)) {
        const qualityErr = new Error("FAILED_QUALITY");
        (qualityErr as any).code = "FAILED_QUALITY";
        throw qualityErr;
      }

      return postSanitizedStory;
    } catch (err: any) {
      if (String(err?.message ?? "").includes("LLM_REFUSAL") || err?.code === "LLM_REFUSAL") {
        throw err;
      }
      lastError = err;
      if (attempt >= maxRetries) break;
    }
  }
  throw lastError ?? new Error("LLM output validation failed");
}
