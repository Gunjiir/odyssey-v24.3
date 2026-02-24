import { describe, expect, it } from "vitest";
import { getCoverWrapSpec } from "../src/domain/pdf/spec.js";
import { renderWrapCoverHtml } from "../src/pdf/templates/coverWrap.js";

describe("cover wrap spec", () => {
  it("computes stable dimensions for A4 book and A5 workbook", () => {
    const book = getCoverWrapSpec({ productType: "BOOK_A4", totalPages: 24 });
    expect(book.spineMm).toBe(1.2);
    expect(book.totalWidthMm).toBeCloseTo(427.2, 3);
    expect(book.totalHeightMm).toBe(303);

    const workbook = getCoverWrapSpec({ productType: "WORKBOOK_A5", totalPages: 50 });
    expect(workbook.spineMm).toBe(2.5);
    expect(workbook.totalWidthMm).toBeCloseTo(304.5, 3);
    expect(workbook.totalHeightMm).toBe(216);
  });

  it("renders wrap html with expected @page size", () => {
    const spec = getCoverWrapSpec({ productType: "BOOK_A4", totalPages: 24 });
    const html = renderWrapCoverHtml({
      spec,
      productType: "BOOK_A4",
      storyTitle: "Cap vers la lisiere",
      workbookTitle: "Lisiere - Cahier d'activites",
      childFirstName: "Lina",
      subtitle: "Une odyssee pour Lina",
      bookBackBlurb: "Lina avance.\nLe cap revient.",
      workbookBackBlurb: "Exercices progressifs.",
      siteUrl: "odyssey.example",
      qrImageDataUrl: "data:image/png;base64,AA==",
      accentColor: "#2E5D44",
      spineColor: "#EFE6D4",
      copyrightLine: "© ODYSSEY 2026"
    });
    expect(html).toContain(`@page { size: ${spec.totalWidthMm}mm ${spec.totalHeightMm}mm;`);
    expect(html).toContain('class="panel spine"');
    expect(html).toContain("Scannez pour retrouver votre bibliotheque.");
  });
});

