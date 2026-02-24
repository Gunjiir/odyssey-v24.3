import { describe, expect, it, vi, beforeEach } from "vitest";

describe("image plan", () => {
  it("assertImagePlan passes and maps 7 identity pages", async () => {
    const mod = await import("../src/config/imagePlan.js");
    expect(() => mod.assertImagePlan()).not.toThrow();
    let identityCount = 0;
    for (let i = 0; i < mod.STORY_IMAGE_PAGES_TOTAL; i += 1) {
      if (mod.getImageModeForStoryPage(i) === "IDENTITY") identityCount += 1;
    }
    expect(identityCount).toBe(mod.IDENTITY_IMAGE_COUNT);
  });

  it("uses replicate for identity and openai_image for scenery in SIM", async () => {
    vi.resetModules();
    process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
    process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
    process.env.ODYSSEY_SIM_MODE = "true";
    process.env.AI_SIM_MODE = "true";
    process.env.IMAGE_IDENTITY_REPLICATE_ENABLED = "true";
    const providers = await import("../src/providers/image/imageProvider.js");
    const identity = providers.createIdentityProvider();
    const scenery = providers.createSceneryProvider();
    expect(identity.name).toBe("replicate");
    expect(scenery.name).toBe("openai_image");
  });
});
