import { describe, expect, it } from "vitest";
import { imageBaseV1, imageIdentityV1, imageSceneryV1 } from "../src/domain/prompts/index.js";

const IDENTITY_BLOCK_MARKER = "IDENTITY CONSTRAINTS";
const SCENERY_BLOCK_MARKER = "SCENERY CONSTRAINTS";

describe("image prompt composition", () => {
  it("identity template includes base + identity block", () => {
    expect(imageIdentityV1.TEMPLATE).toContain(imageBaseV1.TEMPLATE);
    expect(imageIdentityV1.TEMPLATE).toContain(IDENTITY_BLOCK_MARKER);
  });

  it("scenery template includes base + scenery block", () => {
    expect(imageSceneryV1.TEMPLATE).toContain(imageBaseV1.TEMPLATE);
    expect(imageSceneryV1.TEMPLATE).toContain(SCENERY_BLOCK_MARKER);
  });
});

