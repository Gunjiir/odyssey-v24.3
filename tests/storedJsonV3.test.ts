import { describe, expect, it } from "vitest";
import { assertStoryOutputForInput } from "../src/domain/validation/storedJson.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

function block(spread: number, index: number) {
  return `Au spread ${spread}-${index}, Alessandro observe la mer, suit Lumi, comprend un detail concret du decor et choisit un geste simple pour continuer. Le passage reste dense, sensible et clairement ecrit.`;
}

function buildV3Story() {
  const scenes = Array.from({ length: 12 }, (_, idx) => {
    const spread = idx + 1;
    return {
      spread,
      beat_tag:
        spread === 1
          ? "intro"
          : spread <= 4
          ? "explore"
          : spread <= 8
          ? "challenge"
          : spread <= 9
          ? "bond"
          : spread <= 11
          ? "climax"
          : "resolution",
      blocks:
        spread === 12
          ? [block(spread, 1), block(spread, 2), block(spread, 3), "Une autre aube attend encore."]
          : [block(spread, 1), block(spread, 2), block(spread, 3), block(spread, 4)],
      secondary_echo: null
    };
  });
  return {
    type: "STORY_JSON_V3",
    title: "Sous l'horizon calme",
    age_mode: "COCON",
    universe_category: "OCEAN",
    narrative_archetype: "tiny_explorer",
    hero: {
      name: "Alessandro",
      age: 5,
      gender: "M",
      avatar_description: "hero",
      aura_color: "blue",
      magic_symbol: "spiral_star"
    },
    book: {
      total_spreads: 12,
      physical_pages: 24,
      pegi_level: 3
    },
    scenes,
    climax_spreads: [10, 11],
    final_badge: "brave_heart",
    closing_mantra: "Un pas, puis un autre.",
    scene_summaries: scenes.map((scene) => ({
      spread: scene.spread,
      beat_tag: scene.beat_tag,
      short_summary: `Spread ${scene.spread}`,
      must_include: scene.spread === 12 ? ["HERO", "FINAL_BADGE"] : ["HERO"]
    })),
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    }
  };
}

describe("storedJson V3 contract", () => {
  it("accepts final V3 stories with 24 physical pages and 2 climax spreads", () => {
    const input = {
      ...sampleGenerationInput,
      child: {
        ...sampleGenerationInput.child,
        age: 5
      },
      aging: { mode: "COCON" as const },
      book: {
        ...sampleGenerationInput.book,
        totalPages: 12,
        climaxPagesCount: 2
      },
      story: {
        ...sampleGenerationInput.story,
        totalPages: 12
      }
    };

    expect(() => assertStoryOutputForInput(buildV3Story(), input)).not.toThrow();
  });
});
