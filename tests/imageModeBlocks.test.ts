import { describe, expect, it } from "vitest";
import {
  IDENTITY_BLOCK,
  SCENERY_BLOCK
} from "../src/domain/prompts/image.modeBlocks.v1.js";

describe("image mode blocks", () => {
  it("IDENTITY includes anti-warp and close-up allowance", () => {
    expect(IDENTITY_BLOCK).toContain("no distorted face");
    expect(IDENTITY_BLOCK.toLowerCase()).toContain("close-up");
  });

  it("SCENERY includes wide shot and no close-up", () => {
    expect(SCENERY_BLOCK.toLowerCase()).toContain("wide shot");
    expect(SCENERY_BLOCK.toLowerCase()).toContain("no close-up");
  });
});
