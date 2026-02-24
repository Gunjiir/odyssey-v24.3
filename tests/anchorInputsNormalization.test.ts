import { describe, expect, it } from "vitest";
import { normalizeAnchors } from "../src/domain/story/inputs/normalizeAnchors.js";
import { planAnchors } from "../src/domain/story/motifs/anchorsPlan.js";
import { buildStoryEngineV2PromptDirectives } from "../src/domain/generation/storyEngineV2.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

describe("personal anchors normalization + directives", () => {
  it("normalizes free-text anchors and strips newlines/control chars", () => {
    const normalized = normalizeAnchors({
      parentName: "  Marie\nDupont\t".padEnd(70, "x"),
      doudouName: "  Doudou\nLune\t".padEnd(60, "y"),
      animalName: "  Moka\nChat\t".padEnd(60, "z"),
      refugePhrase: "  Respire,\n puis avance\u0007\t".padEnd(220, "w")
    });

    expect(normalized.parentName).toBeTruthy();
    expect(normalized.parentName!.length).toBeLessThanOrEqual(32);
    expect(normalized.parentName).not.toContain("\n");

    expect(normalized.doudouName).toBeTruthy();
    expect(normalized.doudouName!.length).toBeLessThanOrEqual(24);
    expect(normalized.doudouName).not.toContain("\n");

    expect(normalized.animalName).toBeTruthy();
    expect(normalized.animalName!.length).toBeLessThanOrEqual(24);
    expect(normalized.animalName).not.toContain("\n");

    expect(normalized.refugePhrase).toBeTruthy();
    expect(normalized.refugePhrase!.length).toBeLessThanOrEqual(120);
    expect(normalized.refugePhrase).not.toContain("\n");
  });

  it("injects personal anchors verbatim in Story Engine directives", () => {
    const input = {
      ...sampleGenerationInput,
      anchors: {
        ...sampleGenerationInput.anchors,
        parent: { ...sampleGenerationInput.anchors.parent, name: "Ariane", phraseRefuge: "Respire, puis avance" },
        comfortObject: { ...sampleGenerationInput.anchors.comfortObject, name: "Nox" },
        pet: { ...sampleGenerationInput.anchors.pet, name: "Siri" }
      }
    };

    const directives = buildStoryEngineV2PromptDirectives(input);
    expect(directives).toContain('parentName="Ariane"');
    expect(directives).toContain('refugePhrase="Respire, puis avance"');
    expect(directives).toContain('doudouName="Nox"');
    expect(directives).toContain('animalName="Siri"');
    expect(directives).toContain("*...*");
  });

  it("is deterministic in SIM-like fallback planning", () => {
    const a = planAnchors(null);
    const b = planAnchors(null);

    expect(a).toEqual(b);
    expect(a.refugePages.pages).toEqual([14, 18, 24]);
    expect(a.imaginaryVoice.pages[1]).toBeGreaterThan(a.imaginaryVoice.pages[0] + 1);
  });
});
