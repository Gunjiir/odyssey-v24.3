import { describe, expect, it } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import { buildStoryPromptV2, STORY_PROMPT_VERSION } from "../src/domain/prompts/story.master.v2.js";

describe("story prompt v2", () => {
  it("includes key constraints and is deterministic", () => {
    const promptA = buildStoryPromptV2({ generationInput: sampleGenerationInput });
    const promptB = buildStoryPromptV2({ generationInput: sampleGenerationInput });

    expect(promptA.system).toContain("ODYSSEY_ENGINE");
    expect(promptA.user).toContain(`STORY MASTER PROMPT ${STORY_PROMPT_VERSION}`);
    expect(promptA.user).toContain("6-volume");
    expect(promptA.user).toContain("COCON: max 1");
    expect(promptA.user).toContain("externalChallenge");
    expect(promptA.user).toContain("internalChallenge");
    expect(promptA.user).toContain("Avoid moralizing");
    expect(promptA.user).toBe(promptB.user);
  });
});
