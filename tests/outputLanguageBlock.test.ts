import { describe, expect, it } from "vitest";
import { outputLanguageBlock } from "../src/domain/prompts/blocks/outputLanguageBlock.js";

describe("outputLanguageBlock", () => {
  it("includes required constraints", () => {
    const block = outputLanguageBlock("en");
    expect(block).toContain("Toute la sortie doit etre en en.");
    expect(block).toContain("Tous les champs textuels JSON doivent etre en en.");
    expect(block).toContain("N'utilise aucune phrase en francais.");
    expect(block).toContain("Meme les libelles UI doivent etre en en.");
    expect(block).toContain("Les noms propres (prenom enfant, etc.) restent inchanges.");
    expect(block).toContain("Garde les guillemets et la ponctuation valides pour le JSON.");
  });
});
