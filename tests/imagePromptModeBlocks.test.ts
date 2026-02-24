import { describe, expect, it } from "vitest";
import { buildImagePromptV2 } from "../src/domain/prompts/image.master.v2.js";
import { composeImagePromptWithMode, IDENTITY_BLOCK, SCENERY_BLOCK } from "../src/domain/prompts/image.modeBlocks.v1.js";

describe("image prompt mode blocks", () => {
  const base = buildImagePromptV2({
    styleToken: "Aquarelle",
    universe: "forêt magique",
    season: "NOEL",
    childAvatarRef: "enfant aux cheveux bouclés",
    pageData: { sceneIntent: "sécurité" }
  });

  it("adds identity block constraints", () => {
    const prompt = composeImagePromptWithMode(base, "IDENTITY");
    expect(prompt).toContain(IDENTITY_BLOCK);
    expect(prompt).toContain("no distorted face");
    expect(prompt).toContain("Close-up");
  });

  it("adds scenery block constraints", () => {
    const prompt = composeImagePromptWithMode(base, "SCENERY");
    expect(prompt).toContain(SCENERY_BLOCK);
    expect(prompt).toContain("wide shot");
    expect(prompt).toContain("no close-up face");
  });
});
