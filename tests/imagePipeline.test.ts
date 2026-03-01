import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: {
      findUnique: vi.fn(async () => ({ metadata: {}, updatedAt: new Date("2026-02-19T00:00:00.000Z") })),
      updateMany: vi.fn(async () => ({ count: 1 }))
    },
    image: {
      findMany: vi.fn(),
      create: vi.fn()
    }
  }
}));

vi.mock("../src/services/imagePromptGenerator.js", () => ({
  generateImagePrompt: vi.fn(async () => "prompt")
}));

vi.mock("../src/services/imageProvider.js", () => ({
  generateImage: vi.fn(async () => ({ buffer: Buffer.from("img"), provider: "mock" }))
}));

vi.mock("../src/services/imageStorage.js", () => ({
  uploadImage: vi.fn(async ({ pageNumber }: { pageNumber: number }) => ({
    url: `http://img/${pageNumber}`,
    key: `k${pageNumber}`
  }))
}));

const withRetryMock = vi.fn(async (fn: () => Promise<any>) => fn());
vi.mock("../src/utils/retry.js", () => ({
  withRetry: withRetryMock
}));

const { prisma } = await import("../src/infra/prisma.js");
const { generateImagePrompt } = await import("../src/services/imagePromptGenerator.js");
const { generateImage } = await import("../src/services/imageProvider.js");
const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");

describe("imagePipeline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SKIP_IMAGE_GENERATION = "false";
    delete process.env.IMAGE_PIPELINE_V2_ALLOW_FALLBACK;
  });

  it("skips pages that already have images", async () => {
    (prisma.image.findMany as any).mockResolvedValue([
      { orderId: "o1", pageNumber: 1, imageUrl: "http://img/1", status: "DONE" }
    ]);
    (prisma.image.create as any).mockResolvedValue({});
    const storyJSON = {
      pages: [{ pageNumber: 1 }, { pageNumber: 2 }]
    };
    await generateImagesForOrder({
      orderId: "o1",
      storyJSON,
      styleToken: "STYLE",
      universe: "FOREST",
      season: "NOEL",
      childAvatarRef: "hero"
    });
    expect((generateImagePrompt as any).mock.calls.length).toBe(1);
  });

  it("enforces concurrency limit of 6", async () => {
    (prisma.image.findMany as any).mockResolvedValue([]);
    (prisma.image.create as any).mockResolvedValue({});
    let active = 0;
    let maxActive = 0;
    (generateImage as any).mockImplementation(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 10));
      active -= 1;
      return { buffer: Buffer.from("img"), provider: "mock" };
    });
    const storyJSON = {
      pages: Array.from({ length: 12 }, (_, idx) => ({ pageNumber: idx + 1 }))
    };
    await generateImagesForOrder({
      orderId: "o2",
      storyJSON,
      styleToken: "STYLE",
      universe: "FOREST",
      season: "NOEL",
      childAvatarRef: "hero"
    });
    expect(maxActive).toBeLessThanOrEqual(6);
  });

  it("tolerates unique constraint collisions", async () => {
    (prisma.image.findMany as any).mockResolvedValue([]);
    const dup = new Prisma.PrismaClientKnownRequestError("dup", {
      code: "P2002",
      clientVersion: "test"
    });
    (prisma.image.create as any)
      .mockRejectedValueOnce(dup)
      .mockResolvedValue({});
    const storyJSON = {
      pages: [{ pageNumber: 1 }, { pageNumber: 2 }, { pageNumber: 3 }, { pageNumber: 4 }]
    };
    await generateImagesForOrder({
      orderId: "o3",
      storyJSON,
      styleToken: "STYLE",
      universe: "FOREST",
      season: "NOEL",
      childAvatarRef: "hero"
    });
    expect(prisma.image.create).toHaveBeenCalled();
  });

  it("fails clearly when provider fails and fallback is not explicitly enabled", async () => {
    (prisma.image.findMany as any).mockResolvedValue([]);
    (prisma.image.create as any).mockResolvedValue({});
    (generateImage as any).mockRejectedValue(new Error("boom"));
    const storyJSON = {
      pages: [{ pageNumber: 1 }]
    };
    await expect(
      generateImagesForOrder({
        orderId: "o4",
        storyJSON,
        styleToken: "STYLE",
        universe: "FOREST",
        season: "NOEL",
        childAvatarRef: "hero"
      })
    ).rejects.toThrow("V2 scenery provider failed after retry");
    expect(withRetryMock).toHaveBeenCalledTimes(1);
    const retryOptions = withRetryMock.mock.calls[0]?.[1] as
      | { attempts?: number; retryOn?: (error: unknown) => boolean }
      | undefined;
    expect(retryOptions?.attempts).toBe(2);
    expect(typeof retryOptions?.retryOn).toBe("function");
    expect(prisma.image.create).not.toHaveBeenCalled();
  });
});
