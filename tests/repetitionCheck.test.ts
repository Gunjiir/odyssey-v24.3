import { describe, expect, it } from "vitest";
import { computeRepetitionScore } from "../src/domain/story/repetitionCheck.js";

describe("repetition check", () => {
  it("flags repetitive text", () => {
    const repetitive = Array.from({ length: 30 }, () => "calme et doux").join(" ");
    const score = computeRepetitionScore([repetitive]);
    expect(score).toBeGreaterThan(0.2);
  });

  it("does not over-flag varied text", () => {
    const varied = [
      "Un matin calme ouvre la porte du jardin.",
      "Une riviere douce avance sous la lumiere.",
      "Un ami arrive avec une idee nouvelle.",
      "Le chemin change et les gestes sont differents."
    ];
    const score = computeRepetitionScore(varied);
    expect(score).toBeLessThan(0.2);
  });
});
