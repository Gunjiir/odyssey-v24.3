import { describe, expect, it } from "vitest";
import { buildPrompt, PromptBuildError } from "../src/domain/prompts/promptBuilder.js";

describe("PromptBuilder", () => {
  it("throws when variable is missing", () => {
    expect(() =>
      buildPrompt({
        templateId: "image_scenery",
        version: "v1",
        context: { variables: { VISUAL_STYLE: "x" } }
      })
    ).toThrow(PromptBuildError);
  });
});

