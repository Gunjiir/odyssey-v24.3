import { describe, expect, it } from "vitest";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";
import {
  buildStoryEngineV2PromptDirectives,
  enforceStoryEngineV2
} from "../src/domain/generation/storyEngineV2.js";
import { localValidateStory } from "../src/domain/story/qa/localValidate.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

function seedStory(): StoryOutput {
  const pages = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text: `Page ${idx + 1} opens with a brief scene where the hero observes and moves.`,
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

describe("Universe + archetype structural binding", () => {
  it("injects universe and archetype binding sections into Story Engine V2 directives", () => {
    const directives = buildStoryEngineV2PromptDirectives(sampleGenerationInput);
    expect(directives).toContain("UNIVERSE STRUCTURAL RULES (MANDATORY):");
    expect(directives).toContain("ARCHETYPE BEHAVIORAL RULES (MANDATORY):");
    expect(directives).toContain("CONTRAST ENFORCEMENT (INTERNAL CHECK, DO NOT OUTPUT):");
  });

  it("flags weak universe cues and generic archetype behavior", () => {
    const story = enforceStoryEngineV2(seedStory(), sampleGenerationInput);
    const broken = {
      ...story,
      pages: story.pages.map((page) => ({
        ...page,
        text:
          "Le heros marche dans un lieu neutre. Le decor reste vague. Il pense puis attend encore."
      }))
    };
    const report = localValidateStory({ story: broken, generationInput: sampleGenerationInput });
    const codes = report.issues.map((issue) => issue.code);
    expect(codes).toContain("UNIVERSE_COHESION_WEAK");
    expect(codes).toContain("ARCHETYPE_BEHAVIOR_GENERIC");
  });
});
