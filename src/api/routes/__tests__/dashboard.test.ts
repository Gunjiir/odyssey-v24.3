import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import { dashboardRoutes } from "../dashboard.js";

vi.mock("../../../infra/prisma.js", () => ({
  prisma: {
    dashboardLink: { findUnique: vi.fn() },
    order: { findFirst: vi.fn() }
  }
}));

const { prisma } = await import("../../../infra/prisma.js");

describe("dashboard routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("does not expose direct storage urls", async () => {
    (prisma.dashboardLink.findUnique as any).mockResolvedValue({
      token: "tok",
      order: {
        id: "o1",
        orderNumber: "ODY-000001",
        productType: "BOOK",
        status: "DONE",
        printStatus: "NOT_REQUESTED",
        printIncluded: false,
        qrUrl: "https://public.example/qr.png",
        assetsJson: { bookPdfKey: "orders/o1/pdf/book-interior.pdf" },
        links: { bookPdf: "https://public.example/book.pdf" },
        runs: []
      }
    });
    const app = Fastify();
    await dashboardRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/dashboard/tok" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.pdfLinks.book.url).toBe("/api/download/ODY-000001/book");
    expect(body.pdfLinks.book.url).not.toMatch(/^https?:/);
  });
});

