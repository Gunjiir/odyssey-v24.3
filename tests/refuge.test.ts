import { describe, expect, it } from "vitest";
import type { GenerationInputV1 } from "../src/domain/generation/generationInput.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";
import { enforceStoryEngineV2, getStrictOutline24 } from "../src/domain/generation/storyEngineV2.js";
import { generateCentralSymbol } from "../src/domain/story/centralSymbol.js";
import {
  countLiteralOccurrences,
  extractParentRefugeMetadataFromInput,
  extractParentRefugeMetadataFromParentOptions,
  pagesContainingLiteral,
  planRefugeInsertions
} from "../src/domain/story/refuge.js";
import { validateStory } from "../src/domain/story/qa/validators.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

function inputForAge(age: number): GenerationInputV1 {
  const mode = age <= 5 ? "COCON" : age <= 9 ? "ACTION" : "HEROIQUE";
  return {
    ...sampleGenerationInput,
    child: {
      ...sampleGenerationInput.child,
      age
    },
    aging: { mode },
    book: {
      ...sampleGenerationInput.book,
      totalPages: 24,
      climaxPagesCount: 2
    },
    story: {
      ...sampleGenerationInput.story,
      totalPages: 24
    },
    anchors: {
      comfortObject: { ...sampleGenerationInput.anchors.comfortObject },
      pet: { ...sampleGenerationInput.anchors.pet },
      parent: { ...sampleGenerationInput.anchors.parent }
    },
    inclusion: { ...sampleGenerationInput.inclusion },
    narrative: { ...sampleGenerationInput.narrative },
    passions: { ...sampleGenerationInput.passions },
    fear: { ...sampleGenerationInput.fear },
    symbolism: { ...sampleGenerationInput.symbolism },
    visual: { ...sampleGenerationInput.visual },
    languages: { ...sampleGenerationInput.languages },
    safety: { ...sampleGenerationInput.safety }
  };
}

function baseStory(): StoryOutput {
  const pages = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text: `Page ${idx + 1} starts with a short scene where the hero walks and observes.`,
    secondary_echo: null,
    beat_tag: "explore" as const
  }));
  const summaries = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    beat_tag: "explore" as const,
    short_summary: `Summary ${idx + 1}`,
    must_include: ["HERO"] as const
  }));
  return {
    type: "STORY_JSON",
    title: "Story",
    age_mode: "ACTION",
    universe_category: "FOREST",
    narrative_archetype: "tiny_explorer",
    hero: {
      name: "Lina",
      age: 8,
      gender: "F",
      avatar_description: "hero",
      aura_color: "blue",
      magic_symbol: "spiral_star"
    },
    book: {
      total_pages: 24,
      climax_pages_count: 2,
      pegi_level: 3
    },
    pages,
    climax_pages: [21, 22],
    final_badge: "brave_heart",
    closing_mantra: "closing",
    page_summaries: summaries,
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    }
  };
}

describe("refuge phrase integration", () => {
  it("sanitizes parent metadata from form options", () => {
    const parsed = extractParentRefugeMetadataFromParentOptions({
      schemaVersion: 1,
      form: {
        parentName: "  Marie\nDupont\t".padEnd(80, "x"),
        refugePhrase: { presetId: "custom", customText: "  Respire,\n puis avance\t" + "y".repeat(200) },
        languagePrimary: "fr"
      }
    });
    expect(parsed.displayName).toBeTruthy();
    expect(parsed.displayName!.length).toBeLessThanOrEqual(40);
    expect(parsed.displayName).not.toContain("\n");
    expect(parsed.refugePhrase).toBeTruthy();
    expect(parsed.refugePhrase!.length).toBeLessThanOrEqual(121);
    expect(parsed.refugePhrase).not.toContain("\n");
  });

  it("enforces refuge mention caps and segment placement when phrase is provided", () => {
    const input = inputForAge(9);
    input.anchors.parent = {
      name: "Samira",
      phraseRefuge: "Respire, puis avance"
    };
    const story = enforceStoryEngineV2(baseStory(), input);
    const refuge = extractParentRefugeMetadataFromInput(input);
    const symbol = generateCentralSymbol({
      universeId: input.narrative.universeCategory,
      challengeId: input.fear.toSolve,
      passions: [input.passions.p1, input.passions.p2],
      age: input.child.age,
      locale: input.languages.primary
    });
    const outline = getStrictOutline24(input.book.climaxPagesCount, symbol);
    const plan = planRefugeInsertions(outline);

    const validation = validateStory(story, {
      age: input.child.age,
      locale: input.languages.primary,
      symbolName: symbol.symbolName,
      refugePhrase: refuge.refugePhrase,
      parentName: refuge.displayName,
      refugePlanPages: plan.pages
    });
    const refugeIssues = validation.issues.filter((issue) =>
      issue.code.startsWith("REFUGE_") || issue.code === "PARENT_NAME_OVERUSED"
    );
    expect(refugeIssues).toEqual([]);

    const joined = story.pages.map((page) => page.text).join(" ");
    const phraseCount = countLiteralOccurrences(joined, refuge.refugePhrase ?? "");
    const nameCount = countLiteralOccurrences(joined, refuge.displayName ?? "");
    const pages = pagesContainingLiteral(story.pages, refuge.refugePhrase ?? "");

    expect(phraseCount).toBeLessThanOrEqual(3);
    expect(nameCount).toBeLessThanOrEqual(2);
    for (let index = 1; index < pages.length; index += 1) {
      expect(pages[index]).toBeGreaterThan(pages[index - 1] + 1);
    }
    expect(pages.some((page) => page >= 13 && page <= 16)).toBe(true);
    expect(pages.some((page) => page >= 17 && page <= 18)).toBe(true);
    expect(pages.some((page) => page >= 23 && page <= 24)).toBe(true);
  });

  it("keeps pipeline unchanged when refuge phrase is absent", () => {
    const input = inputForAge(9);
    input.anchors.parent = { name: "", phraseRefuge: null };
    const story = enforceStoryEngineV2(baseStory(), input);
    const symbol = generateCentralSymbol({
      universeId: input.narrative.universeCategory,
      challengeId: input.fear.toSolve,
      passions: [input.passions.p1, input.passions.p2],
      age: input.child.age,
      locale: input.languages.primary
    });
    const validation = validateStory(story, {
      age: input.child.age,
      locale: input.languages.primary,
      symbolName: symbol.symbolName
    });
    expect(validation.ok).toBe(true);
    const text = story.pages.map((page) => page.text).join(" ").toLowerCase();
    expect(text).not.toContain("point d'appui");
    expect(text).not.toContain("steady foothold");
  });

  it("plans deterministic insertion pages in SIM context", () => {
    const symbol = generateCentralSymbol({
      universeId: "FOREST",
      challengeId: "darkness",
      age: 9,
      locale: "fr"
    });
    const outline = getStrictOutline24(2, symbol);
    const a = planRefugeInsertions(outline);
    const b = planRefugeInsertions(outline);
    const fallback = planRefugeInsertions(null);

    expect(a.pages).toEqual(b.pages);
    expect(a.pages).toEqual([a.failurePage, a.decisionPage, a.resolutionPage]);
    expect(fallback.pages).toEqual([14, 18, 24]);
  });
});
