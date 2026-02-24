import { describe, expect, it } from "vitest";
import {
  findPdfStructuralViolations,
  resolvePdfStoryFinalFromOrder
} from "../src/domain/story/pdfStorySource.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import { buildStoryFixture } from "./fixtures/story.fixture.js";

describe("pdf story source", () => {
  it("uses persisted storyFinal from order.storyJson for renderer payload", () => {
    const storyFinal = buildStoryFixture(
      sampleGenerationInput.book.totalPages,
      sampleGenerationInput.book.climaxPagesCount
    ) as any;
    storyFinal.pages[0].text = "Texte final raffine de la page 1, sans placeholders.";

    const resolved = resolvePdfStoryFinalFromOrder({
      orderLike: {
        storyJson: storyFinal,
        metadata: {
          storyDraft: {
            pages: [{ page: 1, text: "Le heros avance selon le template." }]
          }
        },
        generationPromptJson: { storyPromptVersion: "v2" }
      },
      generationInput: sampleGenerationInput
    });

    expect(resolved.sourceField).toBe("storyJson");
    expect(resolved.metaVersion).toBe("v2");
    expect(resolved.storyPages[0]?.text).toContain("Texte final raffine");
    expect(resolved.storyPages[0]?.text).not.toContain("template");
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
