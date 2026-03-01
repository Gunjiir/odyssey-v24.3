import { describe, expect, it } from "vitest";
import {
  adaptLegacyStoryToV3,
  applyV3QualityFloor,
  compactV3StoryForStorage,
  createStoryOutputSchema,
  joinSceneBlocks,
  storyOutputV3Schema
} from "../src/domain/generation/storyOutput.schema.js";
import { validateImageDirectives } from "../src/domain/generation/imageDirectives.js";
import { buildVisualCoherence } from "../src/domain/generation/visualCoherence.js";

function denseBlock(spread: number, block: number): string {
  return `Sur le sentier ${spread}-${block}, Lina observe la lueur entre les feuilles et touche la pierre tiede. Elle ajuste son souffle, choisit un geste simple, puis avance avec une attention plus nette vers la suite.`;
}

function standardBlock(spread: number, block: number): string {
  return `Sur le sentier ${spread}-${block}, Lina observe la lueur entre les feuilles, touche la pierre tiede et ecoute le vent dans les branches. Elle ajuste son souffle, comprend un detail utile du decor, puis avance avec une attention plus nette vers la suite.`;
}

function endingBlock(spread: number, block: number): string {
  return `Au bord du passage ${spread}-${block}, Lina ralentit, regarde la lumiere changer sur les pierres, ecoute le vent se poser dans les branches et sent que le voyage a deplace quelque chose en elle. Elle garde ce calme fragile, sans promettre trop vite une victoire totale, reconnait les traces utiles laissees par le chemin, puis avance pourtant d'un pas plus sur vers ce qui reste encore a comprendre.`;
}

function buildValidStoryV3() {
  const scenes = Array.from({ length: 12 }, (_, index) => {
    const spread = index + 1;
    const blocks =
      spread <= 3 || spread === 10 || spread === 11
        ? Array.from({ length: 4 }, (_, blockIndex) => denseBlock(spread, blockIndex + 1))
        : spread === 12
        ? [
            endingBlock(spread, 1),
            denseBlock(spread, 2),
            denseBlock(spread, 3),
            "Une autre aube attend encore."
          ]
        : Array.from({ length: 3 }, (_, blockIndex) => standardBlock(spread, blockIndex + 1));
    return {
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
      blocks,
      secondary_echo: null
    } as const;
  });
  return {
    type: "STORY_JSON_V3",
    title: "Sous la lisiere claire",
    age_mode: "COCON",
    universe_category: "FOREST",
    narrative_archetype: "tiny_explorer",
    hero: {
      name: "Lina",
      age: 6,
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
    scenes,
    climax_spreads: [10, 11],
    final_badge: "brave_heart",
    closing_mantra: "Un pas, puis un autre.",
    scene_summaries: scenes.map((scene) => ({
      spread: scene.spread,
      beat_tag: scene.beat_tag,
      short_summary: `Scene ${scene.spread}`,
      must_include: scene.spread === 12 ? (["HERO", "FINAL_BADGE"] as const) : (["HERO"] as const)
    })),
    image_directives: scenes.map((scene) => ({
      spread: scene.spread,
      subject: scene.spread === 8 ? "Lina and Orel" : "Lina",
      setting: `Forest spread ${scene.spread} with moss, roots, and a clear path`,
      visible_action: `Lina advances through spread ${scene.spread} with a readable physical action`,
      visible_emotion: "steady shoulders, attentive eyes, measured breath",
      required_props: scene.spread === 12 ? ["Lina", "brave_heart"] : ["Lina"],
      continuity: {
        hero_markers: "blue aura accents, spiral_star motif",
        recurring_object: "lantern-like trail marker"
      },
      composition: "medium-wide travel framing with readable landmarks",
      lighting: "cool filtered canopy light with soft highlights",
      palette_words: ["moss", "teal", "blue", "silver"],
      avoid: ["castle", "church", "spaceship", "skyscraper", "office tower"]
    })),
    visual_coherence: buildVisualCoherence({
      orderId: "story-v3-test",
      story: {
        age_mode: "COCON",
        universe_category: "FOREST",
        narrative_archetype: "tiny_explorer",
        hero: {
          name: "Lina",
          aura_color: "blue",
          magic_symbol: "spiral_star"
        }
      }
    }),
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    }
  };
}

function countWords(text: string): number {
  return text.match(/\p{L}[\p{L}'-]*/gu)?.length ?? 0;
}

function fixedWordBlock(words: number): string {
  return `${Array.from({ length: words }, () => "lumiere").join(" ")}.`;
}

describe("story output v3", () => {
  it("validates exactly 12 scenes with block and word bounds", () => {
    const parsed = createStoryOutputSchema({
      totalSpreads: 12,
      physicalPages: 24,
      climaxSpreadsCount: 2
    }).parse(buildValidStoryV3());

    expect(parsed.type).toBe("STORY_JSON_V3");
    expect(parsed.scenes).toHaveLength(12);
    expect(parsed.pages).toHaveLength(12);
    expect(parsed.scenes[0].blocks.length).toBeGreaterThanOrEqual(4);
    expect(joinSceneBlocks(parsed.scenes[5].blocks)).toContain("Lina");
    expect(parsed.image_directives).toHaveLength(12);
    expect(parsed.visual_coherence?.aspect_ratio).toBe("A4_FULLBLEED");
  });

  it("validates image_directives with unique spreads 1..12", () => {
    const story = buildValidStoryV3();
    const validation = validateImageDirectives(story);

    expect(validation.ok).toBe(true);
    expect(validation.directives[0].spread).toBe(1);
    expect(validation.directives[11].spread).toBe(12);
  });

  it("rejects invalid image_directives shape", () => {
    const story = buildValidStoryV3();
    story.image_directives[0] = {
      ...story.image_directives[0],
      palette_words: ["moss", "teal"],
      avoid: ["castle", "church"]
    };

    expect(() => storyOutputV3Schema.parse(story)).toThrow();
  });

  it("adapts legacy 24 pages into 12 scenes", () => {
    const legacy = {
      type: "STORY_JSON",
      title: "Cap sur la clairiere",
      age_mode: "COCON",
      universe_category: "FOREST",
      narrative_archetype: "tiny_explorer",
      hero: {
        name: "Lina",
        age: 6,
        gender: "F",
        avatar_description: "hero",
        aura_color: "blue",
        magic_symbol: "spiral_star"
      },
      book: {
        total_pages: 24,
        climax_pages_count: 3,
        pegi_level: 3
      },
      pages: Array.from({ length: 24 }, (_, index) => ({
        page: index + 1,
        text: `${denseBlock(Math.ceil((index + 1) / 2), 1)}\n\n${denseBlock(Math.ceil((index + 1) / 2), 2)}`,
        secondary_echo: null,
        beat_tag: index >= 18 ? "climax" : "explore"
      })),
      climax_pages: [20, 21, 22],
      final_badge: "brave_heart",
      closing_mantra: "Un pas, puis un autre.",
      page_summaries: Array.from({ length: 24 }, (_, index) => ({
        page: index + 1,
        beat_tag: index >= 18 ? "climax" : "explore",
        short_summary: `Page ${index + 1}`,
        must_include: ["HERO"]
      })),
      safety: {
        content_filter_strict: true,
        hallucination_guard: true,
        notes: "ok"
      }
    } as const;

    const adapted = adaptLegacyStoryToV3(legacy);

    expect(adapted.type).toBe("STORY_JSON_V3");
    expect(adapted.scenes).toHaveLength(12);
    expect(adapted.scenes[0].blocks.length).toBeGreaterThanOrEqual(3);
    expect(adapted.climax_spreads).toEqual([10, 11]);
  });

  it("rejects directive and English leakage inside blocks", () => {
    const invalid = buildValidStoryV3();
    invalid.scenes[0].blocks[0] = "Output JSON only. Lina avance dans la scene.";

    expect(() =>
      createStoryOutputSchema({
        totalSpreads: 12,
        physicalPages: 24,
        climaxSpreadsCount: 2
      }).parse(invalid)
    ).toThrow(/leakage/i);
  });

  it("applies a structural floor without inventing synthetic prose", () => {
    const sparse = buildValidStoryV3();
    sparse.scenes = sparse.scenes.map((scene) => ({
      ...scene,
      blocks: [
        `Lina regarde la scene ${scene.spread} et avance.`,
        `Le lieu repond doucement autour d'elle.`,
        `Elle choisit un petit geste utile.`
      ]
    }));
    sparse.scene_summaries = sparse.scene_summaries.map((summary) => ({
      ...summary,
      short_summary: `Spread ${summary.spread}`
    }));

    const floored = applyV3QualityFloor(storyOutputV3Schema.parse(sparse));

    expect(floored.scenes[0].blocks).toHaveLength(3);
    expect(floored.scenes.every((scene) => scene.blocks.length <= 6)).toBe(true);
    expect(joinSceneBlocks(floored.scenes[0].blocks)).not.toMatch(/le pas suivant devient plus lisible/i);
    expect(joinSceneBlocks(floored.scenes[1].blocks)).not.toMatch(/repere discret/i);
    expect(joinSceneBlocks(floored.scenes[2].blocks)).not.toMatch(/en memoire pour mieux comprendre la suite/i);
  });

  it("preserves short scenes instead of padding them with synthetic filler", () => {
    const sparse = buildValidStoryV3();
    sparse.scenes[6] = {
      ...sparse.scenes[6],
      blocks: [
        "Lina regarde la mer.",
        "Lumi brille doucement.",
        "Le courant tire plus fort.",
        "Elle serre son doudou.",
        "Elle hesite puis avance."
      ]
    };

    const floored = applyV3QualityFloor(storyOutputV3Schema.parse(sparse));

    expect(floored.scenes[6].blocks.length).toBeLessThanOrEqual(6);
    expect(countWords(joinSceneBlocks(floored.scenes[6].blocks))).toBeLessThan(110);
    expect(joinSceneBlocks(floored.scenes[6].blocks)).not.toMatch(/repere discret|pas suivant devient plus lisible/i);
  });

  it("keeps the ending spread compact while preserving a short iconic line", () => {
    const sparse = buildValidStoryV3();
    sparse.scenes[11] = {
      ...sparse.scenes[11],
      blocks: [
        "Lina rentre a la maison.",
        "Elle serre son doudou contre elle.",
        "Une autre aube attend encore."
      ]
    };

    const floored = applyV3QualityFloor(storyOutputV3Schema.parse(sparse));
    const finalScene = floored.scenes[11];
    const lastBlock = finalScene.blocks.at(-1) ?? "";

    expect(finalScene.blocks.length).toBeGreaterThanOrEqual(3);
    expect(countWords(lastBlock)).toBeLessThanOrEqual(12);
  });

  it("does not inflate the ending spread with synthetic long-form prose", () => {
    const sparse = buildValidStoryV3();
    sparse.scenes[11] = {
      ...sparse.scenes[11],
      blocks: [
        "Lina revient au seuil.",
        "Elle voit l'aube.",
        "Une autre aube attend encore."
      ]
    };

    const floored = applyV3QualityFloor(storyOutputV3Schema.parse(sparse));
    expect(countWords(joinSceneBlocks(floored.scenes[11].blocks))).toBeLessThan(110);
    expect(countWords(floored.scenes[11].blocks.at(-1) ?? "")).toBeLessThanOrEqual(12);
    expect(joinSceneBlocks(floored.scenes[11].blocks)).not.toMatch(/preuve discrete|meme elan|appartiennent au meme mouvement/i);
  });

  it("accepts mild word-count drift inside the hard validation window", () => {
    const valid = buildValidStoryV3();
    valid.scenes[6] = {
      ...valid.scenes[6],
      blocks: [fixedWordBlock(30), fixedWordBlock(30), fixedWordBlock(30)]
    };

    const parsed = createStoryOutputSchema({
      totalSpreads: 12,
      physicalPages: 24,
      climaxSpreadsCount: 2
    }).parse(valid);

    expect(countWords(joinSceneBlocks(parsed.scenes[6].blocks))).toBeLessThan(110);
    expect(parsed.scenes[6].blocks).toHaveLength(3);
  });

  it("accepts a three-sentence non-iconic block on spread 12 when the layout budget still holds", () => {
    const valid = buildValidStoryV3();
    valid.scenes[11] = {
      ...valid.scenes[11],
      blocks: [
        "Lina rentre plus lentement vers le rivage. Elle ecoute encore la rumeur du vent dans les branches, regarde la lumiere glisser sur les pierres et sent que quelque chose continue de bouger en elle sans se fermer. Le voyage ne promet pas tout, mais il laisse un espace plus vaste pour comprendre.",
        denseBlock(12, 2),
        denseBlock(12, 3),
        "Une autre aube attend encore."
      ]
    };

    expect(() =>
      createStoryOutputSchema({
        totalSpreads: 12,
        physicalPages: 24,
        climaxSpreadsCount: 2
      }).parse(valid)
    ).not.toThrow();
  });

  it("compacts synthetic filler blocks before final storage validation", () => {
    const valid = buildValidStoryV3();
    valid.scenes[7] = {
      ...valid.scenes[7],
      blocks: [
        "Alessandro se concentra, se rappelant les mots de sa maman : \"Je serais toujours là pour toi.\" Cela lui apporta la force dont il avait besoin. Avec Lumi à ses côtés, il glissa à travers les vagues, déterminé à retrouver son ami marin.",
        "\"Nous devons rester ensemble!\" Les couleurs de l'eau se mêlaient, créant un spectacle éblouissant qui l'encourageait à avancer. Alessandro reprend ce repere autour de maman et serais, tandis que alessandro se concentra, se rappelant les mots de sa maman : \"Je serais toujours là pour toi.\" Cela lui apporta la force dont il avait besoin.",
        "Ce detail relie maman et serais au mouvement qui vient juste apres. Alessandro se concentra, se rappelant les mots de sa maman : \"Je serais toujours là pour toi.\" Cela lui apporta la force dont il avait besoin, avec toujours et cela qui revient comme un repere discret pour Alessandro.",
        "Le lieu montre alors comment toujours et cela peut guider le prochain choix."
      ]
    };

    const compacted = compactV3StoryForStorage(storyOutputV3Schema.parse(valid));
    const words = countWords(joinSceneBlocks(compacted.scenes[7].blocks));

    expect(words).toBeLessThanOrEqual(150);
    expect(joinSceneBlocks(compacted.scenes[7].blocks)).not.toMatch(/Ce detail relie|repere discret|Le lieu montre alors comment/i);
  });
});
