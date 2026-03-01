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

  it("renders premium wrap html with synopsis, spine, and QR", () => {
    const spec = getCoverWrapSpec({ productType: "BOOK_A4", totalPages: 24 });
    const html = renderWrapCoverHtml({
      spec,
      productType: "BOOK_A4",
      storyTitle: "Cap vers la lisiere",
      workbookTitle: "Lisiere - Cahier d'activites",
      spineTitle: "Cap vers la lisiere",
      childFirstName: "Lina",
      subtitle: "Une odyssee pour Lina",
      bookBackBlurb:
        "Lina avance au bord d'un passage secret, la lumiere devant elle et le doute juste derriere.\n\nChaque souffle modifie sa facon d'ecouter ce monde plus vaste qu'avant.\n\nUne force nouvelle commence a se dessiner sans tout reveler encore.",
      workbookBackBlurb: "Exercices progressifs.",
      backTagline: "Une lumiere discrete garde le cap.",
      siteUrl: "www.odyssey.example",
      qrImageDataUrl: "data:image/png;base64,AA==",
      frontImageUrl: "https://assets.example/front.png",
      backImageUrl: "https://assets.example/back.png",
      accentColor: "#2E5D44",
      spineColor: "#EFE6D4",
      copyrightLine: "(c) ODYSSEY 2026"
    });

    expect(html).toContain(`@page { size: ${spec.totalWidthMm}mm ${spec.totalHeightMm}mm;`);
    expect(html).toContain('class="panel spine"');
    expect(html).toContain('class="spine-title"');
    expect(html).toContain('class="subtitle-name"');
    expect(html).toContain("Synopsis");
    expect(html).toContain("Scannez pour retrouver votre bibliotheque.");
    expect(html).toContain('class="front-image" src="https://assets.example/front.png"');
    expect(html).toContain('class="back-image" src="https://assets.example/back.png"');
    expect(html.indexOf('class="panel front')).toBeLessThan(html.indexOf('class="panel back'));
  });
});
