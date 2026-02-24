import { describe, expect, it, vi } from "vitest";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import { normalizeStoryOutput } from "../src/domain/generation/normalizeStoryOutput.js";
import { checkStoryInvariants } from "../src/domain/generation/storyInvariants.js";

describe("story invariants", () => {
  it("passes invariants on DEV_SIM stub output", async () => {
    vi.resetModules();
    process.env.ODYSSEY_SIM_MODE = "true";
    process.env.LLM_PROVIDER = "mock";
    process.env.LLM_USE_STRUCTURED_OUTPUTS = "false";
    process.env.STORY_PROMPT_VERSION = "v2";
    process.env.DATABASE_URL = "postgres://dev/db";
    process.env.REDIS_URL = "redis://localhost:6379";

    const { generateStory } = await import("../src/domain/generation/flowA_story.js");
    const story = await generateStory({ generationInput: sampleGenerationInput });
    const normalized = normalizeStoryOutput(story);
    const result = checkStoryInvariants(normalized, sampleGenerationInput);
    expect(result.ok).toBe(true);
  });
});
