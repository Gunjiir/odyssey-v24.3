import { describe, expect, it } from "vitest";
import { validateGenerationInput } from "../src/domain/generation/validateGenerationInput.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe("validateGenerationInput", () => {
  it("rejects invalid enums", () => {
    const bad = clone(sampleGenerationInput);
    bad.visual.style = "bad_style" as any;
    expect(() => validateGenerationInput(bad)).toThrow(/INPUT_INVALID/);
  });

  it("rejects invalid PEGI level", () => {
    const bad = clone(sampleGenerationInput);
    bad.safety.pegiLevel = 5 as any;
    expect(() => validateGenerationInput(bad)).toThrow(/INPUT_INVALID/);
  });
});
