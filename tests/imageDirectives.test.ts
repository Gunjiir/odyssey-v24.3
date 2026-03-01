import { describe, expect, it } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import {
  buildCanonicalImageDirective,
  buildImageDirectivesFromStory,
  createImageDirectiveContextFromInput,
  getSpreadDirective,
  validateImageDirectives
} from "../src/domain/generation/imageDirectives.js";

describe("imageDirectives", () => {
  it("builds a valid canonical directive fallback", () => {
    const context = createImageDirectiveContextFromInput(sampleGenerationInput);
    const directive = buildCanonicalImageDirective({
      spread: 1,
      beatTag: "intro",
      shortSummary: "Lina enters the forest path and notices the first marker",
      mustInclude: ["HERO", "MAGICAL_TOOL", "UNIVERSE_FEATURE"],
      context
    });

    expect(directive.spread).toBe(1);
    expect(directive.required_props.length).toBeLessThanOrEqual(6);
    expect(directive.avoid.length).toBeGreaterThan(0);
  });

  it("resolves story directives before legacy reconstruction", () => {
    const story = {
      hero: { name: "Lina", aura_color: "blue", magic_symbol: "spiral_star" },
      universe_category: "FOREST",
      narrative_archetype: "tiny_explorer",
      final_badge: "brave_heart",
      scene_summaries: [
        {
          spread: 1,
          beat_tag: "intro",
          short_summary: "Lina enters the path",
          must_include: ["HERO"]
        }
      ],
      image_directives: [
        {
          spread: 1,
          subject: "Lina and Orel",
          setting: "mossy forest path with luminous ferns",
          visible_action: "Lina lifts the lantern and studies the next marker",
          visible_emotion: "steady shoulders, focused eyes, slower breath",
          required_props: ["Lina", "Orel"],
          continuity: {
            hero_markers: "blue aura accents, spiral star motif",
            recurring_object: "trail marker"
          },
          composition: "medium-wide travel framing with readable landmarks",
          lighting: "cool filtered canopy light with soft highlights",
          palette_words: ["moss", "teal", "blue", "silver"],
          avoid: ["castle", "church", "spaceship", "skyscraper", "office tower"]
        }
      ]
    };

    const resolved = getSpreadDirective({ story, spreadIndex: 1 });
    expect(resolved.source).toBe("directive");
    expect(resolved.directive.subject).toBe("Lina and Orel");
  });

  it("completes partial directive avoid and palette lists with canonical defaults", () => {
    const story = {
      hero: { name: "Lina", aura_color: "blue", magic_symbol: "spiral_star" },
      universe_category: "FOREST",
      narrative_archetype: "tiny_explorer",
      final_badge: "brave_heart",
      scene_summaries: [
        {
          spread: 1,
          beat_tag: "intro",
          short_summary: "Lina enters the path",
          must_include: ["HERO"]
        }
      ],
      image_directives: [
        {
          spread: 1,
          subject: "Lina",
          setting: "forest edge",
          visible_action: "holds the lantern",
          visible_emotion: "steady shoulders",
          required_props: ["Lina"],
          continuity: {
            hero_markers: "blue aura accents"
          },
          composition: "medium framing",
          lighting: "soft cool light",
          palette_words: ["moss"],
          avoid: ["castle", "church"]
        }
      ]
    };

    const resolved = getSpreadDirective({ story, spreadIndex: 1 });

    expect(resolved.source).toBe("directive");
    expect(resolved.directive.palette_words.length).toBeGreaterThanOrEqual(3);
    expect(resolved.directive.palette_words).toContain("moss");
    expect(resolved.directive.avoid.length).toBeGreaterThanOrEqual(5);
    expect(resolved.directive.avoid).toContain("castle");
    expect(resolved.directive.avoid).toContain("church");
  });

  it("accepts null partial continuity fields and falls back to canonical defaults", () => {
    const story = {
      hero: { name: "Lina", aura_color: "blue", magic_symbol: "spiral_star" },
      universe_category: "FOREST",
      narrative_archetype: "tiny_explorer",
      final_badge: "brave_heart",
      scene_summaries: [
        {
          spread: 1,
          beat_tag: "intro",
          short_summary: "Lina enters the path",
          must_include: ["HERO"]
        }
      ],
      image_directives: [
        {
          spread: 1,
          subject: "Lina",
          setting: "forest edge",
          visible_action: "holds the lantern",
          visible_emotion: "steady shoulders",
          required_props: ["Lina"],
          continuity: {
            hero_markers: null,
            recurring_object: null
          },
          composition: "medium framing",
          lighting: "soft cool light",
          palette_words: ["moss", "teal", "blue"],
          avoid: ["castle", "church", "spaceship", "skyscraper", "office tower"]
        }
      ]
    };

    const resolved = getSpreadDirective({ story, spreadIndex: 1 });

    expect(resolved.source).toBe("directive");
    expect(resolved.directive.continuity.hero_markers).toContain("blue aura");
    expect(resolved.directive.continuity.recurring_object).toBeTruthy();
  });

  it("validates exactly 12 unique spreads", () => {
    const directives = Array.from({ length: 12 }, (_, index) => ({
      spread: index + 1,
      subject: "Lina",
      setting: `setting ${index + 1}`,
      visible_action: `action ${index + 1}`,
      visible_emotion: "steady shoulders, focused eyes",
      required_props: ["Lina"],
      continuity: {
        hero_markers: "blue aura accents",
        recurring_object: "trail marker"
      },
      composition: "medium framing",
      lighting: "cool filtered light",
      palette_words: ["moss", "teal", "blue"],
      avoid: ["castle", "church", "spaceship", "skyscraper", "office tower"]
    }));

    const validation = validateImageDirectives({ image_directives: directives });
    expect(validation.ok).toBe(true);
    expect(validation.directives).toHaveLength(12);
  });

  it("adds universe drift avoid tokens in forest fallback presets", () => {
    const context = createImageDirectiveContextFromInput(sampleGenerationInput);
    const directive = buildCanonicalImageDirective({
      spread: 3,
      beatTag: "explore",
      shortSummary: "Lina studies the fern path",
      mustInclude: ["HERO", "UNIVERSE_FEATURE"],
      context
    });

    expect(directive.avoid).toContain("castle");
    expect(directive.avoid).toContain("church");
  });

  it("builds 12 deterministic directives from a legacy-style story", () => {
    const story = {
      hero: { name: "Lina", aura_color: "blue", magic_symbol: "spiral_star" },
      universe_category: "FOREST",
      narrative_archetype: "tiny_explorer",
      final_badge: "brave_heart",
      scene_summaries: Array.from({ length: 12 }, (_, index) => ({
        spread: index + 1,
        beat_tag: index === 0 ? "intro" : index < 4 ? "explore" : index < 7 ? "challenge" : index < 9 ? "bond" : index < 11 ? "climax" : "resolution",
        short_summary: `Lina observes spread ${index + 1} and takes a clear next step`,
        must_include: ["HERO", "UNIVERSE_FEATURE"]
      }))
    };

    const first = buildImageDirectivesFromStory({ story });
    const second = buildImageDirectivesFromStory({ story });

    expect(first).toHaveLength(12);
    expect(first).toEqual(second);
  });

  it("prefers final scene text over the plan summary for visible action alignment", () => {
    const context = createImageDirectiveContextFromInput(sampleGenerationInput);
    const directive = buildCanonicalImageDirective({
      spread: 7,
      beatTag: "challenge",
      shortSummary: "Old summary that no longer matches the repaired scene",
      sceneText:
        "Lina reaches the lantern bridge, greets the rope keeper, and follows the keeper's hand toward the safe plank.",
      mustInclude: ["HERO", "MAGICAL_TOOL"],
      context
    });

    expect(directive.visible_action).toContain("rope keeper");
    expect(directive.setting).toContain("rope keeper");
  });

  it("keeps an encountered role in the directive subject when the scene text names it", () => {
    const context = createImageDirectiveContextFromInput(sampleGenerationInput);
    const directive = buildCanonicalImageDirective({
      spread: 9,
      beatTag: "bond",
      shortSummary: "Lina crosses the cove with a witness dolphin nearby",
      sceneText:
        "Lina waves to a witness dolphin near the cove and follows the dolphin toward the calmer water path.",
      mustInclude: ["HERO"],
      context
    });

    expect(directive.subject.toLowerCase()).toContain("dolphin");
    expect(directive.required_props.join(" ").toLowerCase()).toContain("dolphin");
  });
});
