import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";
process.env.PRINT_ENABLED = "true";
process.env.GELATO_BOOK_PRODUCT_UID = process.env.GELATO_BOOK_PRODUCT_UID ?? "uid-book-a4";
process.env.GELATO_WORKBOOK_PRODUCT_UID = process.env.GELATO_WORKBOOK_PRODUCT_UID ?? "uid-workbook-a5";

const createOrderMock = vi.fn(async () => ({ id: "gelato_o1", status: "created" }));
const findUniqueMock = vi.fn();
const orderUpdateMock = vi.fn(async () => ({}));
const printOrderUpsertMock = vi.fn(async () => ({ id: "po1" }));

vi.mock("../src/providers/print/integrations/gelato/index.js", () => ({
  getGelatoClient: () => ({
    createOrder: createOrderMock
  })
}));

vi.mock("../src/providers/storage.js", () => ({
  createStorageProvider: () => ({
    getPublicUrl: (key: string) => `https://cdn.example.test/${key}`
  })
}));

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: {
      findUnique: findUniqueMock,
      update: orderUpdateMock
    },
    printOrder: {
      upsert: printOrderUpsertMock
    }
  }
}));

const { submitPrintIfNeeded } = await import("../src/providers/print/print.js");

describe("gelato print idempotence", () => {
  const shippingAddress = {
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.test",
    address1: "1 Main St",
    city: "Paris",
    postalCode: "75001",
    countryCode: "FR"
  } as any;

  beforeEach(() => {
    vi.clearAllMocks();
    let call = 0;
    findUniqueMock.mockImplementation(async () => {
      call += 1;
      return {
        id: "o1",
        productType: "BOOK",
        printIncluded: true,
        quantity: 1,
        metadata: {},
        links: {},
        gelatoOrderReferenceId: null,
        printOrder:
          call === 1
            ? null
            : { id: "po1", status: "SUBMITTED", updatedAt: new Date("2026-02-18T00:00:00.000Z") }
      };
    });
  });

  it("does not create a second Gelato order on rerun", async () => {
    await submitPrintIfNeeded({
      order: { id: "o1" } as any,
      shippingAddress,
      bookPdfUrl: "https://cdn.example.test/orders/o1/book.pdf"
    });

    await submitPrintIfNeeded({
      order: { id: "o1" } as any,
      shippingAddress,
      bookPdfUrl: "https://cdn.example.test/orders/o1/book.pdf"
    });

    expect(createOrderMock).toHaveBeenCalledTimes(1);
    expect(printOrderUpsertMock).toHaveBeenCalledTimes(1);
  });

  it("skips create when a Gelato order id already exists", async () => {
    findUniqueMock.mockResolvedValue({
      id: "o1",
      productType: "BOOK",
      printIncluded: true,
      quantity: 1,
      metadata: { fulfillment: { gelato: { gelatoOrderId: "gelato_existing_1" } } },
      links: {},
      gelatoOrderReferenceId: "gelato_existing_1",
      printOrder: null
    });

    await submitPrintIfNeeded({
      order: { id: "o1" } as any,
      shippingAddress,
      bookPdfUrl: "https://cdn.example.test/orders/o1/book.pdf"
    });

    expect(createOrderMock).not.toHaveBeenCalled();
    expect(printOrderUpsertMock).not.toHaveBeenCalled();
  });

  it("submits only external http(s) URLs in payload", async () => {
    findUniqueMock.mockResolvedValue({
      id: "o1",
      productType: "BOOK",
      printIncluded: true,
      quantity: 1,
      metadata: {},
      links: {},
      gelatoOrderReferenceId: null,
      printOrder: null
    });

    await submitPrintIfNeeded({
      order: { id: "o1" } as any,
      shippingAddress,
      bookPdfKey: "orders/o1/pdf/book-interior.pdf"
    });

    const payload = createOrderMock.mock.calls[0]?.[0];
    expect(payload.items[0].files[0].url).toBe("https://cdn.example.test/orders/o1/pdf/book-interior.pdf");
    expect(payload.items[0].files[0].url).toMatch(/^https?:\/\//);
    expect(payload.items[0].files[0].url).not.toMatch(/^[a-zA-Z]:\\/);
  });
});
