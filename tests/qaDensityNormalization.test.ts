import { describe, expect, it } from "vitest";
import { createStoryOutputSchema } from "../src/domain/generation/storyOutput.schema.js";
import { normalizePassions } from "../src/domain/story/motifs/normalize.js";
import { applyDeterministicFallbackPatches } from "../src/domain/story/qa/fallbackPatch.js";
import { localValidateStory, reportToQaIssues } from "../src/domain/story/qa/localValidate.js";
import { runNarrativeQaLoop } from "../src/domain/story/qa/loop.js";
import { generateCentralSymbol } from "../src/domain/story/centralSymbol.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

function denseBlock(spread: number, block: number): string {
  return `Sur le sentier ${spread}-${block}, Lina observe la lueur entre les feuilles, touche une pierre tiede et ecoute le vent dans les branches. Elle ajuste son souffle, comprend un detail utile du decor, puis avance avec une attention plus nette vers la suite.`;
}

function buildStory() {
  return createStoryOutputSchema({
    totalSpreads: 12,
    physicalPages: 24,
    climaxSpreadsCount: 2
  }).parse({
    type: "STORY_JSON_V3",
    title: "Sous la lisiere claire",
    age_mode: "ACTION",
    universe_category: "FOREST",
    narrative_archetype: "tiny_explorer",
    hero: {
      name: "Lina",
      age: 7,
      gender: "F",
      avatar_description: "hero",
      aura_color: "blue",
      magic_symbol: "spiral_star"
    },
    book: {
      total_spreads: 12,
      physical_pages: 24,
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
      blocks: Array.from({ length: index < 3 || index >= 9 ? 4 : 3 }, (_, blockIndex) =>
        denseBlock(index + 1, blockIndex + 1)
      ),
      secondary_echo: null
    })),
    climax_spreads: [10, 11],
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
  });
}

describe("qa density normalization", () => {
  it("maps local density issues to the correct under/over QA codes", () => {
    const story = buildStory();
    const custom = {
      ...story,
      pages: story.pages.map((page) => {
        if (page.page === 4) return { ...page, text: "Texte tres court." };
        if (page.page === 5) return { ...page, text: Array.from({ length: 260 }, () => "mot").join(" ") + "." };
        if (page.page === 6) return { ...page, text: "Encore trop court." };
        return page;
      })
    };

    const report = localValidateStory({ story: custom, generationInput: sampleGenerationInput });
    const qaIssues = reportToQaIssues(report, { includeWarnings: true });

    expect(qaIssues.find((issue) => issue.page === 4 && issue.code === "WORD_UNDER_MIN")).toBeTruthy();
    expect(qaIssues.find((issue) => issue.page === 5 && issue.code === "WORD_OVER_MAX")).toBeTruthy();
    expect(qaIssues.find((issue) => issue.page === 4 && issue.code === "WORD_OVER_MAX")).toBeFalsy();
  });

  it("keeps unrelated pages untouched during final word-range normalization", () => {
    const story = buildStory();
    const page4Before = story.pages.find((page) => page.page === 4)!.text;

    const patched = applyDeterministicFallbackPatches({
      story,
      generationInput: sampleGenerationInput,
      issues: [
        {
          page: 12,
          code: "ENDING_SUBTLE_OPENING_MISSING",
          message: "ending too closed"
        }
      ]
    });

    expect(patched.story.pages.find((page) => page.page === 4)!.text).toBe(page4Before);
    expect(
      patched.story.pages.find((page) => page.page === 12)!.text.toLowerCase()
    ).toContain("une autre aube laisse encore quelque chose a apprendre");
  });

  it("uses the V3 floor in the final QA pass for under-min pages and ending opening", async () => {
    const story = buildStory();
    const custom = {
      ...story,
      pages: story.pages.map((page) => {
        if ([4, 5, 6, 7, 8].includes(page.page)) {
          return { ...page, text: "Lina avance, puis regarde autour d'elle." };
        }
        if (page.page === 12) {
          return { ...page, text: "Lina rentre chez elle avec un sourire calme." };
        }
        return page;
      })
    };

    const result = await runNarrativeQaLoop({
      story: custom,
      generationInput: sampleGenerationInput,
      mode: "sim"
    });

    expect(result.metrics.pagesEdited).toEqual(expect.arrayContaining([4, 5, 6, 7, 8, 12]));
  });

  it("rebalances symbol mentions and removes synthetic ending filler", () => {
    const story = buildStory();
    const symbol = generateCentralSymbol({
      universeId: sampleGenerationInput.narrative.universeCategory,
      challengeId: sampleGenerationInput.fear.toSolve,
      passions: [sampleGenerationInput.passions.p1, sampleGenerationInput.passions.p2],
      age: sampleGenerationInput.child.age,
      locale: sampleGenerationInput.languages.primary
    });
    const directionSymbol = String(symbol.directionSymbol ?? symbol.symbolName).trim();
    const obstacleSymbol = String(symbol.obstacleSymbol ?? symbol.symbolName).trim();
    const broken = {
      ...story,
      pages: story.pages.map((page) => {
        if (page.page === 4) {
          return { ...page, text: `${directionSymbol} apparait comme un repere discret. ${page.text}` };
        }
        if (page.page === 5) {
          return {
            ...page,
            text: `${obstacleSymbol} revient comme un obstacle discret. ${directionSymbol} guide encore le pas. ${page.text}`
          };
        }
        if (page.page === 9) {
          return { ...page, text: "Lina avance, observe et choisit un geste simple." };
        }
        if (page.page === 12) {
          return {
            ...page,
            text: "En echo final, comme une braise qui tient reste en filigrane. En echo final, comme une braise qui tient reste en filigrane."
          };
        }
        return page;
      })
    };

    const patched = applyDeterministicFallbackPatches({
      story: broken,
      generationInput: sampleGenerationInput,
      issues: [
        { page: 5, code: "SYMBOL_CONSECUTIVE", message: "symbol consecutive" },
        { page: 9, code: "SYMBOL_LOW_OCCURRENCE", message: "symbol low occurrence" },
        { page: 12, code: "ENDING_SUBTLE_OPENING_MISSING", message: "ending too closed" }
      ]
    });

    const page5 = patched.story.pages.find((page) => page.page === 5)!;
    const page9 = patched.story.pages.find((page) => page.page === 9)!;
    const page12 = patched.story.pages.find((page) => page.page === 12)!;
    expect(page5.text.toLowerCase()).not.toContain(directionSymbol.toLowerCase());
    expect(page9.text.toLowerCase()).toContain(directionSymbol.toLowerCase());
    expect(page12.text.toLowerCase()).toContain("une autre aube laisse encore quelque chose a apprendre");
    expect(page12.text.toLowerCase()).not.toContain("en echo final, comme une braise qui tient reste en filigrane");

    const report = localValidateStory({ story: patched.story, generationInput: sampleGenerationInput });
    const qaIssues = reportToQaIssues(report, { includeWarnings: true });
    expect(qaIssues.find((issue) => issue.page === 5 && issue.code === "SYMBOL_CONSECUTIVE")).toBeFalsy();
    expect(qaIssues.find((issue) => issue.page === 12 && issue.code === "ENDING_SUBTLE_OPENING_MISSING")).toBeFalsy();
  });

  it("last-mile QA resolves symbol distribution and ending echo issues", async () => {
    const story = buildStory();
    const symbol = generateCentralSymbol({
      universeId: sampleGenerationInput.narrative.universeCategory,
      challengeId: sampleGenerationInput.fear.toSolve,
      passions: [sampleGenerationInput.passions.p1, sampleGenerationInput.passions.p2],
      age: sampleGenerationInput.child.age,
      locale: sampleGenerationInput.languages.primary
    });
    const directionSymbol = String(symbol.directionSymbol ?? symbol.symbolName).trim();
    const broken = {
      ...story,
      pages: story.pages.map((page) => {
        if (page.page === 4) {
          return { ...page, text: `${directionSymbol} apparait comme un repere discret. ${page.text}` };
        }
        if (page.page === 5) {
          return { ...page, text: `${directionSymbol} guide encore le pas. ${page.text}` };
        }
        if (page.page === 9) {
          return { ...page, text: "Lina avance, observe et choisit un geste simple pour continuer." };
        }
        if (page.page === 12) {
          return {
            ...page,
            text: "En echo final, comme une braise qui tient reste en filigrane. L'enfant rentre chez lui avec un sourire calme."
          };
        }
        return page;
      })
    };

    const result = await runNarrativeQaLoop({
      story: broken,
      generationInput: sampleGenerationInput,
      mode: "sim"
    });

    const remaining = result.finalValidation.issues.map((issue) => `${issue.code}@${issue.page}`);
    expect(remaining).not.toContain("SYMBOL_CONSECUTIVE@5");
    expect(remaining).not.toContain("SYMBOL_LOW_OCCURRENCE@9");
    expect(remaining).not.toContain("SYMBOL_ENDING_ECHO_MISSING@12");
    expect(remaining).not.toContain("ENDING_SUBTLE_OPENING_MISSING@12");
  });

  it("last-mile QA restores anchor italics and under-min page even with mixed issues", async () => {
    const story = buildStory();
    const broken = {
      ...story,
      pages: story.pages.map((page) => {
        if (page.page === 8 || page.page === 10) {
          return { ...page, text: page.text.replace(/\*([^*\n]+)\*/g, "$1") };
        }
        if (page.page === 11) {
          return { ...page, text: "Lina avance et observe la clairiere." };
        }
        return page;
      })
    };

    const result = await runNarrativeQaLoop({
      story: broken,
      generationInput: sampleGenerationInput,
      mode: "sim"
    });

    const remaining = result.finalValidation.issues.map((issue) => `${issue.code}@${issue.page}`);
    expect(remaining).not.toContain("WORD_UNDER_MIN@11");
    expect(remaining).not.toContain("ANCHOR_ITALICS_COUNT_INVALID@8");
    expect(remaining).not.toContain("ANCHOR_ITALICS_COUNT_INVALID@10");
  });

  it("last-mile QA caps passion labels and restores distinct universe cues", async () => {
    const story = buildStory();
    const passionLabel =
      normalizePassions(
        [sampleGenerationInput.passions.p1, sampleGenerationInput.passions.p2],
        sampleGenerationInput.languages.primary
      )[0]?.label ?? "musique";
    const broken = {
      ...story,
      pages: story.pages.map((page) => {
        const generic =
          "Lina avance avec Orel dans un lieu vaste et silencieux. Elle observe un detail utile, ajuste son souffle et choisit un geste concret pour continuer sans brusquer la scene.";
        if (page.page === 1) return { ...page, text: `${generic} ${passionLabel}.` };
        if (page.page === 6) return { ...page, text: `${generic} ${passionLabel}.` };
        if (page.page === 8 || page.page === 10) return { ...page, text: generic };
        if (page.page === 12) return { ...page, text: `${passionLabel}. ${passionLabel}. ${generic}` };
        return { ...page, text: generic };
      })
    };

    const initialIssues = reportToQaIssues(
      localValidateStory({ story: broken, generationInput: sampleGenerationInput }),
      { includeWarnings: true }
    ).map((issue) => `${issue.code}@${issue.page}`);
    expect(initialIssues).toContain("PASSION_LABEL_OVERUSED@12");
    expect(initialIssues).toContain("UNIVERSE_COHESION_WEAK@8");

    const result = await runNarrativeQaLoop({
      story: broken,
      generationInput: sampleGenerationInput,
      mode: "sim"
    });

    const remaining = result.finalValidation.issues.map((issue) => `${issue.code}@${issue.page}`);
    expect(remaining).not.toContain("PASSION_LABEL_OVERUSED@12");
    expect(remaining).not.toContain("UNIVERSE_COHESION_WEAK@8");
    expect(remaining).not.toContain("UNIVERSE_COHESION_WEAK@10");
  });

  it("last-mile QA re-densifies pages changed by universe cue repair", async () => {
    const story = buildStory();
    const broken = {
      ...story,
      pages: story.pages.map((page) => {
        if (page.page === 7 || page.page === 8) {
          return {
            ...page,
            text: "Lina avance dans un lieu vaste, observe un detail utile et choisit un geste simple pour continuer."
          };
        }
        if (page.page === 10 || page.page === 11) {
          return { ...page, text: "Lina observe, souffle, puis avance." };
        }
        return {
          ...page,
          text: "Lina avance dans un lieu vaste, observe un detail utile et choisit un geste simple pour continuer."
        };
      })
    };

    const result = await runNarrativeQaLoop({
      story: broken,
      generationInput: sampleGenerationInput,
      mode: "sim"
    });

    const remaining = result.finalValidation.issues.map((issue) => `${issue.code}@${issue.page}`);
    expect(remaining).not.toContain("UNIVERSE_COHESION_WEAK@7");
    expect(remaining).not.toContain("UNIVERSE_COHESION_WEAK@8");
    expect(remaining).not.toContain("WORD_UNDER_MIN@10");
    expect(remaining).not.toContain("WORD_UNDER_MIN@11");
  });

  it("last-mile QA injects archetype decision action on the decision page", async () => {
    const story = buildStory();
    const broken = {
      ...story,
      pages: story.pages.map((page) => {
        if (page.page === 9) {
          return {
            ...page,
            text: "Lina avance dans le bateau, observe autour d'elle et reste prudente face aux ombres."
          };
        }
        if (page.page === 10) {
          return {
            ...page,
            text: "Lina continue dans le couloir humide, regarde le decor et garde un souffle regulier."
          };
        }
        return page;
      })
    };

    const result = await runNarrativeQaLoop({
      story: broken,
      generationInput: sampleGenerationInput,
      mode: "sim"
    });

    const remaining = result.finalValidation.issues.map((issue) => `${issue.code}@${issue.page}`);
    expect(remaining).not.toContain("ARCHETYPE_BEHAVIOR_GENERIC@9");
  });

  it("accepts natural explorer motion verbs in the decision window", async () => {
    const story = buildStory();
    const broken = {
      ...story,
      pages: story.pages.map((page) => {
        if (page.page === 9) {
          return {
            ...page,
            text: "Lina nage contre le courant, se rapproche de la sortie et garde son cap."
          };
        }
        if (page.page === 10) {
          return {
            ...page,
            text: "Lina remonte le courant avec Lumi et poursuit sa route sans reculer."
          };
        }
        return page;
      })
    };

    const result = await runNarrativeQaLoop({
      story: broken,
      generationInput: sampleGenerationInput,
      mode: "sim"
    });

    const remaining = result.finalValidation.issues.map((issue) => `${issue.code}@${issue.page}`);
    expect(remaining).not.toContain("ARCHETYPE_BEHAVIOR_GENERIC@9");
  });

  it("last-mile QA can iterate universe repair until 7/8 and 11 stabilize", async () => {
    const coconInput = {
      ...sampleGenerationInput,
      child: { ...sampleGenerationInput.child, age: 5 },
      aging: { mode: "COCON" as const },
      narrative: {
        ...sampleGenerationInput.narrative,
        universeCategory: "OCEAN",
        archetype: "tiny_explorer"
      },
      book: { ...sampleGenerationInput.book, totalPages: 12, climaxPagesCount: 2 },
      story: { ...sampleGenerationInput.story, totalPages: 12 }
    };
    const story = buildStory();
    const broken = {
      ...story,
      age_mode: "COCON" as const,
      universe_category: "OCEAN",
      pages: story.pages.map((page) => {
        if (page.page === 7 || page.page === 8) {
          return { ...page, text: "Lina avance dans l'eau sombre et cherche un appui pour continuer." };
        }
        if (page.page === 11) {
          return { ...page, text: "Lina regarde l'eau et reprend souffle." };
        }
        return { ...page, text: "Lina avance dans l'eau sombre et cherche un appui pour continuer." };
      })
    };

    const result = await runNarrativeQaLoop({
      story: broken,
      generationInput: coconInput,
      mode: "sim"
    });

    const remaining = result.finalValidation.issues.map((issue) => `${issue.code}@${issue.page}`);
    expect(remaining).not.toContain("UNIVERSE_COHESION_WEAK@7");
    expect(remaining).not.toContain("UNIVERSE_COHESION_WEAK@8");
    expect(remaining).not.toContain("WORD_UNDER_MIN@11");
  });

  it("runs a final density sweep after later QA passes", async () => {
    const coconInput = {
      ...sampleGenerationInput,
      child: { ...sampleGenerationInput.child, age: 5 },
      aging: { mode: "COCON" as const },
      narrative: {
        ...sampleGenerationInput.narrative,
        universeCategory: "OCEAN",
        archetype: "tiny_explorer"
      },
      book: { ...sampleGenerationInput.book, totalPages: 12, climaxPagesCount: 2 },
      story: { ...sampleGenerationInput.story, totalPages: 12 }
    };
    const story = buildStory();
    const broken = {
      ...story,
      age_mode: "COCON" as const,
      universe_category: "OCEAN",
      pages: story.pages.map((page) => {
        if (page.page === 10) {
          return {
            ...page,
            text: "Lina sort de l'eau, remercie son ami, puis garde un souffle calme avant d'avancer."
          };
        }
        if (page.page === 11) {
          return {
            ...page,
            text: "Lina rentre chez elle avec un coeur plus solide."
          };
        }
        if (page.page === 12) {
          return {
            ...page,
            text: "Lina regarde l'horizon et sent qu'un autre matin peut encore lui apprendre quelque chose."
          };
        }
        return page;
      })
    };

    const result = await runNarrativeQaLoop({
      story: broken,
      generationInput: coconInput,
      mode: "sim"
    });

    const remaining = result.finalValidation.issues.map((issue) => `${issue.code}@${issue.page}`);
    expect(remaining).not.toContain("WORD_UNDER_MIN@11");
  });
});
