import { describe, expect, it } from "vitest";
import type { GenerationInputV1 } from "../src/domain/generation/generationInput.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";
import { enforceStoryEngineV2 } from "../src/domain/generation/storyEngineV2.js";
import { normalizeFear, normalizePassions } from "../src/domain/story/motifs/normalize.js";
import { planMotifs } from "../src/domain/story/motifs/plan.js";
import { countLiteralOccurrences } from "../src/domain/story/refuge.js";
import { validateStory } from "../src/domain/story/qa/validators.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

function inputWithMotifs(): GenerationInputV1 {
  return {
    ...sampleGenerationInput,
    child: { ...sampleGenerationInput.child, age: 9 },
    anchors: { ...sampleGenerationInput.anchors, parent: { ...sampleGenerationInput.anchors.parent, phraseRefuge: null } },
    passions: { p1: "space", p2: "music" },
    fear: { toSolve: "darkness" },
    book: { ...sampleGenerationInput.book, totalPages: 24, climaxPagesCount: 2 },
    story: { ...sampleGenerationInput.story, totalPages: 24 }
  };
}

function baseStory(): StoryOutput {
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
      age: 9,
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

describe("fear/passions motif integration", () => {
  it("integrates fear trigger and passion cues for fear=darkness + passion=space", () => {
    const input = inputWithMotifs();
    const enforced = enforceStoryEngineV2(baseStory(), input);
    const fear = normalizeFear(input.fear.toSolve, input.languages.primary);
    const passions = normalizePassions([input.passions.p1, input.passions.p2], input.languages.primary);

    const failureText = enforced.pages
      .filter((page) => page.page >= 13 && page.page <= 16)
      .map((page) => page.text.toLowerCase())
      .join(" ");
    expect(
      fear.triggers.some((trigger) => failureText.includes(trigger.toLowerCase())) ||
        fear.microActions.some((action) => failureText.includes(action.toLowerCase()))
    ).toBe(true);

    const fullText = enforced.pages.map((page) => page.text.toLowerCase()).join(" ");
    const spacePassion = passions.find((motif) => motif.id === "space");
    expect(spacePassion).toBeTruthy();
    expect(
      (spacePassion!.objects.some((obj) => fullText.includes(obj.toLowerCase())) ||
        spacePassion!.metaphors.some((meta) => fullText.includes(meta.toLowerCase()))) &&
        countLiteralOccurrences(fullText, spacePassion!.label) <= 2
    ).toBe(true);
  });

  it("flags reassurance loops for fear integration", () => {
    const input = inputWithMotifs();
    const fear = normalizeFear(input.fear.toSolve, input.languages.primary);
    const passions = normalizePassions([input.passions.p1, input.passions.p2], input.languages.primary);
    const motifPlan = planMotifs(null, fear, passions);
    const story = enforceStoryEngineV2(baseStory(), input);
    story.pages[13].text = `${story.pages[13].text} tout ira bien.`;

    const result = validateStory(story, {
      age: input.child.age,
      locale: input.languages.primary,
      fearMotif: fear,
      passionMotifs: passions,
      motifPlan
    });
    expect(result.issues.some((issue) => issue.code === "BANNED_REASSURANCE")).toBe(true);
  });

  it("caps fear and passion label repetition to <=2", () => {
    const input = inputWithMotifs();
    const fear = normalizeFear(input.fear.toSolve, input.languages.primary);
    const passions = normalizePassions([input.passions.p1, input.passions.p2], input.languages.primary);
    const noisy = baseStory();
    noisy.pages = noisy.pages.map((page) => ({
      ...page,
      text: `${page.text} ${fear.label} ${fear.label} ${passions[0].label} ${passions[0].label}`
    }));

    const enforced = enforceStoryEngineV2(noisy, input);
    const fullText = enforced.pages.map((page) => page.text).join(" ");
    expect(countLiteralOccurrences(fullText, fear.label)).toBeLessThanOrEqual(2);
    expect(countLiteralOccurrences(fullText, passions[0].label)).toBeLessThanOrEqual(2);
  });
});
