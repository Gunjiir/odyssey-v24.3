import { describe, expect, it, vi, beforeEach } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test";
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";

vi.mock("stripe", () => ({
  default: class StripeMock {
    webhooks = {
      constructEvent: () => {
        throw new Error("bad signature");
      }
    };
  }
}));

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    stripeEvent: { findUnique: vi.fn(), create: vi.fn() },
    stripeEventProcessed: { upsert: vi.fn(async () => ({ processedAt: null })), update: vi.fn() },
    webhookEvent: { upsert: vi.fn(async () => ({ id: "w1", processedAt: null })), update: vi.fn() },
    orderUpgrade: { findFirst: vi.fn(async () => null) },
    order: { findFirst: vi.fn(), findUnique: vi.fn() }
  }
}));

vi.mock("../src/infra/rateLimit.js", () => ({
  checkRateLimitTokenBucket: vi.fn(async () => ({ ok: true }))
}));

vi.mock("../src/infra/observability.js", () => ({
  incCounter: vi.fn()
}));

const { incCounter } = await import("../src/infra/observability.js");
const { webhookRoutes } = await import("../src/api/routes/webhooks.js");

describe("stripe webhook invalid signature", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("increments invalid signature counter", async () => {
    const app = Fastify();
    await webhookRoutes(app);
    const res = await app.inject({
      method: "POST",
      url: "/api/webhooks/stripe",
      headers: { "stripe-signature": "sig", "content-type": "application/json" },
      payload: "{}"
    });
    expect(res.statusCode).toBe(400);
    expect(incCounter).toHaveBeenCalledWith("webhook_invalid_signature", { provider: "stripe" });
  });
});
