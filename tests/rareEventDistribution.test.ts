import { describe, expect, it } from "vitest";
import { computeRareTier } from "../src/domain/story/rareEventEngine.js";

describe("rare event distribution", () => {
  it("stays within expected bounds", () => {
    let legendary = 0;
    let mythic = 0;
    for (let i = 0; i < 1000; i += 1) {
      const tier = computeRareTier(`order_${i}:seed`);
      if (tier === "LEGENDARY") legendary += 1;
      if (tier === "MYTHIC") mythic += 1;
    }
    expect(legendary).toBeGreaterThan(1);
    expect(legendary).toBeLessThan(25);
    expect(mythic).toBeGreaterThan(5);
    expect(mythic).toBeLessThan(45);
  });
});
