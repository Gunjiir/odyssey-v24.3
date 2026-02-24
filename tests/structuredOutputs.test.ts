import { describe, expect, it, vi, beforeEach } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.LLM_PROVIDER = "openai";
process.env.LLM_USE_STRUCTURED_OUTPUTS = "true";
process.env.ODYSSEY_SIM_MODE = "true";
process.env.OPENAI_API_KEY = "test-key";

const mockGenerate = vi.fn();

const totalPages = sampleGenerationInput.book.totalPages;
const climaxPagesCount = sampleGenerationInput.book.climaxPagesCount;

const validStory = {
  type: "STORY_JSON",
  title: "Title",
  age_mode: "ACTION",
  universe_category: "FOREST",
  narrative_archetype: "QUEST",
  hero: {
    name: "A",
    age: 7,
    gender: "Unknown",
    avatar_description: "hero",
    aura_color: "blue",
    magic_symbol: "star"
  },
  book: { total_pages: totalPages, climax_pages_count: climaxPagesCount, pegi_level: 7 },
  pages: Array.from({ length: totalPages }, (_, i) => ({
    page: i + 1,
    text: `p${i + 1}`,
    secondary_echo: null,
    beat_tag: i < totalPages - climaxPagesCount ? "explore" : "climax"
  })),
  climax_pages: Array.from({ length: climaxPagesCount }, (_, i) => totalPages - climaxPagesCount + i + 1),
  final_badge: "badge",
  closing_mantra: "mantra",
  page_summaries: Array.from({ length: totalPages }, (_, i) => ({
    page: i + 1,
    beat_tag: i < totalPages - climaxPagesCount ? "explore" : "climax",
    short_summary: `s${i + 1}`,
    must_include: ["HERO"]
  })),
  safety: { content_filter_strict: true, hallucination_guard: true, notes: "ok" }
};

vi.mock("../src/providers/openaiResponses.js", () => ({
  generateJsonWithSchema: (...args: any[]) => mockGenerate(...args)
}));

describe("structured outputs story", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockGenerate.mockResolvedValue(validStory);
    const { env } = await import("../src/infra/env.js");
    (env as any).LLM_PROVIDER = "openai";
    (env as any).LLM_USE_STRUCTURED_OUTPUTS = true;
    (env as any).OPENAI_API_KEY = "test-key";
  });

  it("uses structured output and validates", async () => {
    const { generateStory } = await import("../src/domain/generation/flowA_story.js");
    const out = await generateStory({ generationInput: sampleGenerationInput as any });
    expect(out.type).toBe("STORY_JSON");
    expect(out.pages).toHaveLength(sampleGenerationInput.book.totalPages);
  });

  it("does not log story text on failure", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mockGenerate.mockRejectedValue(new Error("Structured output missing JSON"));
    const { generateStory } = await import("../src/domain/generation/flowA_story.js");
    await expect(generateStory({ generationInput: sampleGenerationInput as any })).rejects.toThrow();
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain("p1");
    expect(JSON.stringify(errSpy.mock.calls)).not.toContain("p1");
    logSpy.mockRestore();
    errSpy.mockRestore();
  });
});
