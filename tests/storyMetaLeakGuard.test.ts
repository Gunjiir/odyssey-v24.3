import { describe, expect, it } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import type { GenerationInputV1 } from "../src/domain/generation/generationInput.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";
import { enforceStoryEngineV2 } from "../src/domain/generation/storyEngineV2.js";
import { sanitizeNarrativeText } from "../src/domain/story/sanitize/sanitizePageText.js";
import { validateStory } from "../src/domain/story/qa/validators.js";

function inputForFrench(): GenerationInputV1 {
  return {
    ...sampleGenerationInput,
    languages: { primary: "fr", secondary: null },
    book: { ...sampleGenerationInput.book, totalPages: 24, climaxPagesCount: 2 },
    story: { ...sampleGenerationInput.story, totalPages: 24 }
  };
}

function seedStory(): StoryOutput {
  const pages = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text: `Page ${idx + 1} avance avec une action concrete du heros.`,
    secondary_echo: null,
    beat_tag: "explore" as const
  }));
  const summaries = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    beat_tag: "explore" as const,
    short_summary: `Resume ${idx + 1}`,
    must_include: ["HERO"] as const
  }));
  return {
    type: "STORY_JSON",
    title: "Story",
    age_mode: "ACTION",
    universe_category: "FOREST",
    narrative_archetype: "tiny_explorer",
    hero: {
      name: "Lina",
      age: 8,
      gender: "F",
      avatar_description: "hero",
      aura_color: "blue",
      magic_symbol: "spiral_star"
    },
    book: {
      total_pages: 24,
      climax_pages_count: 2,
      pegi_level: 3
    },
    pages,
    climax_pages: [21, 22],
    final_badge: "brave_heart",
    closing_mantra: "closing",
    page_summaries: summaries,
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    }
  };
}

describe("story meta leakage guard", () => {
  it("sanitizer removes meta-template leakage lines", () => {
    const input =
      "ORDINARY_WORLD: intro.\nThe rhythm softens and uncertainty remains.\nIl avance, un pas suffit.";
    const result = sanitizeNarrativeText(input, "fr");
    expect(result.text).toContain("Il avance, un pas suffit.");
    expect(result.text).not.toContain("ORDINARY_WORLD");
    expect(result.text).not.toContain("The rhythm");
  });

  it("validator fails on meta and english leakage in FR pages", () => {
    const generationInput = inputForFrench();
    const valid = enforceStoryEngineV2(seedStory(), generationInput);
    const polluted: StoryOutput = {
      ...valid,
      pages: valid.pages.map((page) =>
        page.page === 12
          ? {
              ...page,
              text: "ORDINARY_WORLD: The rhythm softens. Nearby, la scene avance sans contenu."
            }
          : page
      )
    };
    const report = validateStory(polluted, {
      age: generationInput.child.age,
      locale: "fr",
      symbolName: generationInput.symbolism.magicSymbol
    });
    const codes = report.issues.map((issue) => issue.code);
    expect(codes).toContain("META_TEXT_LEAK");
    expect(codes).toContain("LANGUAGE_LEAK_FR");
  });
});
