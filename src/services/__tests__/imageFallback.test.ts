import { describe, expect, it } from "vitest";
import { ENUMS } from "../../domain/generation/contract.js";
import { generateImageWithFallback } from "../imageFallback.js";

const baseInput = {
  schemaVersion: 1,
  child: { name: "Lina", age: 6, gender: "F", avatarDescription: "Enfant douce" },
  aging: { mode: "COCON" },
  anchors: {
    comfortObject: { name: "Doudou", type: ENUMS.COMFORT_OBJECT_TYPE[0] },
    pet: { name: "Milo", type: ENUMS.PET_TYPE[0] },
    parent: { name: "Parent", phraseRefuge: "Tout va bien." }
  },
  inclusion: {
    companionName: "Ami",
    theme: ENUMS.INCLUSION_THEME[0],
    magicalTool: ENUMS.MAGICAL_TOOL[0],
    power: ENUMS.INCLUSION_POWER[0]
  },
  narrative: { universeCategory: ENUMS.UNIVERSE_CATEGORY[0], archetype: ENUMS.NARRATIVE_ARCHETYPE[0] },
  passions: { p1: ENUMS.PASSION[0], p2: ENUMS.PASSION[1] },
  fear: { toSolve: ENUMS.FEAR_TO_SOLVE[0] },
  symbolism: {
    auraColor: ENUMS.AURA_COLOR[0],
    magicSymbol: ENUMS.MAGIC_SYMBOL[0],
    finalBadge: ENUMS.FINAL_BADGE[0]
  },
  visual: {
    style: null,
    colorPalette: ENUMS.COLOR_PALETTE[0],
    consistencyRef: null
  },
  languages: { primary: ENUMS.LANGUAGE_PRIMARY[0], secondary: null },
  book: { totalPages: 24, climaxPagesCount: 3 },
  story: { totalPages: 24 },
  workbook: { totalPages: 50 },
  safety: { pegiLevel: 3, contentFilterStrict: true, hallucinationGuard: true }
};

describe("generateImageWithFallback", () => {
  it("returns placeholder when all attempts fail", async () => {
    const result = await generateImageWithFallback({
      input: baseInput as any,
      primaryPrompt: "test",
      generate: async () => {
        throw new Error("boom");
      }
    });
    expect(result.usedPlaceholder).toBe(true);
    expect(result.result.provider).toBe("placeholder");
  });
});
