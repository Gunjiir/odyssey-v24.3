import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.USE_SIGNED_URLS = "true";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: { findFirst: vi.fn() },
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
const { artifactRoutes } = await import("../src/api/routes/artifacts.js");

describe("download signed redirect", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 302 when signed URLs enabled", async () => {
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
    expect(res.statusCode).toBe(302);
  });
});
