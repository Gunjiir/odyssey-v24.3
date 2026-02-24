import { describe, expect, it } from "vitest";
import { mmToPt, pageSizeWithBleedMm, BOOK_INTERIOR_SPEC, WORKBOOK_INTERIOR_SPEC } from "../src/domain/pdf/spec.js";
import { renderBookA5Html } from "../src/pdf/templates/bookA5.js";
import { renderActivityA4Html } from "../src/pdf/templates/activityA4.js";

describe("pdf spec helpers", () => {
  it("converts mm to points", () => {
    const pt = mmToPt(25.4);
    expect(Math.round(pt)).toBe(72);
  });

  it("computes page size with bleed", () => {
    const size = pageSizeWithBleedMm(BOOK_INTERIOR_SPEC.trimMm, BOOK_INTERIOR_SPEC.bleedMm);
    expect(size.width).toBe(BOOK_INTERIOR_SPEC.trimMm.width + BOOK_INTERIOR_SPEC.bleedMm * 2);
    expect(size.height).toBe(BOOK_INTERIOR_SPEC.trimMm.height + BOOK_INTERIOR_SPEC.bleedMm * 2);
  });

  it("matches Gelato print sizes for A4 book and A5 workbook", () => {
    const book = pageSizeWithBleedMm(BOOK_INTERIOR_SPEC.trimMm, BOOK_INTERIOR_SPEC.bleedMm);
    const workbook = pageSizeWithBleedMm(WORKBOOK_INTERIOR_SPEC.trimMm, WORKBOOK_INTERIOR_SPEC.bleedMm);
    expect(book).toEqual({ width: 216, height: 303 });
    expect(workbook).toEqual({ width: 154, height: 216 });
  });
});

describe("pdf templates", () => {
  it("uses full-bleed image framing", () => {
    const html = renderBookA5Html({
      pages: [{ page: 1, text: "Hello" }],
      imageByPage: new Map([[1, "https://example.test/image.png"]])
    });
    expect(html).toContain("object-fit: cover");
    expect(html).toContain("@page { size:");
    expect(html).toContain("margin: 0;");
  });

  it("sets correct A4 page size with bleed", () => {
    const html = renderActivityA4Html({
      pages: [{ page: 1, instructions: "Do it" }],
      imageByPage: new Map()
    });
    const expectedWidth = WORKBOOK_INTERIOR_SPEC.trimMm.width + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
    const expectedHeight = WORKBOOK_INTERIOR_SPEC.trimMm.height + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
    expect(html).toContain(`@page { size: ${expectedWidth}mm ${expectedHeight}mm;`);
  });
});
