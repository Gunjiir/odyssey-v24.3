import { describe, expect, it } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";
process.env.GELATO_BOOK_PRODUCT_UID = process.env.GELATO_BOOK_PRODUCT_UID ?? "uid-book-a4";
process.env.GELATO_WORKBOOK_PRODUCT_UID = process.env.GELATO_WORKBOOK_PRODUCT_UID ?? "uid-workbook-a5";

const { buildGelatoItems, getGelatoProductUid } = await import(
  "../src/providers/print/integrations/gelato/catalog.js"
);

describe("gelato catalog mapping", () => {
  it("maps BOOK_A4 and WORKBOOK_A5 product UIDs", () => {
    expect(getGelatoProductUid({ productType: "BOOK_A4" })).toBe("uid-book-a4");
    expect(getGelatoProductUid({ productType: "WORKBOOK_A5" })).toBe("uid-workbook-a5");
  });

  it("rejects non-http print file URLs", () => {
    expect(() =>
      buildGelatoItems({
        productType: "BOOK",
        bookPdfUrl: "orders/o1/pdf/book-interior.pdf",
        quantity: 1
      })
    ).toThrow(/absolute http\(s\) URL/i);
  });

  it("builds payload with external PDF URL", () => {
    const items = buildGelatoItems({
      productType: "WORKBOOK",
      workbookPdfUrl: "https://cdn.example.test/orders/o1/workbook.pdf",
      quantity: 1
    });
    expect(items).toHaveLength(1);
    expect(items[0].productUid).toBe("uid-workbook-a5");
    expect(items[0].files[0].url).toBe("https://cdn.example.test/orders/o1/workbook.pdf");
  });
});
