import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";

const orderFindUniqueMock = vi.fn();
const getSessionUserMock = vi.fn();
const ensureClaimTokenMock = vi.fn(async () => "claim_token");
const buildClaimUrlMock = vi.fn((token: string) => `http://localhost:3001/claim/${token}`);

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: { findUnique: orderFindUniqueMock }
  }
}));
vi.mock("../src/api/auth/session.js", () => ({
  getSessionUser: getSessionUserMock
}));
vi.mock("../src/orchestration/services/claim.js", () => ({
  ensureClaimToken: ensureClaimTokenMock,
  buildClaimUrl: buildClaimUrlMock
}));

const { dashboardRoutes } = await import("../src/api/routes/dashboard.js");
const { issueRedirectToken } = await import("../src/services/redirectTokenService.js");

describe("redirect /r route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    orderFindUniqueMock.mockResolvedValue({
      id: "o1",
      orderNumber: "ODY-000057"
    });
  });

  it("redirects authenticated users to dashboard order view", async () => {
    getSessionUserMock.mockResolvedValue({ id: "u1" });
    const app = Fastify();
    await dashboardRoutes(app);
    const token = issueRedirectToken({ orderId: "o1" });

    const res = await app.inject({ method: "GET", url: `/r/${encodeURIComponent(token)}` });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("http://localhost:3001/dashboard/orders/ODY-000057");
  });

  it("redirects guests to claim flow", async () => {
    getSessionUserMock.mockResolvedValue(null);
    const app = Fastify();
    await dashboardRoutes(app);
    const token = issueRedirectToken({ orderId: "o1" });

    const res = await app.inject({ method: "GET", url: `/r/${encodeURIComponent(token)}` });
    expect(res.statusCode).toBe(302);
    expect(ensureClaimTokenMock).toHaveBeenCalledWith("o1");
    expect(res.headers.location).toBe("http://localhost:3001/claim/claim_token");
  });
});
