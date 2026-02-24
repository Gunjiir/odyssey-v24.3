import { describe, expect, it } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
const { buildVariationPack, formatVariationBlock } = await import(
  "../src/domain/variation/variationPack.js"
);
const { computeStoryFingerprint } = await import("../src/domain/variation/fingerprint.js");
const { resolveSeedWithHistory } = await import("../src/services/variationService.js");

describe("variation pack", () => {
  it("builds expected sizes for a 12-page story", () => {
    const pack = buildVariationPack({
      seed: "seed-12",
      totalPages: 12,
      ageMode: "COCON",
      universeId: "FOREST",
      seasonId: null
    });
    expect(pack.externalChallengesByPage).toHaveLength(12);
    expect(pack.internalChallengesByPage).toHaveLength(12);
    expect(pack.setPieces).toHaveLength(6);
    expect(pack.setPiecesByPage).toHaveLength(12);
    expect(pack.secondaryCharacters.length).toBeGreaterThanOrEqual(3);
    expect(pack.secondaryCharacters.length).toBeLessThanOrEqual(5);
    expect(pack.closingTakeaway).toBeTruthy();
  });

  it("rerolls seed once when fingerprint collides", () => {
    const baseSeed = "seed-collision";
    const buildPack = (seed: string) =>
      buildVariationPack({
        seed,
        totalPages: 12,
        ageMode: "ACTION",
        universeId: "FOREST",
        seasonId: null
      });
    const first = buildPack(baseSeed);
    const history = new Set([computeStoryFingerprint(first)]);
    const result = resolveSeedWithHistory({ seed: baseSeed, history, buildPack });
    expect(result.rerolled).toBe(true);
    expect(result.seedUsed).not.toBe(baseSeed);
  });

  it("does not include PII in variation block", () => {
    const pack = buildVariationPack({
      seed: "seed-pii",
      totalPages: 12,
      ageMode: "HEROIQUE",
      universeId: "FOREST",
      seasonId: null
    });
    const block = formatVariationBlock(pack);
    expect(block).not.toContain("alice@example.com");
    expect(block.toLowerCase()).not.toContain("alice");
  });
});
