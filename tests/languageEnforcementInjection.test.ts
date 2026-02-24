import { describe, expect, it } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.ODYSSEY_SIM_MODE = "true";
process.env.LLM_PROVIDER = "mock";
process.env.LLM_USE_STRUCTURED_OUTPUTS = "false";

const { generateStory } = await import("../src/domain/generation/flowA_story.js");
const { buildStoryPrompt } = await import("../src/domain/generation/promptBuilder.js");
const { outputLanguageBlock } = await import("../src/domain/prompts/blocks/outputLanguageBlock.js");

function buildStory(textValue: string) {
  const total = sampleGenerationInput.book.totalPages;
  const climaxCount = sampleGenerationInput.book.climaxPagesCount;
  const pages = Array.from({ length: total }, (_, idx) => ({
    page: idx + 1,
    text: textValue,
    secondary_echo: null,
    beat_tag: "intro",
    sceneIntent: "curiosite",
    externalChallenge: textValue,
    internalChallenge: textValue,
    secondaryCharacters: []
  }));
  const pageSummaries = Array.from({ length: total }, (_, idx) => ({
    page: idx + 1,
    beat_tag: "intro",
    short_summary: textValue,
    must_include: ["HERO"]
  }));
  return {
    type: "STORY_JSON",
    title: textValue,
    age_mode: sampleGenerationInput.aging.mode,
    universe_category: sampleGenerationInput.narrative.universeCategory,
    narrative_archetype: sampleGenerationInput.narrative.archetype,
    hero: {
      name: sampleGenerationInput.child.name,
      age: sampleGenerationInput.child.age,
      gender: "Neutre",
      avatar_description: sampleGenerationInput.child.avatarDescription ?? "",
      aura_color: sampleGenerationInput.symbolism.auraColor ?? "blue",
      magic_symbol: sampleGenerationInput.symbolism.magicSymbol ?? "spiral_star"
    },
    book: {
      total_pages: total,
      climax_pages_count: climaxCount,
      pegi_level: sampleGenerationInput.safety.pegiLevel
    },
    pages,
    climax_pages: Array.from({ length: climaxCount }, (_, i) => i + 1),
    final_badge: sampleGenerationInput.symbolism.finalBadge ?? "brave_heart",
    closing_mantra: textValue,
    page_summaries: pageSummaries,
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    }
  };
}

const frenchText = "le heros et la foret et la nuit dans la maison du village";
const englishText = "The hero walks in the forest with calm courage.";

describe("language enforcement injection", () => {
  it("appends output language block to prompt", () => {
    const input = {
      ...sampleGenerationInput,
      languages: { primary: "en", secondary: null }
    };
    const prompt = buildStoryPrompt(input as any);
    expect(prompt.user).toContain(outputLanguageBlock("en"));
  });

  it("retries once when drift detected", async () => {
    let calls = 0;
    const llm = {
      generate: async () => {
        calls += 1;
        const story = calls === 1 ? buildStory(frenchText) : buildStory(englishText);
        return JSON.stringify(story);
      }
    };
    const input = {
      ...sampleGenerationInput,
      languages: { primary: "en", secondary: null }
    };
    const story = await generateStory({ generationInput: input as any, llm });
    expect(story.type).toBe("STORY_JSON");
    expect(calls).toBe(2);
  });
});
