import { describe, expect, it } from "vitest";
import { buildRegenJobId, isFreeRegen, normalizeRegenIndex } from "../src/orchestration/regeneration.js";

describe("regeneration helpers", () => {
  it("builds stable regen job ids", () => {
    const jobId = buildRegenJobId({
      orderId: "order-1",
      type: "IMAGE",
      indexKey: 7,
      promptHash: "abc123"
    });
    expect(jobId).toBe("regen:order-1:IMAGE:7:abc123");
  });

  it("normalizes story scope to index keys", () => {
    expect(normalizeRegenIndex("STORY", null, "ALL")).toBe(0);
    expect(normalizeRegenIndex("STORY", null, "CLIMAX")).toBe(-1);
  });

  it("enforces free regen limit", () => {
    expect(isFreeRegen(0)).toBe(true);
    expect(isFreeRegen(2)).toBe(true);
    expect(isFreeRegen(3)).toBe(false);
  });
});

