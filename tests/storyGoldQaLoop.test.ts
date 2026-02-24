import { describe, expect, it } from "vitest";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";
import type { StoryQaIssue } from "../src/domain/story/qa/validators.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import { localValidateStory } from "../src/domain/story/qa/localValidate.js";
import { runLlmCritique } from "../src/domain/story/qa/llmCritique.js";
import { runRefinePages } from "../src/domain/story/qa/refinePages.js";
import { applyDeterministicFallbackPatches } from "../src/domain/story/qa/fallbackPatch.js";
import { enforceStoryEngineV2 } from "../src/domain/generation/storyEngineV2.js";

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

describe("gold QA loop modules", () => {
  it("localValidate catches refuge overuse, consecutive repeats, and long italic spans", () => {
    const input = { ...sampleGenerationInput };
    const story = enforceStoryEngineV2(seedStory(), input);
    const broken = {
      ...story,
      pages: story.pages.map((page) => {
        let text = page.text;
        if (page.page === 14 || page.page === 15 || page.page === 24) {
          text = `${text} Je suis la pour toi.`;
        }
        if (page.page === 15) {
          text = `${text} Dans son imagination, *je vais tout reparer maintenant pour toi sans effort*`;
        }
        return { ...page, text };
      })
    };

    const report = localValidateStory({ story: broken, generationInput: input });
    const codes = report.issues.map((issue) => issue.code);
    expect(codes).toContain("REFUGE_CONSECUTIVE");
    expect(codes).toContain("ANCHOR_ITALIC_TOO_LONG");
    expect(codes).toContain("REFUGE_PHRASE_COUNT_INVALID");
  });

  it("llmCritique handles invalid JSON safely with deterministic fallback", async () => {
    const input = { ...sampleGenerationInput };
    const story = enforceStoryEngineV2(seedStory(), input);
    const broken = {
      ...story,
      pages: story.pages.map((page) =>
        page.page === 12 ? { ...page, text: `${page.text} Everything will be fine.` } : page
      )
    };
    const report = localValidateStory({ story: broken, generationInput: input });
    const fakeLlm = {
      generate: async () => "not-json"
    };
    const critique = await runLlmCritique({
      story: broken,
      generationInput: input,
      report,
      mode: "live",
      llm: fakeLlm
    });
    expect(critique.mode).toBe("deterministic");
    expect(critique.refinePages.length).toBeGreaterThan(0);
  });

  it("refinePages replaces only selected pages and keeps 24 pages", async () => {
    const input = { ...sampleGenerationInput };
    const story = enforceStoryEngineV2(seedStory(), input);
    const injected = {
      ...story,
      pages: story.pages.map((page) =>
        page.page === 12 || page.page === 13
          ? { ...page, text: `${page.text} Everything will be fine.` }
          : page
      )
    };
    const localIssues: StoryQaIssue[] = [
      {
        page: 12,
        code: "BANNED_REASSURANCE",
        message: "flat phrase"
      },
      {
        page: 13,
        code: "BANNED_REASSURANCE",
        message: "flat phrase"
      }
    ];
    const critique = {
      ok: false,
      issues: [],
      refinePages: [12, 13],
      mode: "deterministic" as const,
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostEur: 0 }
    };
    const refined = await runRefinePages({
      story: injected,
      generationInput: input,
      symbolName: "spiral_star",
      pagesToRefine: [12, 13],
      localIssues,
      critique,
      mode: "sim"
    });
    expect(refined.story.pages).toHaveLength(24);
    const changed = refined.story.pages
      .filter((page, index) => page.text !== injected.pages[index].text)
      .map((page) => page.page);
    expect(changed.every((page) => page === 12 || page === 13)).toBe(true);
  });

  it("fallback patch inserts refuge phrase deterministically when missing", () => {
    const input = { ...sampleGenerationInput };
    const story = enforceStoryEngineV2(seedStory(), input);
    const stripped = {
      ...story,
      pages: story.pages.map((page) => ({
        ...page,
        text: page.text.replace(/Je suis la pour toi/gi, "")
      }))
    };
    const patched = applyDeterministicFallbackPatches({
      story: stripped,
      generationInput: input,
      issues: [
        {
          page: 18,
          code: "REFUGE_SEGMENT_MISSING",
          message: "missing refuge"
        }
      ]
    });
    expect(
      patched.story.pages
        .find((page) => page.page === 18)!
        .text.toLowerCase()
        .includes("je suis la pour toi")
    ).toBe(true);
  });
});
