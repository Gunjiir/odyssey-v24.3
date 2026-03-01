import { describe, expect, it } from "vitest";
import { generateStoryWithFallback } from "../src/services/textGenerator.js";
import {
  applyRepairPatchToStory,
  alignStoryShapeToInput,
  extractFirstJsonObject,
  mergeStorySlices,
  parseRepairPatchPayload,
  parseV3CandidateWithSchemaSalvage,
  parseLlmJsonPayload,
  preserveUntargetedRepairSourceExact
} from "../src/domain/generation/flowA_story.js";
import { env } from "../src/infra/env.js";
import {
  applyV3QualityFloor,
  joinSceneBlocks,
  stripCompatMirrorsFromV3Candidate,
  storyOutputV3Schema,
  withCompatMirrorsV3
} from "../src/domain/generation/storyOutput.schema.js";
import { assertStoryOutputForInput } from "../src/domain/validation/storedJson.js";

function denseBlock(spread: number, block: number): string {
  return `Sur l'ocean ${spread}-${block}, Alessandro suit Lumi entre les vagues, serre Pikachu contre lui et observe un courant bleu qui change doucement. Il reprend son souffle, comprend un detail du lieu, choisit un geste simple et avance avec plus d'attention vers la suite.`;
}

function buildInput(): any {
  return {
    child: { name: "Alessandro", age: 5, gender: "M", avatarDescription: "hero" },
    aging: { mode: "COCON" },
    anchors: {
      comfortObject: { name: "Pikachu", type: "figurine" },
      pet: { name: null, type: "none" },
      parent: { name: "Shannen", phraseRefuge: "je serais toujours là pour toi" }
    },
    inclusion: {
      companionName: "Lumi",
      theme: "none",
      magicalTool: "calm_compass",
      power: "courage_aura"
    },
    narrative: { universeCategory: "OCEAN", archetype: "tiny_explorer" },
    passions: { p1: "pirates", p2: "crafts" },
    fear: { toSolve: "monsters" },
    symbolism: {
      auraColor: "blue",
      magicSymbol: "spiral_star",
      finalBadge: "brave_heart"
    },
    visual: {
      style: "anime_shonen",
      colorPalette: "soft_pastel",
      consistencyRef: null
    },
    languages: { primary: "fr", secondary: null },
    book: { totalPages: 12, climaxPagesCount: 2 },
    story: { totalPages: 12 },
    workbook: { totalPages: 50 },
    safety: { pegiLevel: 3, contentFilterStrict: true, hallucinationGuard: true }
  };
}

function buildV3Story() {
  const scenes = Array.from({ length: 12 }, (_, index) => ({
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
    blocks:
      index <= 2 || index === 9 || index === 10
        ? [
            denseBlock(index + 1, 1),
            denseBlock(index + 1, 2),
            denseBlock(index + 1, 3),
            denseBlock(index + 1, 4)
          ]
        : index === 11
        ? [
            denseBlock(index + 1, 1),
            denseBlock(index + 1, 2),
            denseBlock(index + 1, 3),
            "Une autre aube attend encore."
          ]
        : [denseBlock(index + 1, 1), denseBlock(index + 1, 2), denseBlock(index + 1, 3)],
    secondary_echo: null
  }));
  return {
    type: "STORY_JSON_V3",
    title: "Sous l'horizon calme",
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
    book: {
      total_spreads: 12,
      physical_pages: 24,
      pegi_level: 3
    },
    scenes,
    climax_spreads: [10, 11],
    final_badge: "brave_heart",
    closing_mantra: "Un pas, puis un autre.",
    scene_summaries: scenes.map((scene) => ({
      spread: scene.spread,
      beat_tag: scene.beat_tag,
      short_summary: `Spread ${scene.spread}`,
      must_include: scene.spread === 12 ? ["HERO", "FINAL_BADGE"] : ["HERO"]
    })),
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    }
  };
}

describe("flowA story compat", () => {
  it("does not inject legacy mirrors into a v3 object before strict parse", () => {
    const aligned = alignStoryShapeToInput(buildV3Story(), buildInput()) as Record<string, unknown>;

    expect(aligned.type).toBe("STORY_JSON_V3");
    expect("pages" in aligned).toBe(false);
    expect("page_summaries" in aligned).toBe(false);
    expect("climax_pages" in aligned).toBe(false);
    expect(() => storyOutputV3Schema.parse(aligned)).not.toThrow();
  });

  it("merges v3 slices using scenes and scene_summaries only", () => {
    const input = buildInput();
    const part1 = alignStoryShapeToInput(buildV3Story(), input);
    const part2 = alignStoryShapeToInput(buildV3Story(), input);
    const merged = mergeStorySlices({
      first: part1,
      second: part2,
      splitPage: 6,
      totalPages: 12
    }) as Record<string, unknown>;

    expect(merged.type).toBe("STORY_JSON_V3");
    expect(Array.isArray(merged.scenes)).toBe(true);
    expect(Array.isArray(merged.scene_summaries)).toBe(true);
    expect("pages" in merged).toBe(false);
    expect("page_summaries" in merged).toBe(false);
    expect(() => storyOutputV3Schema.parse(merged)).not.toThrow();
  });

  it("prefers the stronger spread candidate when part1 is underfilled and part2 has better blocks", () => {
    const input = buildInput();
    const weakPart1 = buildV3Story();
    weakPart1.scenes = weakPart1.scenes.map((scene, index) =>
      index < 6 ? { ...scene, blocks: [scene.blocks[0]] } : scene
    );
    const strongPart2 = buildV3Story();

    const merged = mergeStorySlices({
      first: alignStoryShapeToInput(weakPart1, input),
      second: alignStoryShapeToInput(strongPart2, input),
      splitPage: 6,
      totalPages: 12
    }) as any;

    expect(merged.scenes[0].blocks).toHaveLength(4);
    expect(merged.scenes[5].blocks).toHaveLength(3);
    expect(() => storyOutputV3Schema.parse(merged)).not.toThrow();
  });

  it("adds compat mirrors only after strict v3 validation", () => {
    const validV3 = storyOutputV3Schema.parse(buildV3Story());
    const mirrored = withCompatMirrorsV3(validV3);

    expect(mirrored.pages).toHaveLength(12);
    expect(mirrored.page_summaries).toHaveLength(12);
    expect(mirrored.climax_pages).toEqual([10, 11]);
    expect(joinSceneBlocks(mirrored.scenes[0].blocks)).toBe(mirrored.pages[0].text);
  });

  it("strips compat mirrors before strict v3 parse", () => {
    const mirrored = withCompatMirrorsV3(storyOutputV3Schema.parse(buildV3Story()));
    const stripped = stripCompatMirrorsFromV3Candidate(mirrored) as Record<string, unknown>;

    expect("pages" in stripped).toBe(false);
    expect("page_summaries" in stripped).toBe(false);
    expect("climax_pages" in stripped).toBe(false);
    expect(((stripped.book as Record<string, unknown>) ?? {}).total_pages).toBeUndefined();
    expect(() => storyOutputV3Schema.parse(stripped)).not.toThrow();
  });

  it("accepts a mirrored v3 story through stored-json validation", () => {
    const input = {
      ...buildInput(),
      book: { totalPages: 24, climaxPagesCount: 4 }
    };
    const story = buildV3Story();
    story.scenes = story.scenes.map((scene) =>
      [1, 2, 3, 10, 11].includes(scene.spread) ? { ...scene, blocks: scene.blocks.slice(0, 3) } : scene
    );
    story.scenes[11] = {
      ...story.scenes[11],
      blocks: [
        denseBlock(12, 1),
        denseBlock(12, 2),
        "Alessandro regarde encore l'ocean et comprend que le calme revenu ne retire rien a son courage. Il garde Pikachu contre lui, sent la suite plus ouverte et accepte de ne pas tout savoir tout de suite, sans perdre le lien avec Lumi et avec ce qu'il vient d'apprendre.",
        "Au loin, une autre aube laisse encore quelque chose a apprendre. Il avance vers l'horizon avec un souffle plus sur."
      ]
    };
    const mirrored = withCompatMirrorsV3(applyV3QualityFloor(storyOutputV3Schema.parse(story)));
    const parsed = assertStoryOutputForInput(mirrored, input);

    expect(parsed.type).toBe("STORY_JSON_V3");
    expect(parsed.pages).toHaveLength(12);
    expect(parsed.page_summaries).toHaveLength(12);
  });

  it("regresses the ODY-000060 compat path without triggering TEXT_FAILED_RECOVERED", async () => {
    const input = buildInput();
    const previousMultiCall = env.STORY_MULTI_CALL;
    env.STORY_MULTI_CALL = true;
    try {
      const result = await generateStoryWithFallback(
        input,
        async () => {
          const alignedPart1 = alignStoryShapeToInput(buildV3Story(), input);
          const alignedPart2 = alignStoryShapeToInput(buildV3Story(), input);
          const merged = mergeStorySlices({
            first: alignedPart1,
            second: alignedPart2,
            splitPage: 6,
            totalPages: 12
          });
          const validV3 = storyOutputV3Schema.parse(merged);
          return withCompatMirrorsV3(applyV3QualityFloor(validV3));
        },
        undefined,
        "ody-000060"
      );

      expect(result.status).toBe("TEXT_OK");
      expect(result.story.safety.notes).not.toContain("fallback");
    } finally {
      env.STORY_MULTI_CALL = previousMultiCall;
    }
  });

  it("does not fallback on STORY_ENGINE_V2_RETRY_BUDGET failures", async () => {
    const err: any = new Error(
      "STORY_ENGINE_V2_RETRY_BUDGET: multiple draft calls in one story run are disabled"
    );
    err.code = "STORY_ENGINE_V2_RETRY_BUDGET";

    await expect(
      generateStoryWithFallback(buildInput(), async () => {
        throw err;
      })
    ).rejects.toMatchObject({
      code: "STORY_ENGINE_V2_RETRY_BUDGET"
    });
  });

  it("salvages a v3 candidate with an underfilled blocks array before strict parse", () => {
    const broken = buildV3Story();
    broken.scenes[3] = {
      ...broken.scenes[3],
      blocks: [
        `${denseBlock(4, 1)} ${denseBlock(4, 2)}`,
        denseBlock(4, 3)
      ]
    };

    const salvaged = parseV3CandidateWithSchemaSalvage(alignStoryShapeToInput(broken, buildInput()));

    expect(salvaged.scenes[3].blocks.length).toBeGreaterThanOrEqual(3);
    expect(() => storyOutputV3Schema.parse(salvaged)).not.toThrow();
  });

  it("salvages a repair candidate with only two compact blocks by splitting locally", () => {
    const broken = buildV3Story();
    broken.scenes[5] = {
      ...broken.scenes[5],
      blocks: [
        "Alessandro suit Lumi, serre Pikachu, observe la houle et choisit un passage plus calme.",
        "Il ralentit, ecoute l'eau et comprend que le prochain geste demande plus d'attention."
      ]
    };

    const salvaged = parseV3CandidateWithSchemaSalvage(alignStoryShapeToInput(broken, buildInput()));

    expect(salvaged.scenes[5].blocks.length).toBeGreaterThanOrEqual(3);
    expect(() => storyOutputV3Schema.parse(salvaged)).not.toThrow();
  });

  it("salvages a repair candidate with one dense block into at least three structural blocks", () => {
    const broken = buildV3Story();
    broken.scenes[4] = {
      ...broken.scenes[4],
      blocks: [
        "Alessandro observe la houle, serre Pikachu, suit Lumi, comprend le courant, choisit une direction plus sure et avance sans quitter le decor des yeux."
      ]
    };

    const salvaged = parseV3CandidateWithSchemaSalvage(alignStoryShapeToInput(broken, buildInput()));

    expect(salvaged.scenes[4].blocks.length).toBeGreaterThanOrEqual(3);
    expect(() => storyOutputV3Schema.parse(salvaged)).not.toThrow();
  });

  it("forces three structural blocks when rebalancing a compact repair spread still returns too few blocks", () => {
    const broken = buildV3Story();
    broken.scenes[4] = {
      ...broken.scenes[4],
      blocks: [
        "Pirates Alessandro suit la carte et la boussole avec Lumi sur le pont tandis que l'ecume bouge autour du cap et que Pikachu reste presse contre lui pour garder le meme elan dans un seul bloc tres compact sans retour ligne."
      ]
    };

    const salvaged = parseV3CandidateWithSchemaSalvage(alignStoryShapeToInput(broken, buildInput()));

    expect(salvaged.scenes[4].blocks.length).toBeGreaterThanOrEqual(3);
    expect(() => storyOutputV3Schema.parse(salvaged)).not.toThrow();
  });

  it("extracts the first valid json object when the llm appends another blob", () => {
    const first = JSON.stringify(buildV3Story());
    const second = JSON.stringify({
      type: "STORY_JSON_V3",
      title: "Autre",
      scenes: []
    });
    const raw = `${first}\n\n--- PART 2 ---\n\n${second}`;

    expect(JSON.parse(extractFirstJsonObject(raw))).toMatchObject({
      type: "STORY_JSON_V3",
      title: "Sous l'horizon calme"
    });
  });

  it("skips malformed blobs and keeps the first parseable story json", () => {
    const malformed =
      '{"type":"STORY_JSON_V3","title":"Broken","scenes":[{"spread":1,"blocks":["oops"]}';
    const valid = JSON.stringify(buildV3Story());
    const raw = `${malformed}\n\n--- PART 2 ---\n\n${valid}`;

    expect(JSON.parse(extractFirstJsonObject(raw))).toMatchObject({
      type: "STORY_JSON_V3",
      title: "Sous l'horizon calme"
    });

    const parsed = parseLlmJsonPayload(raw, {
      input: buildInput(),
      expectedStart: 1,
      expectedEnd: 12,
      requireCompleteRange: true
    }) as any;

    expect(parsed.title).toBe("Sous l'horizon calme");
    expect(parsed.type).toBe("STORY_JSON_V3");
  });

  it("chooses the better story candidate when the first blob is underfilled", () => {
    const sparse = buildV3Story();
    sparse.scenes = sparse.scenes.map((scene, index) =>
      index < 6
        ? {
            ...scene,
            blocks: [scene.blocks[0]]
          }
        : scene
    );
    const valid = buildV3Story();
    const raw = `${JSON.stringify(sparse)}\n\n--- PART 2 ---\n\n${JSON.stringify(valid)}`;

    const parsed = parseLlmJsonPayload(raw, {
      input: buildInput(),
      expectedStart: 1,
      expectedEnd: 12,
      requireCompleteRange: true
    }) as ReturnType<typeof buildV3Story>;

    expect(parsed.title).toBe("Sous l'horizon calme");
    expect(parsed.scenes[0].blocks).toHaveLength(4);
    expect(parsed.scenes[5].blocks).toHaveLength(3);
  });

  it("parses a repair patch payload with only targeted spreads", () => {
    const patchRaw = JSON.stringify({
      scenes: [
        {
          spread: 10,
          beat_tag: "climax",
          blocks: [denseBlock(10, 1), denseBlock(10, 2), denseBlock(10, 3)],
          secondary_echo: null
        }
      ],
      scene_summaries: [
        {
          spread: 10,
          beat_tag: "climax",
          short_summary: "Spread 10 repare",
          must_include: ["HERO"]
        }
      ]
    });

    const parsed = parseRepairPatchPayload(patchRaw, [10]);

    expect(parsed.scenes).toHaveLength(1);
    expect(parsed.scenes[0]?.spread).toBe(10);
    expect(parsed.scene_summaries?.[0]?.spread).toBe(10);
  });

  it("salvages a truncated repair patch payload by closing the json deterministically", () => {
    const patchRaw = JSON.stringify({
      scenes: [
        {
          spread: 10,
          beat_tag: "climax",
          blocks: [denseBlock(10, 1), denseBlock(10, 2), denseBlock(10, 3)],
          secondary_echo: null
        }
      ],
      scene_summaries: [
        {
          spread: 10,
          beat_tag: "climax",
          short_summary: "Spread 10 repare",
          must_include: ["HERO"]
        }
      ]
    });

    const parsed = parseRepairPatchPayload(patchRaw.slice(0, -2), [10]);

    expect(parsed.scenes).toHaveLength(1);
    expect(parsed.scenes[0]?.spread).toBe(10);
    expect(parsed.scene_summaries?.[0]?.short_summary).toBe("Spread 10 repare");
  });

  it("salvages a repair patch payload with unquoted keys and trailing commas", () => {
    const malformedPatchRaw = `{
      scenes: [
        {
          spread: 10,
          beat_tag: "climax",
          blocks: ["${denseBlock(10, 1)}", "${denseBlock(10, 2)}", "${denseBlock(10, 3)}",],
          secondary_echo: null,
        },
      ],
      scene_summaries: [
        {
          spread: 10,
          beat_tag: "climax",
          short_summary: "Spread 10 repare",
          must_include: ["HERO"],
        },
      ],
    }`;

    const parsed = parseRepairPatchPayload(malformedPatchRaw, [10]);

    expect(parsed.scenes).toHaveLength(1);
    expect(parsed.scenes[0]?.spread).toBe(10);
    expect(parsed.scene_summaries?.[0]?.short_summary).toBe("Spread 10 repare");
  });

  it("salvages a truncated full story payload when only closing delimiters are missing", () => {
    const truncated = JSON.stringify(buildV3Story()).slice(0, -3);

    const parsed = parseLlmJsonPayload(truncated, {
      input: buildInput(),
      expectedStart: 1,
      expectedEnd: 12,
      requireCompleteRange: true
    }) as ReturnType<typeof buildV3Story>;

    expect(parsed.type).toBe("STORY_JSON_V3");
    expect(parsed.title).toBe("Sous l'horizon calme");
    expect(parsed.scenes).toHaveLength(12);
  });

  it("salvages a balanced story payload with unquoted keys", () => {
    const malformedStory = `{
      type: "STORY_JSON_V3",
      title: "Sous l'horizon calme",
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
      book: {
        total_spreads: 12,
        physical_pages: 24,
        pegi_level: 3
      },
      scenes: ${JSON.stringify(buildV3Story().scenes)},
      climax_spreads: [10, 11],
      final_badge: "brave_heart",
      closing_mantra: "Un pas, puis un autre.",
      scene_summaries: ${JSON.stringify(buildV3Story().scene_summaries)},
      safety: {
        content_filter_strict: true,
        hallucination_guard: true,
        notes: "ok"
      }
    }`;

    const parsed = parseLlmJsonPayload(malformedStory, {
      input: buildInput(),
      expectedStart: 1,
      expectedEnd: 12,
      requireCompleteRange: true
    }) as ReturnType<typeof buildV3Story>;

    expect(parsed.type).toBe("STORY_JSON_V3");
    expect(parsed.scenes).toHaveLength(12);
  });

  it("extracts targeted spreads from a full-story repair response", () => {
    const fullStoryRaw = JSON.stringify(buildV3Story());
    const parsed = parseRepairPatchPayload(fullStoryRaw, [10, 12]);

    expect(parsed.scenes.map((scene) => scene.spread)).toEqual([10, 12]);
    expect(parsed.scene_summaries?.map((summary) => summary.spread)).toEqual([10, 12]);
  });

  it("applies a repair patch only to the targeted spreads", () => {
    const original = withCompatMirrorsV3(storyOutputV3Schema.parse(buildV3Story()));
    const patched = applyRepairPatchToStory({
      original,
      targetSpreads: [10],
      patch: {
        scenes: [
          {
            spread: 10,
            beat_tag: "climax",
            blocks: [denseBlock(10, 1), denseBlock(10, 2), denseBlock(10, 3)],
            secondary_echo: null
          }
        ],
        scene_summaries: [
          {
            spread: 10,
            beat_tag: "climax",
            short_summary: "Spread 10 repare",
            must_include: ["HERO"]
          }
        ]
      }
    });

    expect(patched.scenes[9].blocks).toEqual([denseBlock(10, 1), denseBlock(10, 2), denseBlock(10, 3)]);
    expect(patched.scenes[0].blocks).toEqual(original.scenes[0].blocks);
    expect(patched.scene_summaries[9].short_summary).toBe("Spread 10 repare");
    expect(patched.scene_summaries[0].short_summary).toBe(original.scene_summaries[0].short_summary);
  });

  it("preserves untargeted spreads exactly after repair normalization", () => {
    const original = withCompatMirrorsV3(storyOutputV3Schema.parse(buildV3Story()));
    const repaired = withCompatMirrorsV3(
      storyOutputV3Schema.parse({
        ...buildV3Story(),
        scenes: buildV3Story().scenes.map((scene) =>
          scene.spread === 10
            ? { ...scene, blocks: [denseBlock(10, 1), denseBlock(10, 2), denseBlock(10, 3)] }
            : { ...scene, blocks: ["Trop court.", "Encore court.", "Bref."] }
        ),
        scene_summaries: buildV3Story().scene_summaries.map((summary) =>
          summary.spread === 10 ? { ...summary, short_summary: "Spread 10 repare" } : summary
        )
      })
    );

    const preserved = preserveUntargetedRepairSourceExact({
      original,
      repaired,
      targetSpreads: [10]
    });

    expect(preserved.scenes[0].blocks).toEqual(original.scenes[0].blocks);
    expect(preserved.pages[0].text).toBe(original.pages[0].text);
    expect(preserved.scenes[9].blocks).toEqual([denseBlock(10, 1), denseBlock(10, 2), denseBlock(10, 3)]);
  });
});
