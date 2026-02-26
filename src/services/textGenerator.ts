import type { GenerationInputV1 } from "../domain/generation/generationInput.js";
import {
  generateStory,
  getStoryGenerationDebug,
  type StoryGenerationDebugSnapshot
} from "../domain/generation/flowA_story.js";
import type { StoryOutput } from "../domain/generation/storyOutput.schema.js";
import { TEXT_MAX_RETRIES } from "../config/reliability.js";
import { env } from "../infra/env.js";
import { incCounter, observeTimer } from "../infra/observability.js";
import { getActiveStoryPromptVersion } from "../domain/generation/promptBuilder.js";
import { buildVariationPack, type VariationPack } from "../domain/variation/variationPack.js";
import { computeRepetitionScore } from "../domain/story/repetitionCheck.js";
import { enforceStoryEngineV2 } from "../domain/generation/storyEngineV2.js";
import { buildFallbackStoryTitle } from "../domain/story/title.js";

type TextGenResult = {
  story: StoryOutput;
  status: "TEXT_OK" | "TEXT_FALLBACK_USED" | "TEXT_FAILED_RECOVERED";
  variation: { seedUsed: string; bumpUsed: number; templateId: string };
  debug?: {
    llm?: StoryGenerationDebugSnapshot | null;
    fallbackTrigger?: { name?: string; code?: string; message: string } | null;
  };
};

function isTransientError(err: unknown) {
  const msg = String((err as any)?.message ?? "").toLowerCase();
  return (
    msg.includes("timeout") ||
    msg.includes("temporar") ||
    msg.includes("rate limit") ||
    msg.includes("overloaded") ||
    msg.includes("connect")
  );
}

function getModelName() {
  if (env.LLM_PROVIDER !== "openai") return env.LLM_PROVIDER;
  if (env.LLM_USE_STRUCTURED_OUTPUTS) {
    return env.OPENAI_RESPONSES_MODEL ?? env.OPENAI_MODEL ?? "openai";
  }
  return env.OPENAI_MODEL ?? "openai";
}

function extractStatus(err: any): string {
  const direct =
    typeof err?.status === "number"
      ? err.status
      : typeof err?.statusCode === "number"
      ? err.statusCode
      : typeof err?.response?.status === "number"
      ? err.response.status
      : null;
  if (direct) return String(direct);
  const msg = String(err?.message ?? "");
  const match = msg.match(/\b(429|4\d\d|5\d\d)\b/);
  if (match) return match[1];
  return "unknown";
}

function isInvalidJsonError(err: any): boolean {
  if (err?.name === "ZodError") return true;
  const msg = String(err?.message ?? "");
  return (
    msg.includes("Structured output missing JSON") ||
    msg.includes("Unexpected token") ||
    msg.includes("JSON")
  );
}

function buildFallbackStory(input: GenerationInputV1): StoryOutput {
  const total = input.book.totalPages;
  const climaxCount = input.book.climaxPagesCount;
  const climaxStart = Math.max(2, Math.min(15, total - climaxCount + 1));
  const climaxPages = Array.from({ length: climaxCount }, (_, i) =>
    Math.min(total, climaxStart + i)
  );
  const finalBadge = input.symbolism.finalBadge ?? "CALME";
  const locale = String(input.languages.primary ?? "fr").toLowerCase();
  const isFrench = locale.startsWith("fr");
  const closingLine = isFrench
    ? "La peur reste la, mais un pas suffit."
    : "Fear stays present, yet one step is enough.";
  const dedicationText = isFrench
    ? `Ce livre appartient a ${input.child.name}.`
    : `This book belongs to ${input.child.name}.`;

  function beatTagForPage(pageNumber: number) {
    if (pageNumber <= 4) return "intro";
    if (pageNumber <= 10) return "explore";
    if (pageNumber < climaxStart) return "challenge";
    if (climaxPages.includes(pageNumber)) return "climax";
    return "resolution";
  }

  const pages = Array.from({ length: total }, (_, idx) => {
    const pageNumber = idx + 1;
    let text = isFrench
      ? `${input.child.name} observe autour de lui, respire lentement, puis avance d'un pas choisi.`
      : `${input.child.name} watches carefully, breathes slowly, then takes one chosen step.`;
    if (pageNumber === 1) {
      text = dedicationText;
    } else if (pageNumber === total) {
      text = isFrench
        ? `Le parcours se termine dans le calme, sans effacer l'incertitude.\n${closingLine}`
        : `The journey settles into calm, without erasing uncertainty.\n${closingLine}`;
    }
    return {
      page: pageNumber,
      text,
      secondary_echo: null,
      beat_tag: beatTagForPage(pageNumber)
    };
  });
  const page_summaries = Array.from({ length: total }, (_, idx) => {
    const pageNumber = idx + 1;
    return {
      page: pageNumber,
      beat_tag: beatTagForPage(pageNumber),
      short_summary:
        pageNumber === 1
          ? isFrench
            ? "Dedicace."
            : "Dedication."
          : isFrench
          ? "Progression narrative."
          : "Narrative progression.",
      must_include: pageNumber === total ? ["FINAL_BADGE"] : ["HERO"]
    };
  });
  return {
    type: "STORY_JSON",
    title: buildFallbackStoryTitle(input),
    age_mode: input.aging.mode,
    universe_category: input.narrative.universeCategory ?? "FOREST",
    narrative_archetype: input.narrative.archetype ?? "HERO",
    hero: {
      name: input.child.name,
      age: input.child.age,
      gender: (input.child.gender as any) ?? "Unknown",
      avatar_description: input.child.avatarDescription ?? "",
      aura_color: input.symbolism.auraColor ?? "LUMIERE",
      magic_symbol: input.symbolism.magicSymbol ?? "ETOILE"
    },
    book: {
      total_pages: total,
      climax_pages_count: climaxCount,
      pegi_level: input.safety.pegiLevel
    },
    pages,
    climax_pages: climaxPages,
    final_badge: finalBadge,
    closing_mantra:
      input.anchors.parent.phraseRefuge ?? (isFrench ? "Un pas, puis un autre." : "One step, then another."),
    page_summaries,
    safety: {
      content_filter_strict: input.safety.contentFilterStrict,
      hallucination_guard: input.safety.hallucinationGuard,
      notes: "fallback"
    }
  } as StoryOutput;
}
export async function generateStoryWithFallback(
  input: GenerationInputV1,
  generator?: (input: GenerationInputV1) => Promise<StoryOutput>,
  continuityBlock?: string,
  seedSource?: string,
  options?: {
    variationSeed?: string;
    variationPack?: VariationPack;
    seasonId?: string | null;
  }
): Promise<TextGenResult> {
  const model = getModelName();
  const promptVersion = getActiveStoryPromptVersion();
  const maxTransientRetries = env.NODE_ENV === "test" ? TEXT_MAX_RETRIES : Math.min(TEXT_MAX_RETRIES, 1);
  let lastError: unknown = null;
  const seedBase = options?.variationSeed ?? seedSource ?? "seed";
  const basePack =
    options?.variationPack ??
    buildVariationPack({
      seed: seedBase,
      bump: 0,
      totalPages: input.book.totalPages,
      ageMode: input.aging.mode,
      universeId: input.narrative.universeCategory ?? "",
      seasonId: options?.seasonId ?? null
    });
  let lastLlmDebug: StoryGenerationDebugSnapshot | null = null;
  for (let attempt = 0; attempt <= maxTransientRetries; attempt += 1) {
    const startedAt = Date.now();
    try {
      let variationPack = basePack;
      let bumpUsed = variationPack.bump ?? 0;
      let story = generator
        ? await generator(input)
        : await generateStory({
            generationInput: input,
            continuityBlock,
            seedSource,
            variationSeed: seedBase,
            variationPack
          });
      if (!generator) {
        const repetitionScore = computeRepetitionScore(
          story.pages.map((page) => page.text ?? "")
        );
        if (repetitionScore > 0.2 && bumpUsed === 0) {
          bumpUsed = 1;
          variationPack = buildVariationPack({
            seed: variationPack.seedBase,
            bump: 1,
            totalPages: input.book.totalPages,
            ageMode: input.aging.mode,
            universeId: input.narrative.universeCategory ?? "",
            seasonId: options?.seasonId ?? null
          });
          story = await generateStory({
            generationInput: input,
            continuityBlock,
            seedSource,
            variationSeed: seedBase,
            variationPack
          });
        }
      }
      const durationMs = Date.now() - startedAt;
      observeTimer("llm_text_duration_ms", durationMs, { model, promptVersion });
      incCounter("llm_text_success_count", { model, promptVersion });
      lastLlmDebug = getStoryGenerationDebug(story);
      return {
        story,
        status: attempt === 0 ? "TEXT_OK" : "TEXT_FALLBACK_USED",
        variation: {
          seedUsed: variationPack.seedUsed,
          bumpUsed,
          templateId: variationPack.template.id
        },
        debug: {
          llm: lastLlmDebug
        }
      };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      if (
        String((err as any)?.message ?? "").includes("LLM_REFUSAL") ||
        (err as any)?.code === "LLM_REFUSAL"
      ) {
        observeTimer("llm_text_duration_ms", durationMs, { model, promptVersion });
        incCounter("llm_text_refusal_count", { model, promptVersion });
        throw err;
      }
      if (isInvalidJsonError(err)) {
        observeTimer("llm_text_duration_ms", durationMs, { model, promptVersion });
        incCounter("llm_text_invalid_json_count", { model, promptVersion });
      } else {
        const code = extractStatus(err);
        observeTimer("llm_text_duration_ms", durationMs, { model, promptVersion });
        incCounter("llm_text_fail_count", { model, promptVersion, code });
      }
      lastError = err;
      lastLlmDebug = getStoryGenerationDebug(err);
      if (!isTransientError(err) || attempt >= maxTransientRetries) break;
    }
  }
  const story = buildFallbackStory(input);
  const enforcedFallback = enforceStoryEngineV2(story, input);
  return {
    story: enforcedFallback,
    status: "TEXT_FAILED_RECOVERED",
    variation: {
      seedUsed: basePack.seedUsed,
      bumpUsed: 0,
      templateId: basePack.template.id
    },
    debug: {
      llm: lastLlmDebug,
      fallbackTrigger: lastError
        ? {
            name: typeof (lastError as any)?.name === "string" ? (lastError as any).name : undefined,
            code: typeof (lastError as any)?.code === "string" ? (lastError as any).code : undefined,
            message: String((lastError as any)?.message ?? "Unknown error")
          }
        : null
    }
  };
}
