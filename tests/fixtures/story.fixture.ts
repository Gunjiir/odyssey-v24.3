import type { StoryJson } from "../../src/domain/generation/storySchema.js";

export function buildStoryFixture(totalPages = 20, climaxPagesCount = 3): StoryJson {
  const pages = Array.from({ length: totalPages }, (_, idx) => {
    const page = idx + 1;
    const beat_tag = page <= 3 ? "intro" : page <= 8 ? "explore" : page <= 13 ? "challenge" : page <= 17 ? "bond" : "resolution";
    return {
      page,
      text: `Page ${page} gentle scene.`,
      secondary_echo: null,
      beat_tag
    };
  });

  const page_summaries = pages.map((page) => ({
    page: page.page,
    beat_tag: page.beat_tag,
    short_summary: `Short summary for page ${page.page}.`,
    must_include: ["HERO", "UNIVERSE_FEATURE"]
  }));

  const climaxStart = Math.max(1, totalPages - climaxPagesCount - 2);
  const climax_pages = Array.from({ length: climaxPagesCount }, (_, idx) => climaxStart + idx);

  return {
    type: "STORY_JSON",
    title: "Lina et la foret",
    age_mode: "ACTION",
    universe_category: "FOREST",
    narrative_archetype: "tiny_explorer",
    hero: {
      name: "Lina",
      age: 7,
      gender: "F",
      avatar_description: "curly hair, brown eyes",
      aura_color: "blue",
      magic_symbol: "spiral_star"
    },
    book: {
      total_pages: totalPages,
      climax_pages_count: climaxPagesCount,
      pegi_level: 3
    },
    pages,
    climax_pages,
    final_badge: "brave_heart",
    closing_mantra: "Tout va bien.",
    page_summaries,
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    }
  };
}
