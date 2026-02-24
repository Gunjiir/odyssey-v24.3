import { beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import { artifactRoutes } from "../artifacts.js";

vi.mock("../../../infra/prisma.js", () => ({
  prisma: {
    artifact: { findFirst: vi.fn() }
  }
}));

vi.mock("../../auth/session.js", () => ({
  getSessionUser: vi.fn()
}));

vi.mock("../../../services/ownership.js", () => ({
  assertUserOwnsOrder: vi.fn()
}));

vi.mock("../../../providers/storage.js", () => ({
  createStorageProvider: vi.fn(() => ({
    getObjectBuffer: vi.fn(async () => Buffer.from("pdf")),
    getSignedUrl: vi.fn(async () => "https://signed.example"),
    getPublicUrl: vi.fn(() => "https://public.example"),
    savePdf: vi.fn(),
    saveBuffer: vi.fn(),
    healthCheck: vi.fn()
  }))
}));

const { getSessionUser } = await import("../../auth/session.js");
const { assertUserOwnsOrder } = await import("../../../services/ownership.js");

describe("artifact routes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns 401 when not authenticated", async () => {
    (getSessionUser as any).mockResolvedValue(null);
    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/me/orders/ODY-000001/artifacts" });
    expect(res.statusCode).toBe(401);
  });

  it("lists artifacts without urls", async () => {
    (getSessionUser as any).mockResolvedValue({ id: "u1" });
    (assertUserOwnsOrder as any).mockResolvedValue({
      id: "o1",
      assetsJson: { bookPdfKey: "orders/o1/pdf/book-interior.pdf" },
      printStatus: "SUBMITTED"
    });
    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({ method: "GET", url: "/api/me/orders/ODY-000001/artifacts" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.bookPdf).toEqual({ available: true });
    expect(body).not.toHaveProperty("bookPdfUrl");
  });

  it("downloads with headers", async () => {
    (getSessionUser as any).mockResolvedValue({ id: "u1" });
    (assertUserOwnsOrder as any).mockResolvedValue({
      id: "o1",
      assetsJson: { bookPdfKey: "orders/o1/pdf/book-interior.pdf" }
    });
    const app = Fastify();
    await artifactRoutes(app);
    const res = await app.inject({
      method: "GET",
      url: "/api/me/orders/ODY-000001/artifacts/book/download"
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
  });

  it("downloads via alias endpoint", async () => {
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
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("application/pdf");
  });
});

