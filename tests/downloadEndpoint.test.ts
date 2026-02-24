import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.NODE_ENV = "production";
process.env.STORAGE_PUBLIC_BASE_URL = process.env.STORAGE_PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_test";
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";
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
    order: { findFirst: vi.fn(), findUnique: vi.fn() },
    artifact: { findFirst: vi.fn() }
  }
}));

vi.mock("../src/api/auth/session.js", () => ({
  getSessionUser: vi.fn()
}));

vi.mock("../src/services/claimAccess.js", () => ({
  getClaimContext: vi.fn()
}));

vi.mock("../src/infra/rateLimit.js", () => ({
  checkRateLimit: vi.fn(async () => ({ ok: true })),
  checkRateLimitTokenBucket: vi.fn(async () => ({ ok: true }))
}));

vi.mock("../src/providers/storage.js", () => ({
  createStorageProvider: vi.fn(() => ({
    getObjectBuffer: vi.fn(async () => Buffer.from("pdf")),
    getSignedDownloadUrl: vi.fn(async () => "https://signed.example"),
    savePdf: vi.fn(),
    saveBuffer: vi.fn(),
    healthCheck: vi.fn()
  }))
}));

const { prisma } = await import("../src/infra/prisma.js");
const { getSessionUser } = await import("../src/api/auth/session.js");
const { getClaimContext } = await import("../src/services/claimAccess.js");
const { checkRateLimitTokenBucket } = await import("../src/infra/rateLimit.js");
const { artifactRoutes } = await import("../src/api/routes/artifacts.js");

describe("download endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 for invalid artifact type", async () => {
    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/download/ODY-000001/invalid" });
    expect(res.statusCode).toBe(400);
  });

  it("returns 401 when unauthenticated", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    (getClaimContext as any).mockResolvedValue(null);
    (prisma.order.findFirst as any).mockResolvedValue({
      id: "o1",
      orderNumber: "ODY-000001",
      assetsJson: { bookPdfKey: "orders/o1/pdf/book-interior.pdf" }
    });
    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/download/ODY-000001/book" });
    expect(res.statusCode).toBe(401);
  });

  it("returns 404 when artifact missing", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    (getClaimContext as any).mockResolvedValue({ orderId: "o1" });
    (prisma.order.findFirst as any).mockResolvedValue({
      id: "o1",
      orderNumber: "ODY-000001",
      assetsJson: {}
    });
    (prisma.artifact.findFirst as any).mockResolvedValue(null);
    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/download/ODY-000001/book" });
    expect(res.statusCode).toBe(404);
  });

  it("returns 429 when rate limited", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    (getClaimContext as any).mockResolvedValue({ orderId: "o1" });
    (prisma.order.findFirst as any).mockResolvedValue({
      id: "o1",
      orderNumber: "ODY-000001",
      assetsJson: { bookPdfKey: "orders/o1/pdf/book-interior.pdf" }
    });
    (checkRateLimitTokenBucket as any).mockResolvedValueOnce({ ok: false });
    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/download/ODY-000001/book" });
    expect(res.statusCode).toBe(429);
  });

  it("allows claim token access", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    (getClaimContext as any).mockResolvedValue({ orderId: "o1" });
    (prisma.order.findFirst as any).mockResolvedValue({
      id: "o1",
      orderNumber: "ODY-000001",
      assetsJson: { bookPdfKey: "orders/o1/pdf/book-interior.pdf" }
    });
    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/download/ODY-000001/book" });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
  });

  it("returns 404 for UUID in download path", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    (getClaimContext as any).mockResolvedValue(null);
    (prisma.order.findFirst as any).mockResolvedValue(null);
    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/download/o1/book" });
    expect(res.statusCode).toBe(404);
  });
});
