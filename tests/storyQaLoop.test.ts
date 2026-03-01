import { describe, expect, it } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import type { GenerationInputV1 } from "../src/domain/generation/generationInput.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";
import { enforceStoryEngineV2, countWords } from "../src/domain/generation/storyEngineV2.js";
import { isBlockingQaIssue, runNarrativeQaLoop } from "../src/domain/story/qa/loop.js";
import { ageProfile } from "../src/domain/story/ageProfile.js";
import { generateCentralSymbol } from "../src/domain/story/centralSymbol.js";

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

function seedStory(): StoryOutput {
  const pages = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text: `Page ${idx + 1} starts with a short scene where the hero walks and observes.`,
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

function buildValidStoryForAge(age: number): { input: GenerationInputV1; story: StoryOutput } {
  const input = inputForAge(age);
  const story = enforceStoryEngineV2(seedStory(), input);
  return { input, story };
}

describe("narrative QA loop", () => {
  it("treats literary heuristics as non-blocking while keeping hard safety blockers", () => {
    expect(isBlockingQaIssue({ code: "UNIVERSE_COHESION_WEAK" as const })).toBe(false);
    expect(isBlockingQaIssue({ code: "ENDING_SUBTLE_OPENING_MISSING" as const })).toBe(false);
    expect(isBlockingQaIssue({ code: "ARCHETYPE_BEHAVIOR_GENERIC" as const })).toBe(false);
    expect(isBlockingQaIssue({ code: "WORD_UNDER_MIN" as const })).toBe(true);
    expect(isBlockingQaIssue({ code: "META_TEXT_LEAK" as const })).toBe(true);
  });

  it("is bounded (max one refine and one polish)", async () => {
    const { input, story } = buildValidStoryForAge(9);
    const injected: StoryOutput = {
      ...story,
      pages: story.pages.map((page) =>
        page.page === 12 || page.page === 24
          ? { ...page, text: `${page.text} Everything will be fine.` }
          : page
      )
    };
    const result = await runNarrativeQaLoop({
      story: injected,
      generationInput: input,
      mode: "sim"
    });
    expect(result.metrics.auditCalls).toBe(1);
    expect(result.metrics.refineCalls).toBeLessThanOrEqual(1);
    expect(result.metrics.polishCalls).toBeLessThanOrEqual(1);
  });

  it("preserves 24 pages and page numbering", async () => {
    const { input, story } = buildValidStoryForAge(9);
    const injected: StoryOutput = {
      ...story,
      pages: story.pages.map((page) =>
        page.page === 13 ? { ...page, text: "Everything will be fine." } : page
      )
    };
    const result = await runNarrativeQaLoop({
      story: injected,
      generationInput: input,
      mode: "sim"
    });
    expect(result.story.pages).toHaveLength(24);
    expect(result.story.pages.map((page) => page.page)).toEqual(
      Array.from({ length: 24 }, (_, idx) => idx + 1)
    );
  });

  it("rewrites only targeted pages when issues are localized", async () => {
    const { input, story } = buildValidStoryForAge(9);
    const injected: StoryOutput = {
      ...story,
      pages: story.pages.map((page) =>
        page.page === 12 || page.page === 13
          ? { ...page, text: `${page.text} Everything will be fine.` }
          : page
      )
    };

    const result = await runNarrativeQaLoop({
      story: injected,
      generationInput: input,
      mode: "sim"
    });

    const changedPages = result.story.pages
      .filter((page, idx) => page.text !== injected.pages[idx].text)
      .map((page) => page.page);
    expect(changedPages.every((page) => page === 12 || page === 13)).toBe(true);
  });

  it("keeps refined pages within age word bounds", async () => {
    const { input, story } = buildValidStoryForAge(9);
    const injected: StoryOutput = {
      ...story,
      pages: story.pages.map((page) =>
        page.page === 12 ? { ...page, text: "Too short." } : page
      )
    };
    const result = await runNarrativeQaLoop({
      story: injected,
      generationInput: input,
      mode: "sim"
    });
    const profile = ageProfile(9);
    const words = countWords(result.story.pages[11].text);
    expect(words).toBeGreaterThanOrEqual(profile.minWordsPerSpread);
    expect(words).toBeLessThanOrEqual(profile.maxWordsPerSpread);
  });

  it("reduces banned reassurance phrasing and restores symbol thread", async () => {
    const { input, story } = buildValidStoryForAge(9);
    const symbol = generateCentralSymbol({
      universeId: input.narrative.universeCategory,
      challengeId: input.fear.toSolve,
      passions: [input.passions.p1, input.passions.p2],
      age: input.child.age,
      locale: input.languages.primary
    });
    const symbolLower = symbol.symbolName.toLowerCase();
    const injected: StoryOutput = {
      ...story,
      pages: story.pages.map((page) => {
        let text = page.text;
        if (page.page === 12) {
          text = `${text} Everything will be fine.`;
        }
        if (page.page <= 4 || page.page === 12 || page.page === 19 || page.page === 24) {
          text = text.replace(new RegExp(symbolLower, "gi"), "token");
        }
        return { ...page, text };
      })
    };
    const result = await runNarrativeQaLoop({
      story: injected,
      generationInput: input,
      mode: "sim"
    });
    const fullText = result.story.pages.map((page) => page.text).join(" ").toLowerCase();
    expect(fullText).not.toContain("everything will be fine");
    const occurrences = result.story.pages.filter((page) =>
      page.text.toLowerCase().includes(symbolLower)
    ).length;
    expect(occurrences).toBeGreaterThanOrEqual(3);
    expect(
      result.story.pages
        .filter((page) => page.page <= 4)
        .some((page) => page.text.toLowerCase().includes(symbolLower))
    ).toBe(true);
  });

  it("fixes anchor italic violations with one targeted refine", async () => {
    const { input, story } = buildValidStoryForAge(9);
    const injected: StoryOutput = {
      ...story,
      pages: story.pages.map((page) => {
        if (page.page === 15) {
          return {
            ...page,
            text: `${page.text} Dans son imagination, *je vais tout reparer maintenant pour toi*`
          };
        }
        if (page.page === 19) {
          return { ...page, text: page.text.replace(/\*([^*\n]+)\*/g, "$1") };
        }
        return page;
      })
    };
    const result = await runNarrativeQaLoop({
      story: injected,
      generationInput: input,
      mode: "sim"
    });

    expect(result.metrics.refineCalls).toBeLessThanOrEqual(1);
    expect(result.metrics.polishCalls).toBeLessThanOrEqual(1);
    const changedPages = result.story.pages
      .filter((page, idx) => page.text !== injected.pages[idx].text)
      .map((page) => page.page);
    expect(changedPages).toContain(15);
  });
});
