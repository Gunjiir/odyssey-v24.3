import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn()
    },
    artifact: { findMany: vi.fn() },
    volume: { findUnique: vi.fn(), findFirst: vi.fn() }
  }
}));

vi.mock("../src/api/auth/session.js", () => ({
  getSessionUser: vi.fn()
}));

vi.mock("../src/services/claimAccess.js", () => ({
  getClaimContext: vi.fn(),
  getClaimOrderId: vi.fn()
}));

const { prisma } = await import("../src/infra/prisma.js");
const { getSessionUser } = await import("../src/api/auth/session.js");
const { getClaimContext, getClaimOrderId } = await import("../src/services/claimAccess.js");
const { accountDashboardRoutes } = await import("../src/api/routes/accountDashboard.js");

describe("dashboard hybrid access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when no auth and no claim", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    (getClaimContext as any).mockResolvedValue(null);
    (getClaimOrderId as any).mockResolvedValue(null);
    const app = Fastify();
    await accountDashboardRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/dashboard/orders" });
    expect(res.statusCode).toBe(401);
  });

  it("returns only claimed order when claim session present", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    (getClaimOrderId as any).mockResolvedValue("o1");
    (prisma.order.findUnique as any).mockResolvedValue({
      id: "o1",
      orderNumber: "ODY-000001",
      productType: "BOOK",
      status: "DONE",
      createdAt: new Date(),
      assetsJson: { bookPdfKey: "orders/o1/pdf/book-interior.pdf" }
    });
    (prisma.volume.findUnique as any).mockResolvedValue({ volumeNumber: 2 });
    const app = Fastify();
    await accountDashboardRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/dashboard" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.orders).toHaveLength(1);
    expect(body.orders[0].orderNumber).toBe("ODY-000001");
    expect(body.orders[0].series).toEqual({ volumeNumber: 2, totalVolumes: 6 });
    expect(body.orders[0].download.book).toBe("/api/download/ODY-000001/book");
    expect(JSON.stringify(body)).not.toMatch(/https?:/);
  });

  it("allows claimed order detail access", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    (getClaimContext as any).mockResolvedValue({ orderId: "o1" });
    (prisma.order.findFirst as any).mockResolvedValue({
      id: "o1",
      orderNumber: "ODY-000001",
      userId: null,
      productType: "BOOK",
      status: "DONE",
      createdAt: new Date(),
      assetsJson: { bookPdfKey: "orders/o1/pdf/book-interior.pdf" }
    });
    (prisma.artifact.findMany as any).mockResolvedValue([]);
    const app = Fastify();
    await accountDashboardRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/dashboard/orders/ODY-000001" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.orderNumber).toBe("ODY-000001");
    expect(body.download.book).toBe("/api/download/ODY-000001/book");
  });

  it("returns 404 for UUID in order detail route", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    (getClaimContext as any).mockResolvedValue({ orderId: "o1" });
    (prisma.order.findFirst as any).mockResolvedValue(null);
    const app = Fastify();
    await accountDashboardRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/dashboard/orders/o1" });
    expect(res.statusCode).toBe(404);
  });
});


