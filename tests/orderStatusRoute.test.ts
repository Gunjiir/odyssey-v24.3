import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {}
}));

vi.mock("../src/infra/rateLimit.js", () => ({
  checkRateLimit: vi.fn(async () => ({ ok: true })),
  checkRateLimitTokenBucket: vi.fn(async () => ({ ok: true }))
}));

vi.mock("../src/services/orderLookup.js", () => ({
  findOrderByNumber: vi.fn()
}));

const { findOrderByNumber } = await import("../src/services/orderLookup.js");
const { orderRoutes } = await import("../src/api/routes/orders.js");

describe("order status route", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("does not expose a running step when the order is already in ERROR", async () => {
    (findOrderByNumber as any).mockResolvedValue({
      id: "o1",
      orderNumber: "ODY-000069",
      productType: "BOOK",
      status: "ERROR",
      printIncluded: false,
      printStatus: "NOT_REQUESTED",
      assetsJson: {},
      imagePromptsJson: null,
      imageResultsJson: null,
      storyJson: null,
      progressSteps: {
        text: "GENERATING",
        images: "pending",
        layout: "pending",
        print: "skipped"
      },
      metadata: {
        ops: {
          currentStep: "story",
          lastError: {
            step: "story",
            message: "STORY_ENGINE_V2_INVALID"
          }
        }
      }
    });

    const app = Fastify();
    await orderRoutes(app);

    const res = await app.inject({
      method: "GET",
      url: "/api/orders/ODY-000069/status?sim=1"
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.state).toBe("issue");
    expect(body.stage).toBe("TEXT");
    expect(body.progress.steps.text).toBe("pending");
    expect(body.message).toContain("léger délai");
  });
});
