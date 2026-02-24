import { describe, expect, it } from "vitest";
import { buildStoryRenderItems, placeImageWithFallback } from "../src/providers/pdf.js";

describe("pdf provider diagnostics", () => {
  it("marks missing image URLs and still places a placeholder image", async () => {
    const { items, manifestPages } = buildStoryRenderItems({
      storyPages: [{ page: 1, text: "Texte page 1" }],
      totalPages: 24,
      placeholderPath: "placeholder://local"
    });
    const firstItem = items[0];
    const firstManifest = manifestPages[0];
    expect(firstManifest.imageStatus).toBe("PLACEHOLDER_MISSING_URL");

    await placeImageWithFallback({
      item: firstItem,
      manifestPage: firstManifest,
      placeholderPath: "placeholder://local",
      deps: {
        loadImage: async (source) => ({
          buffer: Buffer.from("fake-image"),
          resolvedPath: source
        }),
        drawImage: () => {},
        drawRectFallback: () => {}
      }
    });

    expect(firstManifest.placedInPdf).toBe(true);
    expect(firstManifest.placement).toBe("PLACEHOLDER");
    expect(manifestPages).toHaveLength(24);
  });

  it("falls back to placeholder when primary image placement fails", async () => {
    const { items, manifestPages } = buildStoryRenderItems({
      storyPages: [{ page: 1, text: "Page", imageUrl: "https://example.test/scene.jpg" }],
      totalPages: 24,
      placeholderPath: "placeholder://local"
    });
    const firstItem = items[0];
    const firstManifest = manifestPages[0];
    let drawCalls = 0;

    await placeImageWithFallback({
      item: firstItem,
      manifestPage: firstManifest,
      placeholderPath: "placeholder://local",
      deps: {
        loadImage: async (source) => ({
          buffer: Buffer.from("fake-image"),
          resolvedPath: source
        }),
        drawImage: () => {
          drawCalls += 1;
          if (drawCalls === 1) {
            throw new Error("primary image draw failed");
          }
        },
        drawRectFallback: () => {}
      }
    });

    expect(drawCalls).toBe(2);
    expect(firstManifest.imageStatus).toBe("PLACEHOLDER_PLACEMENT_FAILED");
    expect(firstManifest.placedInPdf).toBe(true);
    expect(firstManifest.placement).toBe("PLACEHOLDER");
    expect(firstManifest.error).toContain("PDF_IMAGE_DRAW_FAILED");
  });

  it("always creates a 24-entry manifest when story pages are preflighted", () => {
    const { manifestPages } = buildStoryRenderItems({
      storyPages: [{ page: 99, text: "bad page mapping" }],
      totalPages: 24,
      placeholderPath: "placeholder://local"
    });
    expect(manifestPages).toHaveLength(24);
    expect(manifestPages[0].imageStatus).toBe("PLACEHOLDER_MAPPING_MISMATCH");
    expect(manifestPages[23].pageNumber).toBe(24);
  });
});
