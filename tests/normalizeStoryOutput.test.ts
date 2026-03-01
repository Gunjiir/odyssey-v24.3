import { describe, expect, it } from "vitest";
import { normalizeStoryOutput } from "../src/domain/generation/normalizeStoryOutput.js";

function storyInput(pageText: string): any {
  return {
    type: "STORY_JSON",
    title: "Test",
    age_mode: "ACTION",
    universe_category: "FOREST",
    narrative_archetype: "QUEST",
    hero: {
      name: "A",
      age: 7,
      gender: "Unknown",
      avatar_description: "hero",
      aura_color: "blue",
      magic_symbol: "star"
    },
    book: { total_pages: 1, climax_pages_count: 1, pegi_level: 7 },
    pages: [
      {
        page: 1,
        text: pageText,
        secondary_echo: null,
        beat_tag: "intro"
      }
    ],
    climax_pages: [1],
    final_badge: "badge",
    closing_mantra: "mantra",
    page_summaries: [
      {
        page: 1,
        beat_tag: "intro",
        short_summary: "summary",
        must_include: ["HERO"]
      }
    ],
    safety: { content_filter_strict: true, hallucination_guard: true, notes: "ok" }
  };
}

describe("normalizeStoryOutput", () => {
  it("adds missing per-page fields with defaults", () => {
    const input = storyInput("Page 1");

    const normalized = normalizeStoryOutput(input);
    const page = normalized.pages[0];
    expect(page.sceneIntent).toBe("intro");
    expect(page.secondaryCharacters).toEqual([]);
    expect(page.externalChallenge).toBe("");
    expect(page.internalChallenge).toBe("");
  });

  it("keeps explicit 2-3 paragraph formatting with blank-line separators", () => {
    const input = storyInput(
      "Le heros avance dans la clairiere.\n\nIl observe les traces et respire calmement.\n\nIl choisit un pas prudent."
    );

    const normalized = normalizeStoryOutput(input);
    const paragraphs = normalized.pages[0].text.split(/\n\n/);
    expect(paragraphs.length).toBeGreaterThanOrEqual(2);
    expect(paragraphs.length).toBeLessThanOrEqual(3);
    expect(normalized.pages[0].text).not.toMatch(/\ble heros\b/i);
  });

  it("enforces french narrative paragraphs and removes badge wording", () => {
    const input = storyInput(
      "The hero wins a badge in silence. Il avance dans le sentier et ecoute le vent."
    );

    const normalized = normalizeStoryOutput(input);
    const text = normalized.pages[0].text;
    const paragraphs = text.split(/\n\n/).filter(Boolean);
    expect(paragraphs.length).toBeGreaterThanOrEqual(2);
    expect(paragraphs.length).toBeLessThanOrEqual(3);
    expect(text).not.toMatch(/\bbadge\b/i);
    expect(text).not.toMatch(/\bm[ée]daille\b/i);
    expect(text).not.toMatch(/\br[ée]compense\b/i);
    expect(text).not.toMatch(/\bc(?:oe|oeu|\u0153)ur vaillant\b/i);
    expect(text).not.toMatch(/\bthe\b/i);
  });

  it("rewrites local template/meta phrasing into neutral prose before leakage rejection", () => {
    const input = storyInput(
      'Dans son imagination, *garde ton rythme, doucement*. Au moment utile, le heros utiliser un accessoire de poche. En echo final, comme une braise qui tient reste en filigrane. vague sombre reste en lisiere de la scene.'
    );

    const normalized = normalizeStoryOutput(input);
    const text = normalized.pages[0].text;

    expect(text).not.toMatch(/\bdans son imagination\b/i);
    expect(text).not.toMatch(/\bau moment utile\b/i);
    expect(text).not.toMatch(/\ben echo final\b/i);
    expect(text).not.toMatch(/\breste en lisiere de la scene\b/i);
    expect(text).not.toMatch(/\ble heros utiliser\b/i);
    expect(text).not.toMatch(/\*/);
  });
});
