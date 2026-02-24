import { describe, expect, it } from "vitest";
import { UNIVERSE_IDS } from "../src/domain/catalogs/universe.js";
import { getUniverseSymbolField } from "../src/domain/story/symbols/universeSymbols.js";
import { selectSymbolPair } from "../src/domain/story/symbols/selectSymbols.js";
import { planSymbolUsage } from "../src/domain/story/symbols/planSymbolUsage.js";
import { validateSymbols } from "../src/domain/story/symbols/validateSymbols.js";

describe("SymbolEngine", () => {
  it("returns non-empty symbol fields for all FR universes and fallback", () => {
    for (const universeId of UNIVERSE_IDS) {
      const field = getUniverseSymbolField(universeId, "fr");
      expect(field.obstacle.length).toBeGreaterThan(0);
      expect(field.direction.length).toBeGreaterThan(0);
    }
    const fallback = getUniverseSymbolField("UNKNOWN_WORLD", "fr");
    expect(fallback.obstacle.length).toBeGreaterThan(0);
    expect(fallback.direction.length).toBeGreaterThan(0);
  });

  it("selectSymbolPair is deterministic for a given seed", () => {
    const first = selectSymbolPair({
      universeId: "FOREST",
      fearLabel: "dark corridor",
      locale: "fr",
      seed: "order-42"
    });
    const second = selectSymbolPair({
      universeId: "FOREST",
      fearLabel: "dark corridor",
      locale: "fr",
      seed: "order-42"
    });
    expect(second).toEqual(first);
  });

  it("biases dark fear in FOREST toward ombre/brume with deterministic seeds", () => {
    const seeds = ["seed-a", "seed-b", "seed-c", "seed-d", "seed-e"];
    for (const seed of seeds) {
      const pair = selectSymbolPair({
        universeId: "FOREST",
        fearLabel: "darkness at night",
        locale: "fr",
        seed
      });
      expect(pair.obstacleSymbol).toMatch(/ombre|brume/i);
    }
  });

  it("planSymbolUsage respects caps and avoids consecutive pages", () => {
    const plan = planSymbolUsage();
    expect(plan.obstaclePages.length).toBeGreaterThanOrEqual(1);
    expect(plan.obstaclePages.length).toBeLessThanOrEqual(3);
    expect(plan.directionPages.length).toBeGreaterThanOrEqual(1);
    expect(plan.directionPages.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < plan.obstaclePages.length; i += 1) {
      expect(plan.obstaclePages[i]).toBeGreaterThan(plan.obstaclePages[i - 1] + 1);
    }
    for (let i = 1; i < plan.directionPages.length; i += 1) {
      expect(plan.directionPages[i]).toBeGreaterThan(plan.directionPages[i - 1] + 1);
    }
  });

  it("validateSymbols catches overuse, consecutive use, missing ending echo, and explained symbolism", () => {
    const pages = Array.from({ length: 24 }, (_, index) => ({
      page: index + 1,
      text: `Page ${index + 1} scene text.`
    }));
    pages[0].text = "La brume revient.";
    pages[1].text = "Encore la brume.";
    pages[2].text = "La brume bloque le sentier.";
    pages[3].text = "La brume reste la, avec la clairiere.";
    pages[9].text = "Ce passage represente une lecon.";

    const issues = validateSymbols({
      story: pages,
      symbolPair: {
        obstacleSymbol: "brume",
        directionSymbol: "clairiere",
        variationNotes: {
          allowedAlternates: ["sentier"],
          avoidPhrases: []
        }
      },
      usagePlan: {
        obstaclePages: [8, 14, 20],
        directionPages: [4, 18, 24],
        endingMode: "direction"
      }
    });

    const codes = issues.map((issue) => issue.code);
    expect(codes).toContain("SYMBOL_OBSTACLE_COUNT_INVALID");
    expect(codes).toContain("SYMBOL_OBSTACLE_CONSECUTIVE");
    expect(codes).toContain("SYMBOL_DIRECTION_LATE_MISSING");
    expect(codes).toContain("SYMBOL_ENDING_ECHO_MISSING");
    expect(codes).toContain("SYMBOL_EXPLAINED");
  });
});
