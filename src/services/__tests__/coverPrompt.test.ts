import { describe, expect, it } from "vitest";
import { buildCoverPromptLockedV1 } from "../../domain/generation/coverPromptBuilder.js";
import { STYLE_ID_AQUARELLE_CINEMA } from "../../domain/styles/visualStyles.js";

const baseInput: any = {
  schemaVersion: 1,
  child: { name: "Lina", age: 6, gender: "F", avatarDescription: "Enfant douce" },
  aging: { mode: "COCON" },
  anchors: {
    comfortObject: { name: "Doudou", type: "teddy" },
    pet: { name: "Milo", type: "cat" },
    parent: { name: "Parent", phraseRefuge: "Tout va bien." }
  },
  inclusion: {
    companionName: "Ami",
    theme: "acceptance",
    magicalTool: "lantern",
    power: "courage"
  },
  narrative: { universeCategory: "FOREST", archetype: "tiny_explorer" },
  passions: { p1: "music", p2: "puzzles" },
  fear: { toSolve: "new_places" },
  symbolism: {
    auraColor: "blue",
    magicSymbol: "spiral_star",
    finalBadge: "star_friend"
  },
  visual: {
    style: STYLE_ID_AQUARELLE_CINEMA,
    colorPalette: "soft_pastel",
    consistencyRef: null
  },
  languages: { primary: "fr", secondary: null },
  book: { totalPages: 24, climaxPagesCount: 3 },
  story: { totalPages: 24 },
  workbook: { totalPages: 50 },
  safety: { pegiLevel: 3, contentFilterStrict: true, hallucinationGuard: true }
};

describe("cover prompt", () => {
  it("contains style fragment for watercolor cinema", () => {
    const front = buildCoverPromptLockedV1({ input: baseInput, cover: "front" });
    expect(front.prompt).toContain("Cinematic watercolor");
  });

  it("does not include site url", () => {
    const front = buildCoverPromptLockedV1({ input: baseInput, cover: "front" });
    expect(front.prompt).not.toContain("http");
  });

  it("includes no-text rule", () => {
    const back = buildCoverPromptLockedV1({ input: baseInput, cover: "back" });
    expect(back.prompt.toLowerCase()).toContain("no text");
  });

  it("forces a visible hero focal point on the front cover", () => {
    const front = buildCoverPromptLockedV1({ input: baseInput, cover: "front" });
    expect(front.prompt).toContain("must be unmistakably visible on the front cover");
    expect(front.prompt).toContain("Avoid empty scenic front covers");
    expect(front.prompt).toContain("The focal zone must contain an actual character figure");
  });
});
