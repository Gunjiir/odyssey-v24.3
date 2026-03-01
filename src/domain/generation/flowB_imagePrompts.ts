import { env } from "../../infra/env.js";
import { createLLMProvider, LLMProvider } from "../../providers/llm/factory.js";
import { GenerationInputV1 } from "./generationInput.js";
import { buildImagePromptLockedV1 } from "./imagePromptBuilder.js";
import {
  createImagePromptsOutputSchema,
  ImagePromptsOutput
} from "./imagePromptsOutput.schema.js";
import { StoryOutput } from "./storyOutput.schema.js";
import { IdentityContext } from "../../imageIdentity/identityStrategy.js";
import { defaultIdentityStrategy } from "../../imageIdentity/defaultStrategy.js";
import { assertNoForbiddenTerms } from "../safety/promptSanitizer.js";
import { STORY_IMAGE_PAGES_TOTAL } from "../../config/imagePlan.js";

function alignImagePromptsToInput(
  parsed: unknown,
  params: { totalPages: number; climaxPagesCount: number }
): unknown {
  if (!parsed || typeof parsed !== "object") return parsed;
  const expectedClimaxStart = Math.max(1, params.totalPages - params.climaxPagesCount + 1);
  const expectedClimaxPages = Array.from(
    { length: params.climaxPagesCount },
    (_, i) => expectedClimaxStart + i
  );
  const source = parsed as Record<string, unknown>;
  const rawClimax = source.climax_pages;
  const climaxPages =
    Array.isArray(rawClimax) && rawClimax.length === params.climaxPagesCount
      ? rawClimax
      : expectedClimaxPages;
  return {
    ...source,
    climax_pages: climaxPages
  };
}

export async function generateImagePrompts(params: {
  generationInput: GenerationInputV1;
  storyJson: StoryOutput;
  llm?: LLMProvider;
  identityContext?: IdentityContext | null;
}): Promise<ImagePromptsOutput> {
  const llm =
    params.llm ??
    createLLMProvider({
      provider: env.LLM_PROVIDER,
      apiKey: env.OPENAI_API_KEY,
      baseUrl: env.OPENAI_BASE_URL,
      model: env.OPENAI_MODEL,
      timeoutMs: env.LLM_TIMEOUT_MS
    });

  const identityHints = params.identityContext
    ? defaultIdentityStrategy.buildHints(params.identityContext)
    : null;

  const totalPages = STORY_IMAGE_PAGES_TOTAL;
  const climaxPagesCount = Array.isArray((params.storyJson as any).climax_spreads)
    ? Math.max(1, (params.storyJson as any).climax_spreads.length)
    : Math.max(1, Math.min(2, Math.round(params.generationInput.book.climaxPagesCount / 2)));
  const pageSummaries = Array.isArray((params.storyJson as any).scene_summaries)
    ? (params.storyJson as any).scene_summaries.slice(0, totalPages).map((summary: any) => ({
        page: Number(summary.spread ?? summary.page ?? 0),
        beat_tag: summary.beat_tag,
        short_summary: summary.short_summary,
        must_include: Array.isArray(summary.must_include) ? summary.must_include : ["HERO"]
      }))
    : params.storyJson.page_summaries.slice(0, totalPages);
  const prompt = buildImagePromptLockedV1({
    input: params.generationInput,
    pageSummaries,
    totalPagesOverride: totalPages,
    identityHint:
      params.identityContext?.likenessTarget === "high" && identityHints
        ? { promptHint: identityHints.promptHint }
        : null
  });
  assertNoForbiddenTerms("image_prompts.system", prompt.system);
  assertNoForbiddenTerms("image_prompts.user", prompt.user);
  const raw = await llm.generate({ system: prompt.system, user: prompt.user });

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    throw new Error("Image prompt output is not valid JSON");
  }

  const schema = createImagePromptsOutputSchema({
    totalPages,
    climaxPagesCount
  });
  const validated = schema.parse(
    alignImagePromptsToInput(parsed, {
      totalPages,
      climaxPagesCount
    })
  );
  if (params.identityContext && identityHints) {
    return {
      ...validated,
      identity: {
        likeness_target: params.identityContext.likenessTarget,
        reference_assets: identityHints.referenceAssets
      },
      qa_hints:
        params.identityContext.likenessTarget === "high"
          ? ["likeness_target=high", "use_reference_assets"]
          : ["likeness_target=standard"]
    };
  }
  return validated;
}
