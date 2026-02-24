import { describe, expect, it } from "vitest";
import { coverRect, parseInlineItalics, splitParagraphs, stripInlineItalicsMarkers } from "../src/pdf/layout.js";

describe("pdf layout helpers", () => {
  it("coverRect covers target area and keeps centered crop", () => {
    const rect = coverRect(1200, 800, 600, 900);
    expect(rect.drawW).toBeGreaterThanOrEqual(600);
    expect(rect.drawH).toBeGreaterThanOrEqual(900);
    expect(rect.x).toBeLessThanOrEqual(0);
    expect(rect.y).toBeLessThanOrEqual(0);
  });

  it("splitParagraphs respects blank-line paragraph breaks", () => {
    const paragraphs = splitParagraphs("First paragraph.\n\nSecond paragraph.\n\n  Third paragraph. ");
    expect(paragraphs).toHaveLength(3);
    expect(paragraphs[0]).toBe("First paragraph.");
    expect(paragraphs[2]).toBe("Third paragraph.");
  });

  it("parses inline italics spans safely", () => {
    const segments = parseInlineItalics("Hello *one step* today");
    expect(segments).toEqual([
      { text: "Hello ", italic: false },
      { text: "one step", italic: true },
      { text: " today", italic: false }
    ]);
    expect(stripInlineItalicsMarkers("Hello *one step* today")).toBe("Hello one step today");
  });

  it("keeps raw text on malformed italic markers", () => {
    const malformed = parseInlineItalics("Hello *broken today");
    expect(malformed).toEqual([{ text: "Hello *broken today", italic: false }]);
    const nested = parseInlineItalics("Look **here** now");
    expect(nested).toEqual([{ text: "Look **here** now", italic: false }]);
  });
});
