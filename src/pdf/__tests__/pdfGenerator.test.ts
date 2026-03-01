import { describe, expect, it } from "vitest";
import { buildBookSpreads, sanitizeAndValidateText } from "../pdfGenerator.js";

const PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/P4pWlQAAAABJRU5ErkJggg==";

describe("Book PDF generator helpers", () => {
  it("groups 24 story pages into 12 spreads", async () => {
    const storyPages = Array.from({ length: 24 }, (_, index) => ({
      page: index + 1,
      text: `Paragraphe ${index + 1}.\n\nUn detail de scene ${index + 1}.`
    }));
    const imageResults = Array.from({ length: 12 }, (_, index) => ({
      page: index + 1,
      url: PNG_DATA_URL
    }));

    const spreads = await buildBookSpreads({ storyPages, imageResults });

    expect(spreads).toHaveLength(12);
    expect(spreads[0].paragraphs).toHaveLength(4);
    expect(spreads[11].index).toBe(12);
  });

  it("rejects directive leakage", () => {
    expect(() => sanitizeAndValidateText("Output JSON only.\n\nL'enfant avance.")).toThrow(
      /FAILED_TEXT_QUALITY/
    );
  });

  it("rejects English leakage", () => {
    expect(() => sanitizeAndValidateText("The rhythm softens steadily.\n\nL'enfant avance.")).toThrow(
      /FAILED_TEXT_QUALITY/
    );
  });

  it("throws when an image asset is missing", async () => {
    await expect(
      buildBookSpreads({
        storyPages: Array.from({ length: 12 }, (_, index) => ({
          page: index + 1,
          text: `Etape ${index + 1}.\n\nL'enfant choisit un chemin ${index + 1}.`
        })),
        imageResults: Array.from({ length: 12 }, (_, index) => ({
          page: index + 1,
          url: index === 3 ? "C:\\missing\\spread-04.png" : PNG_DATA_URL
        }))
      })
    ).rejects.toThrow(/FAILED_ASSETS_MISSING/);
  });
});
