import { describe, expect, it } from "vitest";
import type { LLMProvider } from "../src/providers/llm.js";
import {
  generateStory,
  getStoryWarnings
} from "../src/domain/generation/flowA_story.js";
import { joinSceneBlocks } from "../src/domain/generation/storyOutput.schema.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

function buildInput() {
  return {
    ...sampleGenerationInput,
    child: {
      ...sampleGenerationInput.child,
      age: 5,
      name: "Alessandro"
    },
    aging: { mode: "COCON" as const },
    book: {
      ...sampleGenerationInput.book,
      totalPages: 12,
      climaxPagesCount: 2
    },
    story: {
      ...sampleGenerationInput.story,
      totalPages: 12
    }
  };
}

function blockText(spread: number, block: number) {
  return `Au spread ${spread}-${block}, Alessandro observe le courant, serre son repere, ecoute Lumi et comprend un detail concret du passage. Il choisit un geste simple, garde son souffle regulier et avance avec plus d'attention vers ce qui suit.`;
}

function makePlanJson() {
  const beatForSpread = (spread: number) =>
    spread === 1
      ? "intro"
      : spread <= 4
      ? "explore"
      : spread <= 7
      ? "challenge"
      : spread <= 9
      ? "bond"
      : spread <= 11
      ? "climax"
      : "resolution";

  return JSON.stringify({
    type: "PLAN_JSON",
    title: "Sous l'horizon calme",
    climax_spreads: [10, 11],
    final_badge: "brave_heart",
    closing_mantra: "Un pas, puis un autre.",
    scene_summaries: Array.from({ length: 12 }, (_, index) => ({
      spread: index + 1,
      beat_tag: beatForSpread(index + 1),
      short_summary: `Spread ${index + 1}`,
      must_include: index === 11 ? ["HERO", "FINAL_BADGE"] : ["HERO"],
      target_word_range: { min: 110, max: 150 }
    }))
  });
}

function makeSegmentJson(startSpread: number, endSpread: number) {
  const scenes = [];
  for (let spread = startSpread; spread <= endSpread; spread += 1) {
    scenes.push({
      spread,
      beat_tag:
        spread === 1
          ? "intro"
          : spread <= 4
          ? "explore"
          : spread <= 7
          ? "challenge"
          : spread <= 9
          ? "bond"
          : spread <= 11
          ? "climax"
          : "resolution",
      blocks:
        spread === 12
          ? [
              blockText(spread, 1),
              blockText(spread, 2),
              blockText(spread, 3),
              "Une autre aube attend encore."
            ]
          : [blockText(spread, 1), blockText(spread, 2), blockText(spread, 3), blockText(spread, 4)],
      secondary_echo: null
    });
  }
  return JSON.stringify({ scenes });
}

function makeShortSegmentJson(startSpread: number, endSpread: number, targetSpread: number) {
  const scenes = [];
  for (let spread = startSpread; spread <= endSpread; spread += 1) {
    scenes.push({
      spread,
      beat_tag:
        spread === 1
          ? "intro"
          : spread <= 4
          ? "explore"
          : spread <= 7
          ? "challenge"
          : spread <= 9
          ? "bond"
          : spread <= 11
          ? "climax"
          : "resolution",
      blocks:
        spread === targetSpread
          ? [
              "Alessandro voit la mer.",
              "Lumi reste pres de lui.",
              "Le voyage commence."
            ]
          : spread === 12
          ? [
              blockText(spread, 1),
              blockText(spread, 2),
              blockText(spread, 3),
              "Une autre aube attend encore."
            ]
          : [blockText(spread, 1), blockText(spread, 2), blockText(spread, 3), blockText(spread, 4)],
      secondary_echo: null
    });
  }
  return JSON.stringify({ scenes });
}

function makeBoundaryRepairJson() {
  return JSON.stringify({
    scenes: [
      {
        spread: 5,
        beat_tag: "challenge",
        blocks: [blockText(5, 1), blockText(5, 2), blockText(5, 3), blockText(5, 4)],
        secondary_echo: null
      },
      {
        spread: 7,
        beat_tag: "challenge",
        blocks: [blockText(7, 1), blockText(7, 2), blockText(7, 3), blockText(7, 4)],
        secondary_echo: null
      },
      {
        spread: 9,
        beat_tag: "bond",
        blocks: [blockText(9, 1), blockText(9, 2), blockText(9, 3), blockText(9, 4)],
        secondary_echo: null
      },
      {
        spread: 12,
        beat_tag: "resolution",
        blocks: [blockText(12, 1), blockText(12, 2), blockText(12, 3), "Une autre aube attend encore."],
        secondary_echo: null
      }
    ]
  });
}

function makeBoundaryRepairJsonWithSpreadOne() {
  return JSON.stringify({
    scenes: [
      {
        spread: 1,
        beat_tag: "intro",
        blocks: [blockText(1, 1), blockText(1, 2), blockText(1, 3), blockText(1, 4)],
        secondary_echo: null
      },
      {
        spread: 5,
        beat_tag: "challenge",
        blocks: [blockText(5, 1), blockText(5, 2), blockText(5, 3), blockText(5, 4)],
        secondary_echo: null
      },
      {
        spread: 7,
        beat_tag: "challenge",
        blocks: [blockText(7, 1), blockText(7, 2), blockText(7, 3), blockText(7, 4)],
        secondary_echo: null
      },
      {
        spread: 9,
        beat_tag: "bond",
        blocks: [blockText(9, 1), blockText(9, 2), blockText(9, 3), blockText(9, 4)],
        secondary_echo: null
      },
      {
        spread: 12,
        beat_tag: "resolution",
        blocks: [blockText(12, 1), blockText(12, 2), blockText(12, 3), "Une autre aube attend encore."],
        secondary_echo: null
      }
    ]
  });
}

function makeShortBoundaryRepairJson() {
  return JSON.stringify({
    scenes: [
      {
        spread: 5,
        beat_tag: "challenge",
        blocks: [blockText(5, 1), blockText(5, 2), blockText(5, 3)],
        secondary_echo: null
      },
      {
        spread: 9,
        beat_tag: "bond",
        blocks: [blockText(9, 1), blockText(9, 2), blockText(9, 3)],
        secondary_echo: null
      },
      {
        spread: 7,
        beat_tag: "challenge",
        blocks: [blockText(7, 1), blockText(7, 2), blockText(7, 3)],
        secondary_echo: null
      },
      {
        spread: 12,
        beat_tag: "resolution",
        blocks: [blockText(12, 1), blockText(12, 2), blockText(12, 3), "Une autre aube attend encore."],
        secondary_echo: null
      }
    ]
  });
}

function buildSequentialLlm(outputs: string[]): LLMProvider {
  return {
    async generate() {
      const next = outputs.shift();
      if (!next) throw new Error("No more mock outputs");
      return next;
    }
  };
}

describe("flowA story plan pipeline", () => {
  it("produces 12 spreads with 3..6 blocks each using plan + 3 writes", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeSegmentJson(1, 4),
      makeSegmentJson(5, 8),
      makeSegmentJson(9, 12),
      makeBoundaryRepairJson()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });

    expect(story.type).toBe("STORY_JSON_V3");
    expect(story.scenes).toHaveLength(12);
    expect(story.scene_summaries).toHaveLength(12);
    expect(story.pages).toHaveLength(12);
    expect(story.scenes.every((scene) => scene.blocks.length >= 3 && scene.blocks.length <= 6)).toBe(true);
  });

  it("does not inject local prose filler during sanitize/split", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeSegmentJson(1, 4).replace(blockText(1, 1), `  ${blockText(1, 1)}  `),
      makeSegmentJson(5, 8),
      makeSegmentJson(9, 12),
      makeBoundaryRepairJson()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });
    const spreadOneText = story.pages[0]?.text ?? "";

    expect(spreadOneText).not.toMatch(/repere discret|pas suivant devient plus lisible|en memoire pour mieux comprendre la suite/i);
    expect(spreadOneText).not.toContain("  ");
  });

  it("keeps soft issues as warnings instead of blocking the story", async () => {
    const weakPlan = JSON.stringify({
      ...JSON.parse(makePlanJson()),
      scene_summaries: JSON.parse(makePlanJson()).scene_summaries.map((summary: any) =>
        summary.spread === 5
          ? {
              ...summary,
              short_summary: "Spread 5 avec Pirates et Pirates encore."
            }
          : summary
      )
    });
    const llm = buildSequentialLlm([
      weakPlan,
      makeSegmentJson(1, 4),
      makeSegmentJson(5, 8),
      makeSegmentJson(9, 12),
      makeBoundaryRepairJson()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });
    const warnings = getStoryWarnings(story);

    expect(story.scenes).toHaveLength(12);
    expect(Array.isArray(warnings)).toBe(true);
  });

  it("keeps the original spread when boundary repair returns a shorter rewrite", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeSegmentJson(1, 4),
      makeSegmentJson(5, 8),
      makeSegmentJson(9, 12),
      makeShortBoundaryRepairJson()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });

    const spreadFive = story.scenes.find((scene) => scene.spread === 5);
    const joinedSpreadFive = joinSceneBlocks(spreadFive!.blocks);
    expect(spreadFive).toBeTruthy();
    expect(spreadFive!.blocks).toHaveLength(4);
    expect(joinedSpreadFive).toContain("Au spread 5-1");
    expect(joinedSpreadFive).not.toContain("garde Pikachu contre lui");
  });

  it("turns far-out word count into a warning and lets boundary repair fix the spread", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeShortSegmentJson(1, 4, 1),
      makeSegmentJson(5, 8),
      makeSegmentJson(9, 12),
      makeBoundaryRepairJsonWithSpreadOne()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });
    const warnings = getStoryWarnings(story);
    const spreadOne = story.scenes.find((scene) => scene.spread === 1);

    expect(spreadOne).toBeTruthy();
    expect(joinSceneBlocks(spreadOne!.blocks)).toContain("Au spread 1-1");
    expect(warnings.some((warning) => warning.code === "WORD_RANGE_HARD" && warning.spread === 1)).toBe(true);
  });
});
