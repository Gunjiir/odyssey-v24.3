import { describe, expect, it, vi, beforeEach } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test";
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";

const event = {
  id: "evt_test_1",
  type: "checkout.session.completed",
  created: Date.now(),
  data: {
    object: {
      id: "cs_test_1",
      metadata: { orderNumber: "ODY-000001" }
    }
  }
};

vi.mock("stripe", () => ({
  default: class StripeMock {
    webhooks = {
      constructEvent: () => event
    };
  }
}));

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    stripeEvent: {
      findUnique: vi.fn(),
      create: vi.fn()
    },
    stripeEventProcessed: {
      upsert: vi.fn(async () => ({ processedAt: null })),
      update: vi.fn()
    },
    webhookEvent: {
      upsert: vi.fn(async () => ({ id: "w1", processedAt: null })),
      update: vi.fn()
    },
    orderUpgrade: {
      findFirst: vi.fn(async () => null)
    },
    order: {
      findUnique: vi.fn(),
      findFirst: vi.fn(async () => ({ id: "order_1", orderNumber: "ODY-000001", status: "PENDING", payerEmail: null }))
    }
  }
}));

vi.mock("../src/orchestration/services/orders.js", () => ({
  markOrderPaid: vi.fn(async () => ({}))
}));

vi.mock("../src/infra/rateLimit.js", () => ({
  checkRateLimitTokenBucket: vi.fn(async () => ({ ok: true }))
}));

vi.mock("../src/infra/observability.js", () => ({
  incCounter: vi.fn()
}));

const { prisma } = await import("../src/infra/prisma.js");
const { markOrderPaid } = await import("../src/orchestration/services/orders.js");
const { webhookRoutes } = await import("../src/api/routes/webhooks.js");

describe("stripe webhook idempotence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("processes the same event only once", async () => {
    const app = Fastify();
    await webhookRoutes(app);
    (prisma.stripeEvent.findUnique as any)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "evt_test_1" });

    const res1 = await app.inject({
      method: "POST",
      url: "/api/webhooks/stripe",
      headers: { "stripe-signature": "sig", "content-type": "application/json" },
      payload: "{}"
    });
    const res2 = await app.inject({
      method: "POST",
      url: "/api/webhooks/stripe",
      headers: { "stripe-signature": "sig", "content-type": "application/json" },
      payload: "{}"
    });

    expect(res1.statusCode).toBe(200);
    expect(res2.statusCode).toBe(200);
    expect(markOrderPaid).toHaveBeenCalledTimes(1);
  });
});
