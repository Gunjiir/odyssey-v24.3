import { describe, expect, it } from "vitest";
import { generateBackCoverSummary, validateBackCoverSummary } from "../backCoverSummary.js";
import { buildCoverPromptLockedV1 } from "../../domain/generation/coverPromptBuilder.js";
import { STYLE_ID_AQUARELLE_CINEMA } from "../../domain/styles/visualStyles.js";
import { __test__buildBackCoverAgeLine } from "../../orchestration/worker/index.js";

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

const story: any = {
  page_summaries: Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    short_summary: "Scène calme.",
    beat_tag: "explore",
    must_include: ["HERO"]
  }))
};

describe("back cover summary", () => {
  it("validates word count and forbidden words", () => {
    const okText = Array.from({ length: 130 }, () => "calme").join(" ");
    expect(validateBackCoverSummary(okText).ok).toBe(true);
    const bad = "Ceci est un livre merveilleux";
    expect(validateBackCoverSummary(bad).ok).toBe(false);
  });

  it("enforces fixed sentence structure", async () => {
    const fakeLLM = {
      generate: async () =>
        JSON.stringify({
          s2: "Lina découvre la forêt avec douceur, portée par la musique, tandis que la peur des nouveaux lieux reste légère et invite à avancer sans brusquer le rythme avec des gestes calmes et un souffle apaisant.",
          s4: "Peu à peu, elle trouve ses repères, les doutes se calment, et le souffle de confiance s'installe, transformant la peur en présence apaisée et stable avec un élan serein et durable."
        })
    };
    const result = await generateBackCoverSummary({
      input: baseInput,
      story,
      llm: fakeLLM as any
    });
    expect(result.summary.startsWith("Dans un monde où chaque pas révèle une part de lumière,")).toBe(true);
    expect(result.summary).toContain(
      "Guidé(e) par ce qui compte vraiment, il/elle apprend que le courage ne fait pas de bruit."
    );
    expect(result.summary.endsWith("Et parfois, la plus grande aventure commence simplement par croire en soi.")).toBe(
      true
    );
    expect(result.summary.toLowerCase()).not.toContain("livre");
    expect(result.summary.toLowerCase()).not.toContain("histoire");
    expect((result.summary.match(/Lina/gi) ?? []).length).toBe(1);
    const wordCount = result.summary.match(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g)?.length ?? 0;
    expect(wordCount).toBeGreaterThanOrEqual(120);
    expect(wordCount).toBeLessThanOrEqual(170);
  });

  it("does not inject summary into cover prompt", () => {
    const cover = buildCoverPromptLockedV1({ input: baseInput, cover: "back" });
    expect(cover.prompt).not.toContain("Dans un monde où chaque pas révèle une part de lumière");
  });

  it("maps age ranges correctly", () => {
    expect(__test__buildBackCoverAgeLine(4)).toBe("Pensé pour les jeunes lecteurs de 3 à 5 ans.");
    expect(__test__buildBackCoverAgeLine(7)).toBe("Pensé pour les jeunes lecteurs de 6 à 9 ans.");
    expect(__test__buildBackCoverAgeLine(11)).toBe("Pensé pour les jeunes lecteurs de 10 à 12 ans.");
  });
});
