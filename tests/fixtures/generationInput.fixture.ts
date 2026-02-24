import { validateGenerationInput } from "../../src/domain/generation/validateGenerationInput.js";
import type { GenerationInputV1 } from "../../src/domain/generation/generationInput.js";

export const sampleGenerationInput: GenerationInputV1 = validateGenerationInput({
  schemaVersion: 1,
  volumeNumber: 1,
  child: {
    name: "Lina",
    age: 7,
    gender: "F",
    avatarDescription: "curly hair, brown eyes"
  },
  aging: { mode: "ACTION" },
  anchors: {
    comfortObject: { name: "Mimi", type: "teddy" },
    pet: { name: "Moka", type: "cat" },
    parent: { name: "Sam", phraseRefuge: "Je suis la pour toi" }
  },
  inclusion: {
    companionName: "Orel",
    theme: "anxiety",
    magicalTool: "light_lantern",
    power: "calming_light"
  },
  narrative: {
    universeCategory: "FOREST",
    archetype: "tiny_explorer"
  },
  passions: {
    p1: "music",
    p2: "nature"
  },
  fear: {
    toSolve: "darkness"
  },
  symbolism: {
    auraColor: "blue",
    magicSymbol: "spiral_star",
    finalBadge: "brave_heart"
  },
  visual: {
    style: "watercolor_soft",
    colorPalette: "soft_pastel",
    consistencyRef: "ref-hero-lina"
  },
  languages: {
    primary: "fr",
    secondary: null
  },
  book: {
    totalPages: 24,
    climaxPagesCount: 3
  },
  story: {
    totalPages: 24
  },
  workbook: {
    totalPages: 50
  },
  safety: {
    pegiLevel: 3,
    contentFilterStrict: true,
    hallucinationGuard: true
  }
});
