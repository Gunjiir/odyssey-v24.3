import { describe, expect, it } from "vitest";
import { ENUMS } from "../../domain/generation/contract.js";
import { generateStoryWithFallback } from "../textGenerator.js";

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

describe("generateStoryWithFallback", () => {
  it("returns fallback story when generator fails", async () => {
    const result = await generateStoryWithFallback(baseInput as any, async () => {
      throw new Error("timeout");
    });
    expect(result.status).toBe("TEXT_FAILED_RECOVERED");
    expect(result.story.pages.length).toBe(24);
    expect(result.story.pages[0]?.page).toBe(1);
    expect(result.story.pages[23]?.page).toBe(24);
    const lastText = result.story.pages[23]?.text ?? "";
    expect(lastText).toContain(baseInput.symbolism.finalBadge);
    expect(lastText.split("\n").length).toBeGreaterThan(1);
  });

  it("does not fallback on local STORY_ENGINE_V2_INVALID failures", async () => {
    const err: any = new Error(
      "STORY_ENGINE_V2_INVALID: page 4 must include direction symbol souffle; missing decision-driven victory marker"
    );
    err.code = "STORY_ENGINE_V2_INVALID";

    await expect(
      generateStoryWithFallback(baseInput as any, async () => {
        throw err;
      })
    ).rejects.toMatchObject({
      code: "STORY_ENGINE_V2_INVALID"
    });
  });

  it("does not fallback on STORY_ENGINE_V2_RETRY_BUDGET failures", async () => {
    const err: any = new Error(
      "STORY_ENGINE_V2_RETRY_BUDGET: multiple draft calls in one story run are disabled"
    );
    err.code = "STORY_ENGINE_V2_RETRY_BUDGET";

    await expect(
      generateStoryWithFallback(baseInput as any, async () => {
        throw err;
      })
    ).rejects.toMatchObject({
      code: "STORY_ENGINE_V2_RETRY_BUDGET"
    });
  });

  it("does not fallback on transport fetch failures", async () => {
    await expect(
      generateStoryWithFallback(baseInput as any, async () => {
        throw new TypeError("fetch failed");
      })
    ).rejects.toMatchObject({
      message: "fetch failed"
    });
  });
});
