import { describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    artifact: {
      findFirst: vi.fn(),
      create: vi.fn()
    }
  }
}));

const { prisma } = await import("../src/infra/prisma.js");
const { ensureArtifact } = await import("../src/services/artifactService.js");

describe("artifactService", () => {
  it("is idempotent when artifact exists", async () => {
    (prisma.artifact.findFirst as any).mockResolvedValue({ id: "a1" });
    await ensureArtifact({
      orderId: "o1",
      jobId: null,
      type: "PDF_BOOK",
      storageKey: "k",
      url: "u",
      mimeType: "application/pdf"
    });
    expect(prisma.artifact.create).not.toHaveBeenCalled();
  });
});
