import { describe, expect, it } from "vitest";
import { detectFrenchDrift } from "../src/domain/generation/languageDriftGuard.js";

describe("languageDriftGuard", () => {
  it("detects french drift", () => {
    const fr = "le heros et la foret est dans la maison et la nuit";
    expect(detectFrenchDrift(fr)).toBe(true);
  });

  it("does not flag english text", () => {
    const en = "The hero walks in the forest with calm courage.";
    expect(detectFrenchDrift(en)).toBe(false);
  });
});
