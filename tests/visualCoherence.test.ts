import { describe, expect, it } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import { buildStoryFixture } from "./fixtures/story.fixture.js";
import {
  buildStyleLockBlock,
  buildVisualCoherence,
  cameraSnippetForBeat,
  resolveStoryVisualCoherence,
  scorePromptCoherence
} from "../src/domain/generation/visualCoherence.js";
import {
  buildSceneryPrompt,
  buildSpreadSceneryDirectives,
  getUniverseVisualProfile,
  resolveCharacterIdentitySpec
} from "../src/domain/image/promptAdaptation.js";

describe("visual coherence", () => {
  it("is deterministic for the same orderId and story inputs", () => {
    const story = {
      age_mode: "ACTION",
      universe_category: "FOREST",
      narrative_archetype: "tiny_explorer",
      hero: {
        name: "Lina",
        aura_color: "blue",
        magic_symbol: "spiral_star"
      }
    };
    const first = buildVisualCoherence({ orderId: "order-coherence-1", story });
    const second = buildVisualCoherence({ orderId: "order-coherence-1", story });

    expect(first.seed_base).toBe(second.seed_base);
    expect(first.base_palette_words).toEqual(second.base_palette_words);
    expect(first.style_id).toBe(second.style_id);
  });

  it("buildStyleLockBlock keeps a stable ordered structure", () => {
    const coherence = buildVisualCoherence({
      orderId: "order-coherence-2",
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
    });
    const block = buildStyleLockBlock(coherence).split("\n");

    expect(block[0]).toBe("STYLE DNA (do not deviate):");
    expect(block[1]).toContain("Texture:");
    expect(block[2]).toContain("Line: presence=");
    expect(block.some((line) => line.includes("Palette clamp (strict):"))).toBe(true);
    expect(block.some((line) => line.includes("Negative locks:"))).toBe(true);
  });

  it("injects palette clamp, negative locks, line lock and hero consistency in prompt", () => {
    const story = buildStoryFixture(24, 3) as any;
    const directives = buildSpreadSceneryDirectives({
      input: sampleGenerationInput,
      story
    });
    const identity = resolveCharacterIdentitySpec({
      orderId: "order-coherence-3",
      input: sampleGenerationInput
    }).spec;
    const universeProfile = getUniverseVisualProfile(sampleGenerationInput.narrative.universeCategory);
    const visualCoherence = resolveStoryVisualCoherence({
      orderId: "order-coherence-3",
      story: {
        age_mode: sampleGenerationInput.aging.mode,
        universe_category: sampleGenerationInput.narrative.universeCategory,
        narrative_archetype: sampleGenerationInput.narrative.archetype,
        hero: {
          name: sampleGenerationInput.child.name,
          aura_color: sampleGenerationInput.symbolism.auraColor,
          magic_symbol: sampleGenerationInput.symbolism.magicSymbol
        }
      }
    });
    const promptPackage = buildSceneryPrompt({
      provider: "openai_image",
      mode: "SCENERY",
      identitySpec: identity,
      directive: directives[6],
      imageDirective: {
        spread: 7,
        subject: "Lina and Orel",
        setting: "forest clearing with layered roots and lantern markers",
        visible_action: "Lina steps over a root while Orel points toward the next marker",
        visible_emotion: "steady shoulders, attentive eyes, measured breath",
        required_props: ["Lina", "Orel", "light lantern"],
        continuity: {
          hero_markers: "blue aura accents, spiral star motif",
          recurring_object: "lantern-like trail marker"
        },
        composition: "medium framing with readable obstacle",
        lighting: "cool filtered canopy light with soft highlights",
        palette_words: ["moss", "fern", "teal", "blue", "silver"],
        avoid: ["castle", "church", "spaceship", "office tower", "neon cyberpunk"]
      },
      visualCoherence,
      universeProfile,
      childName: sampleGenerationInput.child.name
    });

    expect(promptPackage.prompt.startsWith("STYLE DNA (do not deviate):")).toBe(true);
    expect(promptPackage.prompt).toContain("Palette clamp (strict):");
    expect(promptPackage.prompt).toContain("Negative locks:");
    expect(promptPackage.prompt).toContain("Line: presence=");
    expect(promptPackage.prompt).toContain("HERO CONSISTENCY:");
    expect(scorePromptCoherence(promptPackage.prompt).ok).toBe(true);
  });

  it("maps beat tags to the expected camera snippet", () => {
    expect(cameraSnippetForBeat("intro")).toContain("wide or medium, calm framing");
    expect(cameraSnippetForBeat("challenge")).toContain("medium framing, slight tension");
    expect(cameraSnippetForBeat("bond")).toContain("gentle focus on faces/hands");
    expect(cameraSnippetForBeat("climax")).toContain("closer framing");
    expect(cameraSnippetForBeat("resolution")).toContain("medium-wide, calm, breathable spacing");
  });
});
