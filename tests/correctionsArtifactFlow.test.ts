import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn()
    },
    artifact: { findFirst: vi.fn() },
    volume: { findUnique: vi.fn() }
  }
}));

vi.mock("../src/api/auth/session.js", () => ({
  getSessionUser: vi.fn()
}));

vi.mock("../src/services/claimAccess.js", () => ({
  getClaimContext: vi.fn(async () => null),
  getClaimOrderId: vi.fn(async () => null)
}));

vi.mock("../src/infra/rateLimit.js", () => ({
  checkRateLimit: vi.fn(async () => ({ ok: true, remaining: 10, resetAt: Date.now() + 60000 })),
  checkRateLimitTokenBucket: vi.fn(async () => ({ ok: true, remaining: 10, resetAt: Date.now() + 60000 }))
}));

vi.mock("../src/providers/storage.js", () => ({
  createStorageProvider: vi.fn(() => ({
    getObjectBuffer: vi.fn(async () => Buffer.from("pdf")),
    getSignedDownloadUrl: vi.fn(async () => "https://signed.example")
  }))
}));

const { prisma } = await import("../src/infra/prisma.js");
const { getSessionUser } = await import("../src/api/auth/session.js");
const { accountDashboardRoutes } = await import("../src/api/routes/accountDashboard.js");
const { artifactRoutes } = await import("../src/api/routes/artifacts.js");

describe("corrections artifact flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exposes corrections availability and internal download href in dashboard", async () => {
    (getSessionUser as any).mockResolvedValue({ id: "u1", email: "user@example.com" });
    (prisma.order.findMany as any).mockResolvedValue([
      {
        id: "o1",
        orderNumber: "ODY-000001",
        userId: "u1",
        productType: "WORKBOOK",
        status: "DONE",
        createdAt: new Date(),
        assetsJson: {
          bookPdfKey: "orders/o1/pdf/book-interior.pdf",
          workbookPdfKey: "orders/o1/pdf/workbook.pdf"
        },
        workbookCorrectionsJson: [{ page: 1, correction: "ok" }]
      }
    ]);

    const app = Fastify();
    await accountDashboardRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/dashboard" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.orders[0].correctionsPdfAvailable).toBe(true);
    expect(body.orders[0].download.corrections).toBe("/api/download/ODY-000001/corrections");
    expect(JSON.stringify(body)).not.toMatch(/https?:/);
  });

  it("downloads corrections from artifact storage key", async () => {
    (getSessionUser as any).mockResolvedValue({ id: "u1", email: "user@example.com" });
    (prisma.order.findFirst as any).mockResolvedValue({
      id: "o1",
      orderNumber: "ODY-000001",
      userId: "u1",
      productType: "WORKBOOK",
      status: "DONE",
      createdAt: new Date(),
      assetsJson: { workbookPdfKey: "orders/o1/pdf/workbook.pdf" }
    });
    (prisma.artifact.findFirst as any).mockResolvedValue({
      id: "a1",
      orderId: "o1",
      type: "PDF_CORRECTIONS",
      storageKey: "orders/o1/pdf/workbook-corrections.pdf"
    });

    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/download/ODY-000001/corrections" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
  });
});




