import { describe, expect, it } from "vitest";
import type { GenerationInputV1 } from "../src/domain/generation/generationInput.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import { generateCentralSymbol } from "../src/domain/story/centralSymbol.js";
import { validateStoryDepth } from "../src/domain/story/storyDepthGuard.js";
import {
  ageProfile,
  countWords,
  enforceStoryEngineV2,
  getStrictOutline24,
  storyWordCount,
  validateOutline24,
  validateStoryEngineV2
} from "../src/domain/generation/storyEngineV2.js";

function inputForAge(age: number): GenerationInputV1 {
  const mode = age <= 5 ? "COCON" : age <= 9 ? "ACTION" : "HEROIQUE";
  return {
    ...sampleGenerationInput,
    child: {
      ...sampleGenerationInput.child,
      age
    },
    aging: { mode },
    book: {
      ...sampleGenerationInput.book,
      totalPages: 24,
      climaxPagesCount: 2
    },
    story: {
      ...sampleGenerationInput.story,
      totalPages: 24
    }
  };
}

function baseStory(): StoryOutput {
  const pages = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text:
      idx === 10
        ? "Everything will be fine."
        : `Page ${idx + 1} starts with a short scene where the hero walks and observes.`,
    secondary_echo: null,
    beat_tag: "explore" as const
  }));
  const summaries = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    beat_tag: "explore" as const,
    short_summary: `Summary ${idx + 1}`,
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

describe("Story Engine V2", () => {
  it("keeps a strict 24-page outline with required beats and alternating pace", () => {
    const symbol = generateCentralSymbol({
      universeId: "forest",
      challengeId: "darkness",
      age: 9,
      locale: "fr"
    });
    const outline = getStrictOutline24(2, symbol);
    expect(outline).toHaveLength(24);
    expect(validateOutline24(outline)).toEqual([]);
    expect(
      outline.some(
        (entry) =>
          entry.narrativeBeat === "FAILED_ATTEMPT" && entry.page >= 11 && entry.page <= 16
      )
    ).toBe(true);
    expect(
      outline.some(
        (entry) => entry.narrativeBeat === "DECISION" && entry.page >= 17 && entry.page <= 18
      )
    ).toBe(true);
    expect(
      outline.some((entry) => entry.narrativeBeat === "CLIMAX" && entry.page >= 21 && entry.page <= 22)
    ).toBe(true);
    expect(
      outline.some(
        (entry) => entry.narrativeBeat === "NUANCED_RESOLUTION" && entry.page >= 23 && entry.page <= 24
      )
    ).toBe(true);
    expect(outline.filter((entry) => entry.pace === "INTENSE").length).toBeGreaterThanOrEqual(6);
    expect(outline.some((entry) => entry.pace === "CALM")).toBe(true);
  });

  it("applies aging density so age 9 is denser than age 5 and both ranges are enforced", () => {
    const story = baseStory();
    const enforcedAge5 = enforceStoryEngineV2(story, inputForAge(5));
    const enforcedAge9 = enforceStoryEngineV2(story, inputForAge(9));
    const age5Profile = ageProfile(5);
    const age9Profile = ageProfile(9);

    const avgWordsAge5 =
      enforcedAge5.pages.reduce((acc, page) => acc + countWords(page.text ?? ""), 0) /
      enforcedAge5.pages.length;
    const avgWordsAge9 =
      enforcedAge9.pages.reduce((acc, page) => acc + countWords(page.text ?? ""), 0) /
      enforcedAge9.pages.length;

    for (const page of enforcedAge5.pages) {
      const words = countWords(page.text ?? "");
      expect(words).toBeGreaterThanOrEqual(age5Profile.minWordsPerSpread);
      expect(words).toBeLessThanOrEqual(age5Profile.maxWordsPerSpread);
    }
    for (const page of enforcedAge9.pages) {
      const words = countWords(page.text ?? "");
      expect(words).toBeGreaterThanOrEqual(age9Profile.minWordsPerSpread);
      expect(words).toBeLessThanOrEqual(age9Profile.maxWordsPerSpread);
    }

    expect(avgWordsAge9).toBeGreaterThan(avgWordsAge5);
    expect(storyWordCount(enforcedAge9)).toBeGreaterThan(storyWordCount(enforcedAge5));
  });

  it("removes reassurance loops and keeps anti-flatness constraints", () => {
    const enforced = enforceStoryEngineV2(baseStory(), inputForAge(9));
    const allText = enforced.pages.map((page) => page.text).join(" ").toLowerCase();
    expect(allText).not.toContain("everything will be fine");
    expect(allText).toMatch(/attempt|tentative/);
    expect(allText).toMatch(/i want to|je veux/);

    const depthIssues = validateStoryDepth(
      enforced.pages.map((page) => ({ page: page.page, text: page.text })),
      "fr"
    );
    expect(depthIssues).toEqual([]);

    const validation = validateStoryEngineV2(enforced, inputForAge(9));
    expect(validation.ok).toBe(true);
  });

  it("threads one central symbol across intro, doubt, shift/climax, and epilogue", () => {
    const input = inputForAge(9);
    const symbol = generateCentralSymbol({
      universeId: input.narrative.universeCategory,
      challengeId: input.fear.toSolve,
      passions: [input.passions.p1, input.passions.p2],
      age: input.child.age,
      locale: input.languages.primary
    });
    const enforced = enforceStoryEngineV2(baseStory(), input);
    const pagesWithSymbol = enforced.pages.filter((page) =>
      page.text.toLowerCase().includes(symbol.symbolName.toLowerCase())
    );
    expect(symbol.symbolName.split(" ").length).toBeGreaterThan(0);
    expect(pagesWithSymbol.length).toBeGreaterThanOrEqual(3);
    expect(pagesWithSymbol.some((page) => page.page <= 4)).toBe(true);
  });

  it("keeps a nuanced ending with subtle opening instead of fear erasure", () => {
    const enforced = enforceStoryEngineV2(baseStory(), inputForAge(9));
    const endingText = enforced.pages
      .filter((page) => page.page >= 23)
      .map((page) => page.text)
      .join(" ")
      .toLowerCase();

    expect(endingText).not.toContain("no longer afraid");
    expect(endingText).toMatch(/peur ne disparait pas|fear does not vanish/);
    expect(endingText).toMatch(/autre aube|another dawn|tomorrow|demain/);
  });
});
