import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";

describe("artifact routes signed urls", () => {
  beforeEach(() => {
    vi.resetModules();
    process.env.USE_SIGNED_URLS = "true";
    process.env.SIGNED_URL_TTL_SECONDS = "600";
  });

  it("returns signed url when enabled", async () => {
    vi.doMock("../../../infra/prisma.js", () => ({
      prisma: {
        artifact: { findFirst: vi.fn() }
      }
    }));
    vi.doMock("../../auth/session.js", () => ({
      getSessionUser: vi.fn()
    }));
    vi.doMock("../../../services/ownership.js", () => ({
      assertUserOwnsOrder: vi.fn()
    }));
    vi.doMock("../../../providers/storage.js", () => ({
      createStorageProvider: vi.fn(() => ({
        getObjectBuffer: vi.fn(async () => Buffer.from("pdf")),
        getSignedDownloadUrl: vi.fn(async () => "https://signed.example"),
        getPublicUrl: vi.fn(() => "https://public.example"),
        savePdf: vi.fn(),
        saveBuffer: vi.fn(),
        healthCheck: vi.fn()
      }))
    }));

    const { artifactRoutes } = await import("../artifacts.js");
    const { getSessionUser } = await import("../../auth/session.js");
    const { assertUserOwnsOrder } = await import("../../../services/ownership.js");

    (getSessionUser as any).mockResolvedValue({ id: "u1" });
    (assertUserOwnsOrder as any).mockResolvedValue({
      id: "o1",
      assetsJson: { bookPdfKey: "orders/o1/pdf/book-interior.pdf" }
    });

    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/me/orders/ODY-000001/download/book"
    });
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe("https://signed.example");
  });
});

