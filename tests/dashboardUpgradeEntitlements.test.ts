import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: {
      findMany: vi.fn()
    },
    volume: { findUnique: vi.fn() }
  }
}));

vi.mock("../src/api/auth/session.js", () => ({
  getSessionUser: vi.fn(async () => ({ id: "user_1", email: "user@example.com" }))
}));

const { prisma } = await import("../src/infra/prisma.js");
const { accountDashboardRoutes } = await import("../src/api/routes/accountDashboard.js");

describe("dashboard upgrade entitlements", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reflects upgraded entitlements in dashboard availability", async () => {
    (prisma.order.findMany as any).mockResolvedValue([
      {
        id: "o1",
        orderNumber: "ODY-000999",
        productType: "BOOK",
        status: "DONE",
        createdAt: new Date(),
        metadata: {
          entitlements: {
            hasBookPdf: true,
            hasBookPrint: true,
            hasWorkbookPdf: true,
            hasWorkbookPrint: false,
            hasCorrectionsPdf: true
          }
        },
        assetsJson: {}
      }
    ]);
    const app = Fastify();
    await accountDashboardRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/dashboard" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.orders[0].bookPdfAvailable).toBe(true);
    expect(body.orders[0].workbookPdfAvailable).toBe(true);
    expect(body.orders[0].correctionsPdfAvailable).toBe(true);
  });
});


