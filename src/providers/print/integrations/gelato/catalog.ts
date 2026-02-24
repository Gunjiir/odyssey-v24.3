import { env } from "../../../../infra/env.js";

export type GelatoProductType = "BOOK_A4" | "WORKBOOK_A5";

export function getGelatoProductUid(params: {
  productType: GelatoProductType;
  binding?: string;
  paper?: string;
}) {
  if (params.productType === "BOOK_A4") {
    return env.GELATO_BOOK_PRODUCT_UID ?? "";
  }
  return env.GELATO_WORKBOOK_PRODUCT_UID ?? "";
}

function assertHttpPdfUrl(url: string, label: string) {
  const trimmed = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error(`${label} must be an absolute http(s) URL`);
  }
  if (
    env.NODE_ENV === "production" &&
    /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(trimmed)
  ) {
    throw new Error(`${label} must be publicly reachable (localhost is not allowed)`);
  }
  return trimmed;
}

export function buildGelatoItems(params: {
  productType: "BOOK" | "WORKBOOK" | "PACK";
  bookPdfUrl?: string | null;
  workbookPdfUrl?: string | null;
  quantity: number;
}) {
  const items = [];
  if (params.productType === "BOOK") {
    const productUid = getGelatoProductUid({ productType: "BOOK_A4" });
    if (!productUid || productUid.trim() === "") {
      throw new Error("GELATO productUid missing for BOOK");
    }
    if (!params.bookPdfUrl) {
      throw new Error("bookPdfUrl missing for print");
    }
    const bookPdfUrl = assertHttpPdfUrl(params.bookPdfUrl, "bookPdfUrl");
    items.push({
      itemReferenceId: "book-interior",
      productUid,
      quantity: params.quantity,
      files: [{ type: "print", url: bookPdfUrl }]
    });
  } else if (params.productType === "WORKBOOK") {
    const productUid = getGelatoProductUid({ productType: "WORKBOOK_A5" });
    if (!productUid || productUid.trim() === "") {
      throw new Error("GELATO productUid missing for WORKBOOK");
    }
    if (!params.workbookPdfUrl) {
      throw new Error("workbookPdfUrl missing for print");
    }
    const workbookPdfUrl = assertHttpPdfUrl(params.workbookPdfUrl, "workbookPdfUrl");
    items.push({
      itemReferenceId: "workbook-interior",
      productUid,
      quantity: params.quantity,
      files: [{ type: "print", url: workbookPdfUrl }]
    });
  } else if (params.productType === "PACK") {
    const bookUid = getGelatoProductUid({ productType: "BOOK_A4" });
    const workbookUid = getGelatoProductUid({ productType: "WORKBOOK_A5" });
    if (!bookUid || !workbookUid) {
      throw new Error("GELATO productUid missing for PACK");
    }
    if (!params.bookPdfUrl || !params.workbookPdfUrl) {
      throw new Error("pack requires both bookPdfUrl and workbookPdfUrl");
    }
    const bookPdfUrl = assertHttpPdfUrl(params.bookPdfUrl, "bookPdfUrl");
    const workbookPdfUrl = assertHttpPdfUrl(params.workbookPdfUrl, "workbookPdfUrl");
    items.push({
      itemReferenceId: "book-interior",
      productUid: bookUid,
      quantity: params.quantity,
      files: [{ type: "print", url: bookPdfUrl }]
    });
    items.push({
      itemReferenceId: "workbook-interior",
      productUid: workbookUid,
      quantity: params.quantity,
      files: [{ type: "print", url: workbookPdfUrl }]
    });
  }
  return items;
}
