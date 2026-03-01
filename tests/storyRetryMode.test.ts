import { describe, expect, it } from "vitest";
import {
  canContinueFreshRetry,
  collectRepairTargetSpreads,
  compactPageList,
  mergeRepairCandidatePreservingHealthySpreads,
  shouldAllowStageCall,
  shouldUseSingleCallRetry
} from "../src/domain/generation/flowA_story.js";
import { joinSceneBlocks, syncCompatTextIntoScenes, withCompatMirrorsV3 } from "../src/domain/generation/storyOutput.schema.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";

describe("story retry mode", () => {
  function buildStory(): StoryOutput {
    const scenes = Array.from({ length: 12 }, (_, index) => ({
      spread: index + 1,
      beat_tag: index === 0 ? "intro" : index >= 11 ? "resolution" : "explore",
      blocks: [
        `Bloc ${index + 1}-1 avec assez de matiere pour garder une vraie densite narrative sur le spread.`,
        `Bloc ${index + 1}-2 avec un geste concret et un detail sensoriel bien lisible pour la suite.`,
        `Bloc ${index + 1}-3 avec une action claire qui garde le rythme du recit sur ce spread.`
      ],
      secondary_echo: null
    }));
    return withCompatMirrorsV3({
      type: "STORY_JSON_V3",
      title: "Test",
      age_mode: "COCON",
      universe_category: "OCEAN",
      narrative_archetype: "tiny_explorer",
      hero: {
        name: "Alessandro",
        age: 5,
        gender: "M",
        avatar_description: "hero",
        aura_color: "blue",
        magic_symbol: "spiral_star"
      },
      book: { total_spreads: 12, physical_pages: 24, pegi_level: 3 },
      scenes,
      climax_spreads: [10, 11],
      final_badge: "badge",
      closing_mantra: "mantra",
      scene_summaries: scenes.map((scene) => ({
        spread: scene.spread,
        beat_tag: scene.beat_tag,
        short_summary: `Spread ${scene.spread}`,
        must_include: ["HERO"]
      })),
      safety: { content_filter_strict: true, hallucination_guard: true, notes: "ok" }
    });
  }

  it("compacts long page lists in retry notes", () => {
    expect(compactPageList([1, 2, 3, 4, 5, 6, 7, 8])).toBe("1, 2, 3, 4, 5, 6, +2 autres");
  });

  it("keeps multi-call on first attempt", () => {
    expect(
      shouldUseSingleCallRetry(
        0,
        "STORY_ENGINE_V2_RETRY: Pages under minimum density (1, 2, 3).",
        true
      )
    ).toBe(false);
  });

  it("switches retry attempts to single-call for density retries", () => {
    expect(
      shouldUseSingleCallRetry(
        1,
        "STORY_ENGINE_V2_RETRY: Pages under minimum density (1, 2, 3, 4, 5, 6, +6 autres).",
        true
      )
    ).toBe(true);
  });

  it("does not allow a fresh retry once a successful candidate already exists", () => {
    expect(canContinueFreshRetry(0, 1, true)).toBe(false);
    expect(canContinueFreshRetry(1, 1, true)).toBe(false);
  });

  it("still allows one fresh retry before any successful candidate exists", () => {
    expect(canContinueFreshRetry(0, 1, false)).toBe(true);
    expect(canContinueFreshRetry(1, 1, false)).toBe(false);
  });

  it("enforces a single draft/part2/repair flow per run", () => {
    const counts = { draft: 0, part2: 0, repair: 0 } as const;
    expect(shouldAllowStageCall("draft", counts)).toBe(true);
    expect(shouldAllowStageCall("part2", counts)).toBe(true);
    expect(shouldAllowStageCall("repair", counts)).toBe(true);
    expect(shouldAllowStageCall("draft", { draft: 1, part2: 0, repair: 0 })).toBe(false);
    expect(shouldAllowStageCall("part2", { draft: 1, part2: 1, repair: 0 })).toBe(false);
    expect(shouldAllowStageCall("repair", { draft: 1, part2: 1, repair: 1 })).toBe(false);
  });

  it("targets only failing spreads for repair guidance", () => {
    const targetSpreads = collectRepairTargetSpreads({
      candidate: buildStory(),
      blockingErrors: ["page 10 must include decision", "page 7 must include obstacle symbol profondeur"],
      depthIssues: ["MISSING_SUBTLE_OPENING"],
      underMinPages: [7, 10],
      overMaxPages: []
    });

    expect(targetSpreads).toEqual([7, 10, 12]);
  });

  it("maps non-numbered repair issues to their natural windows instead of the full book", () => {
    const targetSpreads = collectRepairTargetSpreads({
      candidate: buildStory(),
      blockingErrors: ["FEAR_TRIGGER_MISSING", "MISSING_DECISION", "SYMBOL_MISSING_EARLY"],
      depthIssues: ["MISSING_SUBTLE_OPENING", "MISSING_FAILED_ATTEMPT"],
      underMinPages: [],
      overMaxPages: []
    });

    expect(targetSpreads).toEqual([1, 7, 8, 9, 10, 12]);
  });

  it("preserves healthy spreads when a repair candidate degrades them", () => {
    const original = buildStory();
    const repairedBase = buildStory();
    repairedBase.scenes[0] = {
      ...repairedBase.scenes[0],
      blocks: ["Court.", "Trop court.", "Encore court."]
    };
    repairedBase.scenes[9] = {
      ...repairedBase.scenes[9],
      blocks: [
        "Decision nouvelle avec un geste concret et un detail du lieu qui rend le choix plus lisible pour la suite.",
        "Le heros agit sans attendre d'aide, mesure le courant et comprend ce qu'il doit faire maintenant.",
        "Le mouvement repart clairement, avec un rythme plus stable, une action precise et un effet visible autour de lui."
      ]
    };
    const repaired = syncCompatTextIntoScenes({
      ...repairedBase,
      pages: repairedBase.pages.map((page) =>
        page.page === 1
          ? { ...page, text: joinSceneBlocks(repairedBase.scenes[0].blocks) }
          : page.page === 10
          ? { ...page, text: joinSceneBlocks(repairedBase.scenes[9].blocks) }
          : page
      )
    });
    const merged = mergeRepairCandidatePreservingHealthySpreads({
      original,
      repaired,
      targetSpreads: [1, 10],
      minWordsPerSpread: 10,
      densityCriticalSpreads: [],
      explicitIssueSpreads: [10]
    });

    expect(merged.scenes[0].blocks).toEqual(original.scenes[0].blocks);
    expect(merged.scenes[9].blocks).toEqual(repaired.scenes[9].blocks);
  });

  it("keeps the original text when an issue-targeted repair shortens a healthy spread too aggressively", () => {
    const original = buildStory();
    const repairedBase = buildStory();
    repairedBase.scenes[11] = {
      ...repairedBase.scenes[11],
      blocks: [
        "Une aube revient.",
        "Le repere revient encore.",
        "Il comprend la suite."
      ]
    };
    const repaired = syncCompatTextIntoScenes({
      ...repairedBase,
      pages: repairedBase.pages.map((page) =>
        page.page === 12 ? { ...page, text: joinSceneBlocks(repairedBase.scenes[11].blocks) } : page
      )
    });

    const merged = mergeRepairCandidatePreservingHealthySpreads({
      original,
      repaired,
      targetSpreads: [12],
      explicitIssueSpreads: [12],
      minWordsPerSpread: 10
    });

    expect(merged.scenes[11].blocks).toEqual(original.scenes[11].blocks);
  });

  it("keeps the original text when a density-targeted repair is still shorter than the source spread", () => {
    const original = buildStory();
    const repairedBase = buildStory();
    repairedBase.scenes[6] = {
      ...repairedBase.scenes[6],
      blocks: [
        "Bloc plus court mais schema-safe.",
        "Encore plus court pour le meme spread.",
        "La densite baisse ici."
      ]
    };
    const repaired = syncCompatTextIntoScenes({
      ...repairedBase,
      pages: repairedBase.pages.map((page) =>
        page.page === 7 ? { ...page, text: joinSceneBlocks(repairedBase.scenes[6].blocks) } : page
      )
    });

    const merged = mergeRepairCandidatePreservingHealthySpreads({
      original,
      repaired,
      targetSpreads: [7],
      minWordsPerSpread: 10,
      densityCriticalSpreads: [7],
      explicitIssueSpreads: [7]
    });

    expect(merged.scenes[6].blocks).toEqual(original.scenes[6].blocks);
  });
});
