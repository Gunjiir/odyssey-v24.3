import { describe, expect, it } from "vitest";
import { getTypographyProfile, getUniverseAccentColor } from "../src/providers/pdf.js";

describe("pdf book layout helpers", () => {
  it("returns stable accent colors by universe", () => {
    expect(getUniverseAccentColor("FOREST")).toBe("#2E5D44");
    expect(getUniverseAccentColor("OCEAN")).toBe("#1E3D66");
    expect(getUniverseAccentColor("SPACE")).toBe("#1C2340");
    expect(getUniverseAccentColor("DESERT")).toBe("#A56A2A");
    expect(getUniverseAccentColor("UNKNOWN_WORLD")).toBe("#D8B85A");
  });

  it("returns expected age typography profiles", () => {
    expect(getTypographyProfile(4)).toEqual({
      fontSize: 46,
      lineGap: 12,
      columnRatio: 0.65,
      paragraphSpacing: 18
    });
    expect(getTypographyProfile(7)).toEqual({
      fontSize: 38,
      lineGap: 9,
      columnRatio: 0.6,
      paragraphSpacing: 14
    });
    expect(getTypographyProfile(9)).toEqual({
      fontSize: 33,
      lineGap: 7,
      columnRatio: 0.58,
      paragraphSpacing: 12
    });
  });
});
