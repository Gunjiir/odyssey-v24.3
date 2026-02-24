import { describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.NODE_ENV = "production";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test";
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.ODYSSEY_ALLOW_SIM_IN_PROD = "false";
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
    order: { findUnique: vi.fn() }
  }
}));

describe("simulate-payment endpoint", () => {
  it("returns 404 in production", async () => {
    vi.resetModules();
    const { devRoutes } = await import("../src/api/routes/dev.js");
    const app = Fastify();
    await devRoutes(app);
    const res = await app.inject({
      method: "POST",
      url: "/api/dev/simulate-payment",
      payload: { orderNumber: "ODY-000001" }
    });
    expect(res.statusCode).toBe(404);
  });
});
