import { describe, expect, it } from "vitest";
import {
  findPdfStructuralViolations,
  resolvePdfStoryFinalFromOrder
} from "../src/domain/story/pdfStorySource.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import { buildStoryFixture } from "./fixtures/story.fixture.js";

function denseBlock(spread: number, block: number) {
  return `Au spread ${spread}-${block}, Lina observe le courant, serre son repere, ecoute le monde et comprend un detail concret du passage. Elle choisit un geste simple, garde son souffle regulier et avance avec plus d'attention vers ce qui suit.`;
}

describe("pdf story source", () => {
  it("uses persisted metadata.finalStoryJson for renderer payload", () => {
    const storyFinal = {
      type: "STORY_JSON_V3",
      title: "Sous l'horizon calme",
      age_mode: "COCON",
      universe_category: "OCEAN",
      narrative_archetype: "tiny_explorer",
      hero: {
        name: "Lina",
        age: 5,
        gender: "F",
        avatar_description: "hero",
        aura_color: "blue",
        magic_symbol: "spiral_star"
      },
      book: {
        total_spreads: 12,
        physical_pages: sampleGenerationInput.book.totalPages,
        pegi_level: 3
      },
      scenes: Array.from({ length: 12 }, (_, index) => ({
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
          index === 0
            ? "Texte final raffine de la page 1, sans placeholders. Lina observe le courant, serre son repere et avance avec un geste simple vers la suite du voyage."
            : denseBlock(index + 1, 1),
          denseBlock(index + 1, 2),
          denseBlock(index + 1, 3),
          denseBlock(index + 1, 4)
        ],
        secondary_echo: null
      })),
      climax_spreads: [10],
      final_badge: "brave_heart",
      closing_mantra: "Un pas, puis un autre.",
      scene_summaries: Array.from({ length: 12 }, (_, index) => ({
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
        short_summary: `Scene ${index + 1}`,
        must_include: ["HERO"]
      })),
      safety: {
        content_filter_strict: true,
        hallucination_guard: true,
        notes: "ok"
      }
    } as any;

    const resolved = resolvePdfStoryFinalFromOrder({
      orderLike: {
        storyJson: {
          pages: [{ page: 1, text: "Brouillon a ignorer." }]
        },
        metadata: {
          finalStoryJson: storyFinal,
          storyDraft: {
            pages: [{ page: 1, text: "Le heros avance selon le template." }]
          }
        },
        generationPromptJson: { storyPromptVersion: "v2" }
      },
      generationInput: sampleGenerationInput
    });

    expect(resolved.sourceField).toBe("metadata.finalStoryJson");
    expect(resolved.metaVersion).toBe("v2");
    expect(resolved.storyPages[0]?.text).toContain("Texte final raffine");
    expect(resolved.storyPages[0]?.text).not.toContain("Brouillon");
  });

  it("fails if metadata.finalStoryJson is missing", () => {
    expect(() =>
      resolvePdfStoryFinalFromOrder({
        orderLike: {
          storyJson: buildStoryFixture(
            sampleGenerationInput.book.totalPages,
            sampleGenerationInput.book.climaxPagesCount
          )
        },
        generationInput: sampleGenerationInput
      })
    ).toThrow("FINAL_STORY_JSON_MISSING");
  });

  it("blocks structural placeholder text before PDF", () => {
    const violations = findPdfStructuralViolations([
      { page: 1, text: "Le héros marche puis attend." },
      { page: 2, text: "Acte 2: Le plan continue." },
      { page: 3, text: "Instruction interne {{replace_me}}" },
      { page: 4, text: "La premiere tentative echoue sur le pont." }
    ]);

    expect(violations.length).toBeGreaterThan(0);
    expect(violations.map((item) => item.pattern)).toEqual(
      expect.arrayContaining(["Le heros", "Acte <n>", "{{...}}", "premiere tentative echoue"])
    );
  });
});
