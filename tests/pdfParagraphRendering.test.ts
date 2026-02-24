import { describe, expect, it } from "vitest";
import { createPDFProvider, paragraphizePdfText } from "../src/providers/pdf.js";

describe("pdf paragraph rendering", () => {
  it("keeps multiple paragraphs when text already has blank lines", () => {
    const paragraphs = paragraphizePdfText(
      "Le heros traverse la clairiere.\n\nIl ecoute la riviere et avance."
    );
    expect(paragraphs).toHaveLength(2);
    expect(paragraphs[0]).toContain("clairiere");
    expect(paragraphs[1]).toContain("riviere");
  });

  it("auto-paragraphs plain text into at least two paragraphs", () => {
    const paragraphs = paragraphizePdfText(
      "Le heros avance dans le sentier et regarde les traces. Il respire lentement et reste concentre."
    );
    expect(paragraphs.length).toBeGreaterThanOrEqual(2);
    expect(paragraphs.length).toBeLessThanOrEqual(3);
  });

  it("removes badge and reward wording from final PDF text", async () => {
    const provider = createPDFProvider({ provider: "mock" });
    const pdf = await provider.generate(
      "Mon histoire",
      "The hero wins a badge and a recompense. Il observe la foret puis avance."
    );
    const text = pdf.toString("utf8");
    expect(text).not.toMatch(/\bbadge\b/i);
    expect(text).not.toMatch(/\bm[ée]daille\b/i);
    expect(text).not.toMatch(/\br[ée]compense\b/i);
    expect(text).not.toMatch(/\bc(?:oe|oeu|\u0153)ur vaillant\b/i);
  });
});
