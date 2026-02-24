import { describe, expect, it } from "vitest";
import { buildContinuityBlock } from "../src/domain/generation/continuity.js";
import { buildLockedPromptV1 } from "../src/domain/generation/promptBuilder.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe("volume continuity prompt", () => {
  it("does not inject canon for volume 1", () => {
    const input = clone(sampleGenerationInput);
    input.volumeNumber = 1;
    const block = buildContinuityBlock({ volumeNumber: 1 });
    const prompt = buildLockedPromptV1(input, undefined, block);
    expect(block).toBe("");
    expect(prompt.user).not.toContain("CANON SUMMARY");
  });

  it("injects canon for volume 2 with standalone arc rules", () => {
    const input = clone(sampleGenerationInput);
    input.volumeNumber = 2;
    const block = buildContinuityBlock({
      volumeNumber: 2,
      canonSummary: "A gentle canon summary.",
      canonFacts: { magicalTool: "lantern", symbol: "spiral" }
    });
    const prompt = buildLockedPromptV1(input, undefined, block);
    expect(block).toContain("STANDALONE RULES");
    expect(prompt.user).toContain("Introduce a NEW central challenge");
    expect(prompt.user).toContain("Include a clear climax before the resolution");
    expect(prompt.user).toContain("Resolve it fully before the final page");
    expect(prompt.user).toContain("A gentle canon summary.");
  });

  it("avoids recap language", () => {
    const input = clone(sampleGenerationInput);
    input.volumeNumber = 2;
    const block = buildContinuityBlock({
      volumeNumber: 2,
      canonSummary: "Canon summary.",
      canonFacts: { magicalTool: "lantern" }
    });
    const prompt = buildLockedPromptV1(input, undefined, block);
    const lowered = prompt.user.toLowerCase();
    expect(lowered).not.toContain("précédemment");
    expect(lowered).not.toContain("comme vu dans");
    expect(lowered).not.toContain("récap");
  });
});

