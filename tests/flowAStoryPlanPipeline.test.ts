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

function makeTypedPartialSegmentJson(startSpread: number, endSpread: number) {
  const scenes = [];
  const imageDirectives = [];
  for (let spread = startSpread; spread <= endSpread; spread += 1) {
    const beatTag =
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
    scenes.push({
      spread,
      beat_tag: beatTag,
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
    imageDirectives.push({
      spread,
      subject: `Alessandro au spread ${spread}`,
      setting: `Ocean calme ${spread}`,
      visible_action: `Alessandro avance au spread ${spread}`,
      visible_emotion: "souffle lent, regard stable",
      required_props: ["Alessandro", "Pikachu"],
      continuity: {
        hero_markers: "blue aura, spiral star",
        recurring_object: "repere marin"
      },
      composition: "medium framing",
      lighting: "soft ocean light",
      palette_words: ["blue", "teal", "silver"],
      avoid: ["castle", "church", "spaceship", "skyscraper", "office tower"]
    });
  }
  return JSON.stringify({
    type: "STORY_JSON_V3",
    scenes,
    image_directives: imageDirectives
  });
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
              "Alessandro voit la mer et suit la ligne claire des vagues avec attention. Lumi reste pres de lui pendant qu'il reprend doucement son souffle.",
              "Un detail simple l'aide a comprendre le passage juste devant eux. Il garde son repere dans la main et observe encore avant d'avancer.",
              "Le voyage commence sans bruit inutile, avec un mouvement prudent et concret. Alessandro ose un premier pas en gardant le cap.",
              "La scene reste courte mais deja lisible pour la suite. Rien n'est resolu, pourtant il sait ou poser son regard."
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

function makeShortSegmentJsonForTargets(startSpread: number, endSpread: number, targetSpreads: number[]) {
  const targetSet = new Set(targetSpreads);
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
        targetSet.has(spread)
          ? [
              `Alessandro ralentit au spread ${spread} et observe le passage devant lui. Lumi reste pres de lui pendant qu'il ecoute le lieu sans se brusquer.`,
              `Un detail concret apparait au bord du chemin, et Alessandro garde son souffle calme pour mieux comprendre quoi faire ensuite.`,
              `Le geste reste simple, prudent et lisible. Rien ne bouge trop vite, mais il continue quand meme.`,
              `La scene tient encore debout, meme si elle reste tres courte pour la suite.`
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

function makeLongSegmentJsonForTargets(startSpread: number, endSpread: number, targetSpreads: number[]) {
  const targetSet = new Set(targetSpreads);
  const longSentence =
    "Alessandro observe longuement le passage, detaille chaque planche, compte les noeuds, repere les cordes, ecoute le vent, rassure Lumi, ajuste son souffle et garde un geste prudent pour comprendre exactement comment avancer sans se precipiter.";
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
        targetSet.has(spread)
          ? [longSentence, longSentence, longSentence, longSentence]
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

function makePlanJsonWithDetailedSpreads(spreads: number[]) {
  const targetSet = new Set(spreads);
  const plan = JSON.parse(makePlanJson());
  return JSON.stringify({
    ...plan,
    scene_summaries: plan.scene_summaries.map((summary: any) =>
      targetSet.has(summary.spread)
        ? {
            ...summary,
            short_summary:
              "Alessandro observe le pont de corde, ecoute le passeur du rivage, garde Lumi tout pres de lui et repere trois planches sures avant d'avancer."
          }
        : summary
    )
  });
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
        spread: 11,
        beat_tag: "climax",
        blocks: [blockText(11, 1), blockText(11, 2), blockText(11, 3), blockText(11, 4)],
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
        spread: 11,
        beat_tag: "climax",
        blocks: [blockText(11, 1), blockText(11, 2), blockText(11, 3), blockText(11, 4)],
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

function makeShortSegmentJsonForEnding() {
  return JSON.stringify({
    scenes: [
      {
        spread: 9,
        beat_tag: "bond",
        blocks: [blockText(9, 1), blockText(9, 2), blockText(9, 3), blockText(9, 4)],
        secondary_echo: null
      },
      {
        spread: 10,
        beat_tag: "climax",
        blocks: [blockText(10, 1), blockText(10, 2), blockText(10, 3), blockText(10, 4)],
        secondary_echo: null
      },
      {
        spread: 11,
        beat_tag: "climax",
        blocks: ["Alessandro tremble.", "Lumi l'aide.", "Il avance encore."],
        secondary_echo: null
      },
      {
        spread: 12,
        beat_tag: "resolution",
        blocks: ["Le calme revient.", "L'aube s'ouvre.", "Une autre aube attend encore."],
        secondary_echo: null
      }
    ]
  });
}

function makeBoundaryRepairJsonForEnding() {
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
        spread: 11,
        beat_tag: "climax",
        blocks: [blockText(11, 1), blockText(11, 2), blockText(11, 3), blockText(11, 4)],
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

function makeBoundaryRepairJsonWithLooseMustInclude() {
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
        spread: 11,
        beat_tag: "climax",
        blocks: [blockText(11, 1), blockText(11, 2), blockText(11, 3), blockText(11, 4)],
        secondary_echo: null
      },
      {
        spread: 12,
        beat_tag: "resolution",
        blocks: [blockText(12, 1), blockText(12, 2), blockText(12, 3), "Une autre aube attend encore."],
        secondary_echo: null
      }
    ],
    scene_summaries: [
      { spread: 5, beat_tag: "challenge", short_summary: "Spread 5", must_include: ["HERO"] },
      { spread: 7, beat_tag: "challenge", short_summary: "Spread 7", must_include: ["HERO"] },
      { spread: 9, beat_tag: "bond", short_summary: "Spread 9", must_include: ["HERO", "INCLUSIVE_COMPAN"] },
      { spread: 11, beat_tag: "climax", short_summary: "Spread 11", must_include: ["HERO"] },
      { spread: 12, beat_tag: "resolution", short_summary: "Spread 12", must_include: ["FINAL_BADGE"] }
    ]
  });
}

function makeDensityRepairJson(spreads: number[]) {
  return JSON.stringify({
    scenes: spreads.map((spread) => ({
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
          ? [blockText(spread, 1), blockText(spread, 2), blockText(spread, 3), "Une autre aube attend encore."]
          : [blockText(spread, 1), blockText(spread, 2), blockText(spread, 3), blockText(spread, 4)],
      secondary_echo: null
    }))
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
        spread: 11,
        beat_tag: "climax",
        blocks: [blockText(11, 1), blockText(11, 2), blockText(11, 3)],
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

function makeBoundaryRepairJsonWithRegressedSevenAndTwelve() {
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
        blocks: [
          "Alessandro ralentit.",
          "Lumi lui montre un repere.",
          "Il repart avec prudence."
        ],
        secondary_echo: null
      },
      {
        spread: 9,
        beat_tag: "bond",
        blocks: [blockText(9, 1), blockText(9, 2), blockText(9, 3), blockText(9, 4)],
        secondary_echo: null
      },
      {
        spread: 11,
        beat_tag: "climax",
        blocks: [blockText(11, 1), blockText(11, 2), blockText(11, 3), blockText(11, 4)],
        secondary_echo: null
      },
      {
        spread: 12,
        beat_tag: "resolution",
        blocks: [
          "Le calme revient.",
          "Alessandro garde le repere.",
          "Une autre aube attend encore."
        ],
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

  it("turns far-out word count into a warning and repairs early spreads through density repair only", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeShortSegmentJson(1, 4, 1),
      makeSegmentJson(5, 8),
      makeSegmentJson(9, 12),
      makeDensityRepairJson([1]),
      makeBoundaryRepairJson()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });
    const warnings = getStoryWarnings(story);
    const spreadOne = story.scenes.find((scene) => scene.spread === 1);

    expect(spreadOne).toBeTruthy();
    expect(joinSceneBlocks(spreadOne!.blocks)).toContain("Au spread 1-1");
    expect(joinSceneBlocks(spreadOne!.blocks)).not.toContain("Alessandro voit la mer");
    expect(
      warnings.some(
        (warning) =>
          (warning.code === "WORD_RANGE_HARD" || warning.code === "WORD_RANGE_SOFT") &&
          warning.spread === 1
      )
    ).toBe(true);
  });

  it("routes ending spreads with storage hard-window issues through boundary repair", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeSegmentJson(1, 4),
      makeSegmentJson(5, 8),
      makeShortSegmentJsonForEnding(),
      makeDensityRepairJson([11, 12]),
      makeBoundaryRepairJsonForEnding()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });

    const spreadEleven = story.scenes.find((scene) => scene.spread === 11);
    const spreadTwelve = story.scenes.find((scene) => scene.spread === 12);

    expect(joinSceneBlocks(spreadEleven!.blocks)).toContain("Au spread 11-1");
    expect(joinSceneBlocks(spreadTwelve!.blocks)).toContain("Au spread 12-1");
  });

  it("uses density repair to expand under-dense spreads before boundary repair", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeShortSegmentJson(1, 4, 1),
      makeSegmentJson(5, 8),
      makeSegmentJson(9, 12),
      makeDensityRepairJson([1]),
      makeBoundaryRepairJson()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });

    const spreadOne = story.scenes.find((scene) => scene.spread === 1);

    expect(spreadOne).toBeTruthy();
    expect(spreadOne!.blocks.length).toBeGreaterThanOrEqual(4);
    expect(joinSceneBlocks(spreadOne!.blocks)).toContain("Au spread 1-1");
  });

  it("accepts a partial STORY_JSON_V3 payload for a write segment without requiring full-story fields", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeSegmentJson(1, 4),
      makeTypedPartialSegmentJson(5, 8),
      makeSegmentJson(9, 12),
      makeBoundaryRepairJson()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });

    expect(story.scenes).toHaveLength(12);
    expect(story.image_directives).toHaveLength(12);
    expect(story.scenes.find((scene) => scene.spread === 5)?.blocks.length).toBeGreaterThanOrEqual(3);
  });

  it("keeps density-repaired spreads when boundary repair would move them farther from target", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeSegmentJson(1, 4),
      makeShortSegmentJson(5, 8, 7),
      makeShortSegmentJson(9, 12, 12),
      makeDensityRepairJson([7, 12]),
      makeBoundaryRepairJsonWithRegressedSevenAndTwelve()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });

    const spreadSeven = story.scenes.find((scene) => scene.spread === 7);
    const spreadTwelve = story.scenes.find((scene) => scene.spread === 12);

    expect(joinSceneBlocks(spreadSeven!.blocks)).toContain("Au spread 7-1");
    expect(joinSceneBlocks(spreadSeven!.blocks)).not.toContain("Alessandro ralentit.");
    expect(joinSceneBlocks(spreadTwelve!.blocks)).toContain("Au spread 12-1");
    expect(joinSceneBlocks(spreadTwelve!.blocks)).not.toContain("Le calme revient.");
  });

  it("normalizes truncated must_include tokens inside repair scene summaries", async () => {
    const llm = buildSequentialLlm([
      makePlanJson(),
      makeSegmentJson(1, 4),
      makeSegmentJson(5, 8),
      makeSegmentJson(9, 12),
      makeBoundaryRepairJsonWithLooseMustInclude()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });

    expect(story.scenes).toHaveLength(12);
    expect(story.scene_summaries.find((summary) => summary.spread === 9)?.must_include).toContain("HERO");
  });

  it("stabilizes late under-dense spreads locally before final storage hard-fail", async () => {
    const llm = buildSequentialLlm([
      makePlanJsonWithDetailedSpreads([9, 10]),
      makeSegmentJson(1, 4),
      makeSegmentJson(5, 8),
      makeShortSegmentJsonForTargets(9, 12, [9, 10]),
      makeShortSegmentJsonForTargets(9, 10, [9, 10]),
      makeBoundaryRepairJson()
    ]);

    const story = await generateStory({
      generationInput: buildInput(),
      llm
    });

    const spreadTen = story.scenes.find((scene) => scene.spread === 10);

    expect(joinSceneBlocks(spreadTen!.blocks)).toContain("trois planches sures");
  });
});
