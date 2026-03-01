import { describe, expect, it } from "vitest";
import { resolveCoverStoryMeta } from "../src/services/coverStoryMeta.js";
import { validateStoryTitle } from "../src/domain/story/title.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";

const sampleGenerationInput: any = {
  child: { name: "Lina" },
  aging: { mode: "ACTION" },
  narrative: {
    universeCategory: "FOREST",
    archetype: "tiny_explorer"
  },
  passions: {
    p1: "music",
    p2: "nature"
  },
  fear: {
    toSolve: "darkness"
  },
  languages: {
    primary: "fr"
  }
};

function buildStory(title: string): StoryOutput {
  const pages = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text: "La lumiere glisse sur les pierres, puis l'enfant choisit un pas de plus.",
    secondary_echo: null,
    beat_tag: "explore" as const
  }));
  const summaries = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    beat_tag: "explore" as const,
    short_summary: "Progression",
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

describe("cover story meta", () => {
  it("generates compliant story/workbook titles and bounded blurbs", () => {
    const story = buildStory("Cap vers la lisiere");
    const meta = resolveCoverStoryMeta({ input: sampleGenerationInput, story });

    expect(validateStoryTitle(meta.storyTitle, "fr").ok).toBe(true);
    expect(meta.storyTitle.length).toBeLessThanOrEqual(60);
    expect(meta.workbookTitle).toContain("Cahier d'activites");
    expect(meta.bookBackBlurb.split(/\n\s*\n/).filter(Boolean)).toHaveLength(3);
    expect(meta.bookBackBlurb).toContain("Lina");
    expect(meta.workbookBackBlurb.split(/\n/).filter(Boolean).length).toBeLessThanOrEqual(5);
  });
});
