import { describe, expect, it, vi, beforeEach } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.LLM_PROVIDER = "openai";
process.env.LLM_USE_STRUCTURED_OUTPUTS = "true";
process.env.OPENAI_API_KEY = "test-key";

vi.mock("../src/providers/openaiResponses.js", () => ({
  generateJsonWithSchema: vi.fn()
}));

const { generateJsonWithSchema } = await import("../src/providers/openaiResponses.js");
const { generateStory } = await import("../src/domain/generation/flowA_story.js");

beforeEach(() => {
  vi.clearAllMocks();
});

function buildValidStory() {
  const total = sampleGenerationInput.book.totalPages;
  const climaxCount = sampleGenerationInput.book.climaxPagesCount;
  const pages = Array.from({ length: total }, (_, idx) => ({
    page: idx + 1,
    text: `Page ${idx + 1} text`,
    secondary_echo: null,
    beat_tag: "intro"
  }));
  const pageSummaries = Array.from({ length: total }, (_, idx) => ({
    page: idx + 1,
    beat_tag: "intro",
    short_summary: `Summary ${idx + 1}`,
    must_include: ["HERO"]
  }));
  return {
    type: "STORY_JSON",
    title: "Test Story",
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
    closing_mantra: "Tout va bien.",
    page_summaries: pageSummaries,
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    }
  };
}

describe("structured story outputs", () => {
  it("retries on invalid schema and succeeds", async () => {
    (generateJsonWithSchema as any)
      .mockResolvedValueOnce({ foo: "bar" })
      .mockResolvedValueOnce(buildValidStory());

    const story = await generateStory({ generationInput: sampleGenerationInput });
    expect(story.type).toBe("STORY_JSON");
    expect(generateJsonWithSchema).toHaveBeenCalledTimes(2);
  });

  it("fails after retries when schema stays invalid", async () => {
    (generateJsonWithSchema as any).mockResolvedValue({ foo: "bar" });
    await expect(
      generateStory({ generationInput: sampleGenerationInput })
    ).rejects.toThrow();
    expect(generateJsonWithSchema).toHaveBeenCalledTimes(3);
  });
});
