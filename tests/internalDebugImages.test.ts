import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.ODYSSEY_DEV_SECRET = "dev-secret";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test";
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.STORAGE_PUBLIC_BASE_URL = process.env.STORAGE_PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.SEED_SALT = process.env.SEED_SALT ?? "test-seed";
process.env.PROMPT_MODE = "prod";
process.env.ODYSSEY_MODE = "PROD";
process.env.ODYSSEY_SIM_MODE = "false";
process.env.AI_SIM_MODE = "false";
process.env.DEV_TOOLS_ENABLED = "false";
process.env.FLOW_TEST_MODE = "false";
process.env.LLM_PROVIDER = "openai";
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY ?? "test-openai-key";
process.env.IMAGE_PROVIDER = "replicate";
process.env.PRINT_ENABLED = "false";
process.env.REPLICATE_API_TOKEN = process.env.REPLICATE_API_TOKEN ?? "r8_test";
process.env.REPLICATE_MODEL = process.env.REPLICATE_MODEL ?? "owner/model";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    $queryRaw: vi.fn(),
    order: { update: vi.fn() }
  }
}));

vi.mock("../src/infra/redis.js", () => ({
  redis: { ping: vi.fn(async () => "PONG") }
}));

vi.mock("../src/providers/storage.js", () => ({
  createStorageProvider: vi.fn(() => ({ healthCheck: vi.fn(async () => undefined) }))
}));

vi.mock("../src/orchestration/queues/index.js", () => ({
  textGenerationQueue: { add: vi.fn(async () => undefined) },
  printPrepQueue: { add: vi.fn(async () => undefined) },
  QUEUE_PRIORITIES: { text: 10 }
}));

vi.mock("../src/orchestration/runs.js", () => ({
  createGenerationRun: vi.fn(async () => ({ runId: "run1" }))
}));

vi.mock("../src/services/orderLookup.js", () => ({
  findOrderByNumber: vi.fn(async () => ({
    id: "o1",
    orderNumber: "ODY-000001",
    imagePromptsJson: { pages: [{ page: 1 }, { page: 2 }] },
    imageResultsJson: [
      { page: 1, status: "OK", provider: "replicate", promptVersion: "v1", storageKey: "k1" }
    ]
  }))
}));

describe("internal debug images endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("returns 404 in production", async () => {
    process.env.NODE_ENV = "production";
    const { internalRoutes } = await import("../src/api/routes/internal.js");
    const app = Fastify();
    await internalRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/internal/orders/ODY-000001/debug-images" });
    expect(res.statusCode).toBe(404);
  });

  it("requires secret in dev", async () => {
    process.env.NODE_ENV = "development";
    const { internalRoutes } = await import("../src/api/routes/internal.js");
    const app = Fastify();
    await internalRoutes(app);
    const noSecret = await app.inject({ method: "GET", url: "/api/internal/orders/ODY-000001/debug-images" });
    expect(noSecret.statusCode).toBe(401);

    const ok = await app.inject({
      method: "GET",
      url: "/api/internal/orders/ODY-000001/debug-images",
      headers: { "x-odyssey-dev-secret": "dev-secret" }
    });
    expect(ok.statusCode).toBe(200);
    const body = ok.json();
    expect(body.pages[0].storageKey).toBe("k1");
    expect(body.pages[0].provider).toBe("replicate");
  });
});
