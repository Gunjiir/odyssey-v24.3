import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: {
      findUnique: vi.fn(async () => ({ metadata: {}, updatedAt: new Date("2026-02-19T00:00:00.000Z") })),
      updateMany: vi.fn(async () => ({ count: 1 }))
    },
    image: {
      findMany: vi.fn(async () => []),
      create: vi.fn(async () => ({}))
    }
  }
}));

vi.mock("../src/utils/retry.js", () => ({
  withRetry: async (fn: any) => fn()
}));

vi.mock("../src/config/imagePlan.js", () => ({
  getImageModeForPage: () => "SCENERY",
  STORY_IMAGE_PAGES_TOTAL: 12
}));

vi.mock("../src/services/imagePromptGenerator.js", () => ({
  generateImagePrompt: vi.fn(async () => "prompt")
}));

vi.mock("../src/services/imageStorage.js", () => ({
  uploadImage: vi.fn(async () => ({ url: "u", key: "k" }))
}));

const incCounter = vi.fn();
const observeTimer = vi.fn();
vi.mock("../src/infra/observability.js", () => ({
  incCounter: (...args: any[]) => incCounter(...args),
  observeTimer: (...args: any[]) => observeTimer(...args)
}));

describe("image pipeline metrics", () => {
  beforeEach(() => {
    incCounter.mockClear();
    observeTimer.mockClear();
    vi.resetModules();
    process.env.SKIP_IMAGE_GENERATION = "false";
    delete process.env.IMAGE_PIPELINE_V2_ALLOW_FALLBACK;
  });

  it("records duration and success", async () => {
    vi.doMock("../src/services/imageProvider.js", () => ({
      generateImage: vi.fn(async () => ({
        buffer: Buffer.from("img"),
        provider: "openai_image"
      }))
    }));
    const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");
    await generateImagesForOrder({
      orderId: "o1",
      storyJSON: { pages: [{ pageNumber: 1, sceneIntent: "securite" }] },
      styleToken: "A",
      universe: "U",
      childAvatarRef: "C"
    });
    expect(observeTimer).toHaveBeenCalledWith(
      "image_gen_duration_ms",
      expect.any(Number),
      { provider: "openai_image", mode: "SCENERY" }
    );
    expect(incCounter).toHaveBeenCalledWith("image_gen_success_count", {
      provider: "openai_image",
      mode: "SCENERY"
    });
  });

  it("records 429 failures", async () => {
    const err = Object.assign(new Error("Too many requests"), {
      status: 429,
      provider: "openai_image"
    });
    vi.doMock("../src/services/imageProvider.js", () => ({
      generateImage: vi.fn(async () => {
        throw err;
      })
    }));
    process.env.IMAGE_PIPELINE_V2_ALLOW_FALLBACK = "true";
    const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");
    const results = await generateImagesForOrder({
      orderId: "o1",
      storyJSON: { pages: [{ pageNumber: 1, sceneIntent: "securite" }] },
      styleToken: "A",
      universe: "U",
      childAvatarRef: "C"
    });
    expect(results.images).toEqual([{ pageNumber: 1, url: "u", provider: "placeholder" }]);

    expect(incCounter).toHaveBeenCalledWith("provider_429_count", {
      provider: "openai_image"
    });
    expect(incCounter).toHaveBeenCalledWith("image_failed_count", {
      provider: "openai_image",
      mode: "SCENERY",
      code: 429
    });
  });
});
