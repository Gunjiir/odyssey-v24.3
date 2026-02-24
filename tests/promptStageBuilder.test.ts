import { describe, expect, it } from "vitest";
import { buildStagePrompt } from "../src/lib/prompting/stagePrompt.js";
import { buildBaseSpec } from "../src/lib/prompting/promptSpec.js";
import { compactSpec } from "../src/lib/prompting/compact.js";
import { buildStoryPrompt } from "../src/domain/generation/promptBuilder.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

const stages = ["outline", "draft", "refine", "title", "backCover"] as const;
const bannedMicroActionPhrases = [
  "avance d'un pas",
  "avance d’un pas",
  "pose un pied ferme",
  "continue d'avancer sous pression",
  "continue d’avancer sous pression"
];

describe("prompt builder v4", () => {
  it("has no duplicate section IDs across stage builds", () => {
    for (const stage of stages) {
      const built = buildStagePrompt(stage, {
        mode: "dev",
        locale: "fr",
        universeCategory: "FOREST"
      });
      const ids = built.meta.sectionIds;
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("contains PROMPT_SPEC_VERSION exactly once", () => {
    const built = buildStagePrompt("draft", { mode: "dev", locale: "fr", universeCategory: "FOREST" });
    expect((built.prompt.match(/PROMPT_SPEC_VERSION/g) ?? []).length).toBe(1);
    expect(built.prompt).toContain("PROMPT_SPEC_VERSION: V4");
  });

  it("does not repeat stacky headers", () => {
    const built = buildStagePrompt("draft", { mode: "dev", locale: "fr", universeCategory: "FOREST" });
    for (const header of ["ROLE:", "GLOBAL CONSTRAINTS", "STORY ENGINE"]) {
      expect((built.prompt.match(new RegExp(header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")) ?? []).length).toBeLessThanOrEqual(1);
    }
  });

  it("prod compaction keeps core, drops examples by default, and stays under max chars", () => {
    process.env.PROMPT_INCLUDE_EXAMPLES_PROD = "false";
    process.env.PROMPT_MAX_CHARS_PROD = "12000";
    const spec = buildBaseSpec({ locale: "fr", universeCategory: "FOREST", outlineText: "example block" });
    const compacted = compactSpec(spec, "prod");
    const coreIds = new Set(spec.sections.filter((s) => s.tier === "core").map((s) => s.id));
    for (const id of coreIds) {
      expect(compacted.sections.some((s) => s.id === id)).toBe(true);
    }
    expect(compacted.sections.some((s) => s.tier === "examples")).toBe(false);
    const built = buildStagePrompt("draft", { mode: "prod", locale: "fr", universeCategory: "FOREST" });
    expect(built.meta.charLen).toBeLessThanOrEqual(12000);
  });

  it("is deterministic for same context", () => {
    const a = buildStagePrompt("draft", {
      mode: "prod",
      locale: "fr",
      universeCategory: "FOREST",
      inputVarsJson: JSON.stringify(sampleGenerationInput)
    });
    const b = buildStagePrompt("draft", {
      mode: "prod",
      locale: "fr",
      universeCategory: "FOREST",
      inputVarsJson: JSON.stringify(sampleGenerationInput)
    });
    expect(a.meta.hash).toBe(b.meta.hash);
  });

  it("legacy and v2 paths both use prompt spec v3 marker", () => {
    const prev = process.env.STORY_PROMPT_VERSION;
    process.env.STORY_PROMPT_VERSION = "v1";
    const legacy = buildStoryPrompt(sampleGenerationInput as any);
    process.env.STORY_PROMPT_VERSION = "v2";
    const v2 = buildStoryPrompt(sampleGenerationInput as any);
    process.env.STORY_PROMPT_VERSION = prev;
    expect(legacy.user).toContain("PROMPT_SPEC_VERSION: V4");
    expect(v2.user).toContain("PROMPT_SPEC_VERSION: V4");
  });

  it("removes explicit micro-action cue lists", () => {
    const built = buildStagePrompt("draft", { mode: "dev", locale: "fr", universeCategory: "FOREST" });
    for (const phrase of bannedMicroActionPhrases) {
      expect(built.prompt.toLowerCase()).not.toContain(phrase.toLowerCase());
    }
    expect(built.prompt).toContain(
      "Show physical progression through varied concrete gestures reflecting the archetype."
    );
  });

  it("does not enforce page-number-specific symbol placements", () => {
    const built = buildStagePrompt("draft", { mode: "dev", locale: "fr", universeCategory: "FOREST" });
    expect(built.prompt).toContain("The central symbol may reappear naturally at emotional turning points");
    expect(built.prompt).not.toMatch(/\bp(4|14|18)\b/i);
    expect(built.prompt).not.toMatch(/\bpage\s*(4|14|18)\b/i);
  });

  it("keeps paragraph rule consistent and removes legacy single-paragraph rule", () => {
    const built = buildStagePrompt("draft", { mode: "dev", locale: "fr", universeCategory: "FOREST" });
    expect(built.prompt).toContain('pages[].text must be 2-3 short paragraphs separated by "\\n\\n"');
    expect(built.prompt).toContain("target 70-110 words per page");
    expect(built.prompt.toLowerCase()).not.toContain("1 short paragraph");
    expect(built.prompt.toLowerCase()).not.toContain("2-4 sentences");
  });

  it("keeps structured output instructions intact", () => {
    const built = buildStagePrompt("draft", { mode: "dev", locale: "fr", universeCategory: "FOREST" });
    expect(built.prompt).toContain("Return strict JSON only.");
    expect(built.prompt).toContain("### output_schema ###");
  });

  it("prod size stays under previous prod baseline cap", () => {
    const baselineCap = 12000;
    const built = buildStagePrompt("draft", { mode: "prod", locale: "fr", universeCategory: "SPACE" });
    expect(built.meta.charLen).toBeLessThanOrEqual(baselineCap);
  });

  it("forces prod mode in production and rejects explicit dev mode", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevPromptMode = process.env.PROMPT_MODE;
    try {
      process.env.NODE_ENV = "production";
      process.env.PROMPT_MODE = "prod";
      const built = buildStagePrompt("draft", { locale: "fr", universeCategory: "FOREST" });
      expect(built.meta.mode).toBe("prod");
      expect(() =>
        buildStagePrompt("draft", { mode: "dev", locale: "fr", universeCategory: "FOREST" })
      ).toThrow("PROMPT_MODE_INVALID");
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      process.env.PROMPT_MODE = prevPromptMode;
    }
  });
});
