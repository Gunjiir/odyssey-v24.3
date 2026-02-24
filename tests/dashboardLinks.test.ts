import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    dashboardLink: { findUnique: vi.fn() },
    order: { findFirst: vi.fn() }
  }
}));
vi.mock("../src/infra/rateLimit.js", () => ({
  checkRateLimit: vi.fn(async () => ({ ok: true })),
  checkRateLimitTokenBucket: vi.fn(async () => ({ ok: true }))
}));
vi.mock("../src/orchestration/queues/index.js", () => ({
  textGenerationQueue: {
    add: vi.fn(async () => ({}))
  },
  QUEUE_PRIORITIES: { text: 10 }
}));

const { prisma } = await import("../src/infra/prisma.js");

describe("dashboard links", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("does not expose direct storage urls", async () => {
    process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db";
    process.env.REDIS_URL = "redis://localhost:6379";
    const { dashboardRoutes } = await import("../src/api/routes/dashboard.js");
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

