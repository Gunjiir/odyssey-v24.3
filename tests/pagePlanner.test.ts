import { describe, expect, it } from "vitest";
import type { StoryJson } from "../src/domain/generation/storySchema.js";
import { planPagesFromStory } from "../src/domain/planning/pagePlanner.js";
import type { GenerationContext } from "../src/domain/types/generationContext.js";

const baseCtx: GenerationContext = {
  CHILD_NAME: "Noa",
  CHILD_AGE: 7,
  AGING_MODE: "ACTION",
  UNIVERSE_CATEGORY: "FOREST",
  NARRATIVE_ARCHETYPE: "HERO",
  COMFORT_OBJECT_NAME: "Doudou",
  PET_NAME: "Milo",
  PARENT_NAME: "Alex",
  PARENT_PHRASE_REFUGE: "Tout va bien",
  INCLUSIVE_COMPANION_NAME: "Luna",
  INCLUSION_THEME: "bravery",
  INCLUSION_POWER: "kindness",
  MAGICAL_TOOL: "Lantern",
  PASSION_1: "music",
  PASSION_2: "soccer",
  FEAR_TO_SOLVE: "darkness",
  AURA_COLOR: "blue",
  MAGIC_SYMBOL: "star",
  FINAL_BADGE: "badge",
  LANGUAGE_PRIMARY: "fr",
  TOTAL_PAGES: 20
};

function buildStory(totalPages: number, beatTags?: string[], withDirectives = false): StoryJson {
  const pages = Array.from({ length: totalPages }, (_, index) => ({
    page: index + 1,
    text: `Page ${index + 1} text about a calm scene`,
    secondary_echo: null,
    beat_tag: (beatTags?.[index] ?? "intro") as any
  }));
  const page_summaries = Array.from({ length: totalPages }, (_, index) => ({
    page: index + 1,
    beat_tag: (beatTags?.[index] ?? "intro") as any,
    short_summary: `Summary ${index + 1} with gentle mood`,
    must_include: ["HERO"]
  }));

  return {
    type: "STORY_JSON",
    title: "Test",
    age_mode: "ACTION",
    universe_category: "FOREST",
    narrative_archetype: "HERO",
    hero: {
      name: "Noa",
      age: 7,
      gender: "Unknown",
      avatar_description: "child hero",
      aura_color: "blue",
      magic_symbol: "star"
    },
    book: {
      total_pages: totalPages,
      climax_pages_count: 2,
      pegi_level: 3
    },
    pages,
    climax_pages: [totalPages - 1, totalPages],
    final_badge: "badge",
    closing_mantra: "calm",
    page_summaries,
    ...(withDirectives
      ? {
          image_directives: Array.from({ length: totalPages }, (_, index) => ({
            spread: index + 1,
            subject: index === 0 ? "Noa and Luna" : "Noa",
            setting: `Forest spread ${index + 1} with readable landmarks`,
            visible_action: `Noa performs a concrete action on spread ${index + 1}`,
            visible_emotion: "steady shoulders, attentive eyes, controlled breath",
            required_props: ["Noa"],
            continuity: {
              hero_markers: "blue aura accents, star motif",
              recurring_object: "trail marker"
            },
            composition: "medium-wide travel framing with readable landmarks",
            lighting: "cool filtered canopy light with soft highlights",
            palette_words: ["moss", "teal", "blue"],
            avoid: ["castle", "church", "spaceship", "skyscraper", "office tower"]
          }))
        }
      : {}),
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "safe"
    }
  };
}

describe("planPagesFromStory", () => {
  it("returns exactly total pages", () => {
    const story = buildStory(20);
    const plans = planPagesFromStory(story, baseCtx);
    expect(plans).toHaveLength(20);
  });

  it("ensures descriptionScenePage and actionChildMain are non-empty", () => {
    const story = buildStory(5);
    const plans = planPagesFromStory(story, baseCtx);
    for (const plan of plans) {
      expect(plan.descriptionScenePage.trim().length).toBeGreaterThan(0);
      expect(plan.actionChildMain.trim().length).toBeGreaterThan(0);
    }
  });

  it("maps beat tags to stable camera and light", () => {
    const story = buildStory(5, ["intro", "explore", "challenge", "climax", "resolution"]);
    const plans = planPagesFromStory(story, baseCtx);
    expect(plans[0].camera).toBe("WIDE_SHOT");
    expect(plans[0].light).toBe("SOFT_DIFFUSED");
    expect(plans[1].camera).toBe("WIDE_SHOT");
    expect(plans[1].light).toBe("WARM_MAGICAL");
    expect(plans[2].camera).toBe("MEDIUM_SHOT");
    expect(plans[2].light).toBe("MYSTERIOUS_BUT_SAFE");
    expect(plans[3].camera).toBe("MEDIUM_SHOT");
    expect(plans[3].light).toBe("MYSTERIOUS_BUT_SAFE");
    expect(plans[4].camera).toBe("FULL_BODY");
    expect(plans[4].light).toBe("BRIGHT_JOYFUL");
  });

  it("keeps passion distribution stable", () => {
    const story = buildStory(20);
    const plans = planPagesFromStory(story, baseCtx);
    const distribution = plans.map((plan) => ({
      page: plan.pageNumber,
      passion: plan.passionElements ?? []
    }));
    expect(distribution).toMatchInlineSnapshot(`
      [
        {
          "page": 1,
          "passion": [],
        },
        {
          "page": 2,
          "passion": [],
        },
        {
          "page": 3,
          "passion": [
            "music",
          ],
        },
        {
          "page": 4,
          "passion": [
            "soccer",
          ],
        },
        {
          "page": 5,
          "passion": [],
        },
        {
          "page": 6,
          "passion": [
            "music",
          ],
        },
        {
          "page": 7,
          "passion": [],
        },
        {
          "page": 8,
          "passion": [
            "soccer",
          ],
        },
        {
          "page": 9,
          "passion": [
            "music",
          ],
        },
        {
          "page": 10,
          "passion": [],
        },
        {
          "page": 11,
          "passion": [],
        },
        {
          "page": 12,
          "passion": [
            "music",
            "soccer",
          ],
        },
        {
          "page": 13,
          "passion": [],
        },
        {
          "page": 14,
          "passion": [],
        },
        {
          "page": 15,
          "passion": [
            "music",
          ],
        },
        {
          "page": 16,
          "passion": [
            "soccer",
          ],
        },
        {
          "page": 17,
          "passion": [],
        },
        {
          "page": 18,
          "passion": [
            "music",
          ],
        },
        {
          "page": 19,
          "passion": [],
        },
        {
          "page": 20,
          "passion": [
            "soccer",
          ],
        },
      ]
    `);
  });

  it("keeps fearManifestation empty outside gentle fear beats", () => {
    const story = buildStory(3, ["intro", "explore", "resolution"]);
    const plans = planPagesFromStory(story, baseCtx);
    expect(plans[0].fearManifestation).toBeNull();
    expect(plans[1].fearManifestation).toBeNull();
    expect(plans[2].fearManifestation).toBeNull();
  });

  it("uses canonical image directives when present", () => {
    const story = buildStory(12, undefined, true);
    const plans = planPagesFromStory(story as any, baseCtx);

    expect(plans[0].imageDirectiveSource).toBe("directive");
    expect(plans[0].actionChildMain).toContain("spread 1");
    expect(plans[0].imageDirective?.subject).toBe("Noa and Luna");
    expect(plans[0].descriptionScenePage).toContain("Forest spread 1 with readable landmarks");
    expect(plans[0].descriptionScenePage).toContain("focal subject Noa and Luna");
  });

  it("keeps legacy reconstruction when directives are absent", () => {
    const story = buildStory(12);
    const plans = planPagesFromStory(story as any, baseCtx);

    expect(plans[0].imageDirectiveSource).toBe("legacy_reconstruction");
    expect(plans[0].actionChildMain).toBe("Child explores the safe surroundings");
  });
});
