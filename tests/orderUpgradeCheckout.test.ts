import { describe, expect, it, vi, beforeEach } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test";
process.env.STRIPE_CURRENCY = process.env.STRIPE_CURRENCY ?? "eur";

const stripeSession = { id: "cs_test_1", url: "https://stripe.test/checkout" };

vi.mock("stripe", () => ({
  default: class StripeMock {
    checkout = {
      sessions: {
        create: vi.fn(async () => stripeSession)
      }
    };
  }
}));

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: {
      findFirst: vi.fn(async () => ({
        id: "order_1",
        orderNumber: "ODY-000001",
        userId: "user_1",
        payerEmail: "user@example.com",
        productType: "BOOK",
        printIncluded: false,
        metadata: null
      }))
    },
    orderUpgrade: {
      create: vi.fn(async ({ data }: any) => ({ id: "up_1", ...data }))
    }
  }
}));

vi.mock("../src/api/auth/session.js", () => ({
  getSessionUser: vi.fn(async () => ({ id: "user_1", email: "user@example.com" }))
}));

vi.mock("../src/services/claimAccess.js", () => ({
  getClaimContext: vi.fn(async () => null)
}));

const { prisma } = await import("../src/infra/prisma.js");
const { orderUpgradeRoutes } = await import("../src/api/routes/orderUpgrades.js");

describe("order upgrade checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates an upgrade record and returns checkout URL", async () => {
    const app = Fastify();
    await orderUpgradeRoutes(app);

    const res = await app.inject({
      method: "POST",
      url: "/api/orders/ODY-000001/upgrade-checkout",
      headers: { "content-type": "application/json" },
      payload: { upgradeCode: "ADD_BOOK_PRINT" }
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { checkoutUrl?: string };
    expect(body.checkoutUrl).toBe(stripeSession.url);
    expect((prisma as any).orderUpgrade.create).toHaveBeenCalledTimes(1);
  });
});
