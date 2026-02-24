import { describe, expect, it } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import {
  buildFallbackStoryTitle,
  resolveStoryTitle,
  sanitizeStoryTitle,
  validateStoryTitle
} from "../src/domain/story/title.js";
import { localValidateStory } from "../src/domain/story/qa/localValidate.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";

function buildStoryWithTitle(title: string): StoryOutput {
  const pages = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text: "Le heros avance lentement, respire, puis choisit un geste concret pour continuer le chemin.",
    secondary_echo: null,
    beat_tag: "explore" as const
  }));
  const summaries = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    beat_tag: "explore" as const,
    short_summary: "Progression.",
    must_include: ["HERO"] as const
  }));
  return {
    type: "STORY_JSON",
    title,
    age_mode: "ACTION",
    universe_category: "FOREST",
    narrative_archetype: "tiny_explorer",
    hero: {
      name: "Lina",
      age: 7,
      gender: "F",
      avatar_description: "hero",
      aura_color: "blue",
      magic_symbol: "spiral_star"
    },
    book: { total_pages: 24, climax_pages_count: 2, pegi_level: 3 },
    pages,
    climax_pages: [21, 22],
    final_badge: "brave_heart",
    closing_mantra: "Un pas encore.",
    page_summaries: summaries,
    safety: { content_filter_strict: true, hallucination_guard: true, notes: "ok" }
  };
}

describe("story title rules", () => {
  it("validates french title constraints", () => {
    const valid = validateStoryTitle("Cap vers la lisiere", "fr");
    expect(valid.ok).toBe(true);

    const invalid = validateStoryTitle("L'aventure de Lina", "fr");
    expect(invalid.ok).toBe(false);
    expect(invalid.reasons).toContain("TITLE_BANNED_PATTERN");
  });

  it("builds deterministic fallback title within constraints", () => {
    const titleA = buildFallbackStoryTitle(sampleGenerationInput);
    const titleB = buildFallbackStoryTitle(sampleGenerationInput);
    expect(titleA).toBe(titleB);

    const verdict = validateStoryTitle(titleA, "fr");
    expect(verdict.ok).toBe(true);
    expect(titleA.length).toBeLessThanOrEqual(60);
  });

  it("resolves invalid title candidates to safe fallback", () => {
    const resolved = resolveStoryTitle({
      candidate: "Livre magique",
      input: sampleGenerationInput,
      locale: "fr"
    });
    expect(validateStoryTitle(resolved, "fr").ok).toBe(true);
    expect(resolved).not.toBe(sanitizeStoryTitle("Livre magique"));
  });

  it("exposes validator issue when title does not meet french caps", () => {
    const report = localValidateStory({
      story: buildStoryWithTitle("L'aventure de Lina"),
      generationInput: sampleGenerationInput
    });
    expect(report.issues.some((issue) => issue.code === "TITLE_INVALID")).toBe(true);
  });
});
