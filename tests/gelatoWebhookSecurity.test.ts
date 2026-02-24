import { createHmac } from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";
process.env.GELATO_WEBHOOK_SECRET = process.env.GELATO_WEBHOOK_SECRET ?? "gelato_secret_test";

const webhookUpsertMock = vi.fn(async () => ({ id: "w1", processedAt: null }));
const webhookUpdateMock = vi.fn(async () => ({}));
const orderFindUniqueMock = vi.fn(async () => ({
  id: "o1",
  status: "DONE",
  printStatus: "SUBMITTED",
  metadata: {},
  gelatoOrderReferenceId: null
}));
const orderUpdateMock = vi.fn(async () => ({}));
const printOrderUpsertMock = vi.fn(async () => ({}));

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    webhookEvent: {
      upsert: webhookUpsertMock,
      update: webhookUpdateMock
    },
    order: {
      findUnique: orderFindUniqueMock,
      update: orderUpdateMock
    },
    printOrder: {
      upsert: printOrderUpsertMock
    }
  }
}));

const { gelatoWebhookRoutes } = await import("../src/api/routes/webhooks_gelato.js");

describe("gelato webhook signature", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when signature is invalid", async () => {
    const app = Fastify();
    await gelatoWebhookRoutes(app);

    const payload = JSON.stringify({
      event: "order_status_updated",
      orderReferenceId: "o1",
      status: "IN_PRODUCTION"
    });

    const res = await app.inject({
      method: "POST",
      url: "/api/webhooks/gelato",
      headers: {
        "content-type": "application/json",
        "x-gelato-signature": "bad-signature"
      },
      payload
    });

    expect(res.statusCode).toBe(401);
    expect(webhookUpsertMock).not.toHaveBeenCalled();
  });

  it("accepts valid signature and updates status", async () => {
    const app = Fastify();
    await gelatoWebhookRoutes(app);

    const payload = JSON.stringify({
      event: "order_status_updated",
      orderId: "gelato_o1",
      orderReferenceId: "o1",
      status: "SHIPPED",
      createdAt: "2026-02-18T10:00:00.000Z",
      tracking: { url: "https://track.test/1", number: "1", carrier: "Carrier" }
    });
    const signature = createHmac("sha256", process.env.GELATO_WEBHOOK_SECRET!)
      .update(payload)
      .digest("hex");

    const res = await app.inject({
      method: "POST",
      url: "/api/webhooks/gelato",
      headers: {
        "content-type": "application/json",
        "x-gelato-signature": signature
      },
      payload
    });

    expect(res.statusCode).toBe(200);
    expect(printOrderUpsertMock).toHaveBeenCalledTimes(1);
    expect(orderUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "SHIPPED",
          printStatus: "SHIPPED",
          metadata: expect.objectContaining({
            fulfillment: expect.objectContaining({
              gelato: expect.objectContaining({
                gelatoStatus: "SHIPPED",
                lastStatus: "SHIPPED",
                lastEventType: "order_status_updated",
                lastEventAt: "2026-02-18T10:00:00.000Z"
              })
            })
          })
        })
      })
    );
  });
});
