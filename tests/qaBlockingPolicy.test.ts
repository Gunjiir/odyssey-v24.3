import { describe, expect, it } from "vitest";
import { isBlockingQaIssue } from "../src/domain/story/qa/loop.js";

describe("qa blocking policy", () => {
  it("keeps product/safety issues blocking", () => {
    expect(isBlockingQaIssue({ code: "WORD_UNDER_MIN" as const })).toBe(true);
    expect(isBlockingQaIssue({ code: "WORD_OVER_MAX" as const })).toBe(true);
    expect(isBlockingQaIssue({ code: "META_TEXT_LEAK" as const })).toBe(true);
    expect(isBlockingQaIssue({ code: "LANGUAGE_LEAK_FR" as const })).toBe(true);
  });

  it("downgrades literary heuristics to non-blocking", () => {
    expect(isBlockingQaIssue({ code: "ENDING_SUBTLE_OPENING_MISSING" as const })).toBe(false);
    expect(isBlockingQaIssue({ code: "UNIVERSE_COHESION_WEAK" as const })).toBe(false);
    expect(isBlockingQaIssue({ code: "ARCHETYPE_BEHAVIOR_GENERIC" as const })).toBe(false);
    expect(isBlockingQaIssue({ code: "SYMBOL_LOW_OCCURRENCE" as const })).toBe(false);
  });
});
