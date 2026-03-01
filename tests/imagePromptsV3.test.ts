import { describe, expect, it } from "vitest";
import { generateImagePrompts } from "../src/domain/generation/flowB_imagePrompts.js";

function buildInput(): any {
  return {
    child: { name: "Lina", age: 6, gender: "F", avatarDescription: "hero" },
    aging: { mode: "COCON" },
    anchors: {
      comfortObject: { name: "Mimi", type: "teddy" },
      pet: { name: "Moka", type: "cat" },
      parent: { name: "Sam", phraseRefuge: "Respire, puis avance." }
    },
    inclusion: {
      companionName: "Nilo",
      theme: "acceptance",
      magicalTool: "lantern",
      power: "calming_light"
    },
    narrative: { universeCategory: "FOREST", archetype: "tiny_explorer" },
    passions: { p1: "music", p2: "nature" },
    fear: { toSolve: "darkness" },
    symbolism: {
      auraColor: "blue",
      magicSymbol: "spiral_star",
      finalBadge: "brave_heart"
    },
    visual: {
      style: "watercolor_soft",
      colorPalette: "soft_pastel",
      consistencyRef: "hero-ref"
    },
    languages: { primary: "fr", secondary: null },
    book: { totalPages: 24, climaxPagesCount: 3 },
    safety: { pegiLevel: 3, contentFilterStrict: true, hallucinationGuard: true }
  };
}

function buildStory(): any {
  const scenes = Array.from({ length: 12 }, (_, index) => ({
    spread: index + 1,
    beat_tag:
      index === 0
        ? "intro"
        : index <= 3
        ? "explore"
        : index <= 6
        ? "challenge"
        : index <= 8
        ? "bond"
        : index <= 10
        ? "climax"
        : "resolution",
    blocks: [
      `Lina observe la clairiere ${index + 1} et cherche un detail utile pour avancer.`,
      `Le decor repond par une forme precise, et son souffle retrouve un rythme plus stable.`,
      `Une decision simple change aussitot la suite du passage.`
    ],
    secondary_echo: null
  }));
  return {
    type: "STORY_JSON_V3",
    title: "Sous la lisiere claire",
    age_mode: "COCON",
    universe_category: "FOREST",
    narrative_archetype: "tiny_explorer",
    hero: {
      name: "Lina",
      age: 6,
      gender: "F",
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
      short_summary: `Scene ${scene.spread}`,
      must_include: scene.spread === 12 ? ["HERO", "FINAL_BADGE"] : ["HERO"]
    })),
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    },
    pages: scenes.map((scene) => ({
      page: scene.spread,
      text: scene.blocks.join("\n\n"),
      secondary_echo: null,
      beat_tag: scene.beat_tag
    })),
    page_summaries: scenes.map((scene) => ({
      page: scene.spread,
      beat_tag: scene.beat_tag,
      short_summary: `Scene ${scene.spread}`,
      must_include: scene.spread === 12 ? ["HERO", "FINAL_BADGE"] : ["HERO"]
    })),
    climax_pages: [10, 11]
  };
}

describe("image prompts v3", () => {
  it("produces exactly 12 prompts aligned with 12 scenes", async () => {
    const result = await generateImagePrompts({
      generationInput: buildInput(),
      storyJson: buildStory(),
      llm: {
        generate: async () =>
          JSON.stringify({
            type: "IMAGE_PROMPTS_JSON",
            visual_style: "storybook",
            color_palette: "soft",
            consistency_ref_used: true,
            pages: Array.from({ length: 12 }, (_, index) => ({
              page: index + 1,
              beat_tag:
                index === 0
                  ? "intro"
                  : index <= 3
                  ? "explore"
                  : index <= 6
                  ? "challenge"
                  : index <= 8
                  ? "bond"
                  : index <= 10
                  ? "climax"
                  : "resolution",
              short_summary: `Scene ${index + 1}`,
              must_include: index === 11 ? ["HERO", "FINAL_BADGE"] : ["HERO"],
              illustration_prompt: `Illustration ${index + 1}`
            })),
            climax_pages: [10, 11],
            safety: {
              pegi_level: 3,
              notes: "ok"
            }
          })
      } as any
    });

    expect(result.pages).toHaveLength(12);
    expect(result.climax_pages).toEqual([10, 11]);
  });
});
