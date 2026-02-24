import { describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.NODE_ENV = "development";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    onboardingSession: {
      findUnique: vi.fn(async () => ({ id: "s1", consentAt: new Date() }))
    }
  }
}));

vi.mock("../src/orchestration/services/orders.js", () => ({
  createOrder: vi.fn(async () => ({
    id: "o1",
    orderNumber: "ODY-000001",
    status: "PENDING",
    orderToken: "tok"
  }))
}));

vi.mock("../src/api/auth/session.js", () => ({
  getSessionUser: vi.fn(async () => null)
}));

vi.mock("../src/infra/rateLimit.js", () => ({
  checkRateLimitTokenBucket: vi.fn(async () => ({ ok: true }))
}));

const { orderRoutes } = await import("../src/api/routes/orders.js");

describe("create order alias", () => {
  it("accepts /api/orders/create", async () => {
    const app = Fastify();
    await orderRoutes(app);
    const res = await app.inject({
      method: "POST",
      url: "/api/orders/create",
      payload: { onboarding_session_id: "s1" }
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.orderNumber).toBe("ODY-000001");
  });
});
