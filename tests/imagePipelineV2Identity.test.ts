import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

describe("image pipeline v2 identity flow", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.REPLICATE_API_TOKEN = "replicate-test-token";
    process.env.IMAGE_IDENTITY_REPLICATE_ENABLED = "true";
    process.env.IMAGE_PROVIDER = "mock";
    process.env.SKIP_IMAGE_GENERATION = "false";
    delete process.env.IMAGE_PIPELINE_V2_ALLOW_FALLBACK;
  });

  function mockCommon(params?: {
    identityGenerate?: ReturnType<typeof vi.fn>;
    sceneryGenerate?: ReturnType<typeof vi.fn>;
  }) {
    const identityGenerate =
      params?.identityGenerate ??
      vi.fn(async () => ({ imageUrl: "https://cdn.example/identity.png", provider: "replicate" }));
    const sceneryGenerate =
      params?.sceneryGenerate ??
      vi.fn(async () => ({ buffer: Buffer.from("img"), provider: "openai_image" }));

    vi.doMock("../src/infra/prisma.js", () => ({
      prisma: {
        order: {
          findUnique: vi.fn(async () => ({
            metadata: {},
            updatedAt: new Date("2026-02-19T00:00:00.000Z")
          })),
          updateMany: vi.fn(async () => ({ count: 1 }))
        },
        image: {
          findMany: vi.fn(async () => []),
          create: vi.fn(async () => ({}))
        }
      }
    }));

    vi.doMock("../src/services/imagePromptGenerator.js", () => ({
      generateImagePrompt: vi.fn(async () => "prompt")
    }));

    vi.doMock("../src/services/imageProvider.js", () => ({
      generateImage: sceneryGenerate
    }));

    vi.doMock("../src/services/imageStorage.js", () => ({
      uploadImage: vi.fn(async ({ pageNumber }: { pageNumber: number }) => ({
        url: `https://cdn.example/page-${pageNumber}.png`,
        key: `k-${pageNumber}`
      }))
    }));

    vi.doMock("../src/providers/image/imageProvider.js", () => ({
      createIdentityProvider: () => ({ name: "replicate", generate: identityGenerate }),
      createSceneryProvider: () => ({ name: "openai_image", generate: vi.fn() }),
      isReplicateIdentityEnabled: () => true
    }));

    vi.doMock("../src/utils/retry.js", () => ({
      withRetry: async (fn: any) => fn()
    }));

    return { identityGenerate, sceneryGenerate };
  }

  it("calls replicate identity exactly once when child photo is present", async () => {
    const { identityGenerate, sceneryGenerate } = mockCommon();
    const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");

    const result = await generateImagesForOrder({
      orderId: "order-v2-1",
      storyJSON: { pages: [{ pageNumber: 1 }, { pageNumber: 2 }] },
      styleToken: "STYLE",
      universe: "FOREST",
      childAvatarRef: "hero",
      childPhotoUrls: ["https://assets.example/child.jpg"]
    });

    expect(identityGenerate).toHaveBeenCalledTimes(1);
    expect(sceneryGenerate).toHaveBeenCalledTimes(2);
    expect(result.images).toHaveLength(2);
  });

  it("never calls identity again inside scenery spread loop", async () => {
    const { identityGenerate, sceneryGenerate } = mockCommon();
    const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");

    await generateImagesForOrder({
      orderId: "order-v2-2",
      storyJSON: {
        pages: [{ pageNumber: 1 }, { pageNumber: 2 }, { pageNumber: 3 }, { pageNumber: 4 }]
      },
      styleToken: "STYLE",
      universe: "FOREST",
      childAvatarRef: "hero",
      childPhotoUrls: ["https://assets.example/child.jpg"]
    });

    expect(identityGenerate).toHaveBeenCalledTimes(1);
    expect(sceneryGenerate).toHaveBeenCalledTimes(4);
    for (const call of sceneryGenerate.mock.calls) {
      expect(call[1]?.mode).toBe("SCENERY");
    }
  });

  it("fails fast when token is missing and identity is required", async () => {
    process.env.REPLICATE_API_TOKEN = "";
    const { identityGenerate } = mockCommon();
    const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");

    await expect(
      generateImagesForOrder({
        orderId: "order-v2-3",
        storyJSON: { pages: [{ pageNumber: 1 }] },
        styleToken: "STYLE",
        universe: "FOREST",
        childAvatarRef: "hero",
        childPhotoUrls: ["https://assets.example/child.jpg"]
      })
    ).rejects.toThrow("REPLICATE_API_TOKEN missing (identity provider cannot run)");

    expect(identityGenerate).not.toHaveBeenCalled();
  });

  it("fails fast when token is missing and parent photo is provided", async () => {
    process.env.REPLICATE_API_TOKEN = "";
    const { identityGenerate } = mockCommon();
    const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");

    await expect(
      generateImagesForOrder({
        orderId: "order-v2-3b",
        storyJSON: { pages: [{ pageNumber: 1 }] },
        styleToken: "STYLE",
        universe: "FOREST",
        childAvatarRef: "hero",
        parentPhotoUrls: ["https://assets.example/parent.jpg"]
      })
    ).rejects.toThrow("REPLICATE_API_TOKEN missing (identity provider cannot run)");

    expect(identityGenerate).not.toHaveBeenCalled();
  });

  it("returns provider usage metadata for persistence", async () => {
    const { identityGenerate, sceneryGenerate } = mockCommon();
    const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");

    const result = await generateImagesForOrder({
      orderId: "order-v2-4",
      storyJSON: { pages: [{ pageNumber: 1 }, { pageNumber: 2 }] },
      styleToken: "STYLE",
      universe: "FOREST",
      childAvatarRef: "hero",
      childPhotoUrls: ["https://assets.example/child.jpg"]
    });

    expect(identityGenerate).toHaveBeenCalledTimes(1);
    expect(sceneryGenerate).toHaveBeenCalledTimes(2);
    expect(result.providerUsage.identity).toBe("replicate");
    expect(result.providerUsage.scenery).toBe("openai_image");
    expect(result.providerUsage.used.replicateIdentityCalls).toBe(1);
    expect(result.providerUsage.used.openaiImageCalls).toBe(2);
    expect(result.providerUsage.spreads).toHaveLength(2);
    expect(result.providerUsage.spreads[0]).toMatchObject({
      pageNumber: 1,
      provider: "openai_image",
      type: "scenery"
    });
  });

  it("logs IMAGE_SEED_USED plus prompt hashes for identity and all 12 scenery spreads", async () => {
    const { identityGenerate, sceneryGenerate } = mockCommon();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");

    await generateImagesForOrder({
      orderId: "order-v2-seeds",
      storyJSON: {
        pages: Array.from({ length: 12 }, (_, index) => ({ pageNumber: index + 1, beat_tag: "explore" }))
      },
      styleToken: "STYLE",
      universe: "FOREST",
      childAvatarRef: "hero",
      childPhotoUrls: ["https://assets.example/child.jpg"]
    });

    expect(identityGenerate).toHaveBeenCalledTimes(1);
    expect(sceneryGenerate).toHaveBeenCalledTimes(12);
    const seedEvents = logSpy.mock.calls
      .map((call) => call[0])
      .filter((value): value is string => typeof value === "string")
      .map((value) => {
        try {
          return JSON.parse(value) as Record<string, unknown>;
        } catch {
          return null;
        }
      })
      .filter((value): value is Record<string, unknown> => Boolean(value))
      .filter((value) => value.event === "IMAGE_SEED_USED");
    const promptHashEvents = logSpy.mock.calls
      .map((call) => call[0])
      .filter((value): value is string => typeof value === "string")
      .map((value) => {
        try {
          return JSON.parse(value) as Record<string, unknown>;
        } catch {
          return null;
        }
      })
      .filter((value): value is Record<string, unknown> => Boolean(value))
      .filter(
        (value) => value.event === "IDENTITY_PROMPT_HASH" || value.event === "SCENERY_PROMPT_HASH"
      );

    expect(seedEvents.filter((entry) => entry.kind === "identity")).toHaveLength(1);
    expect(seedEvents.filter((entry) => entry.kind === "scenery")).toHaveLength(12);
    expect(promptHashEvents.filter((entry) => entry.event === "IDENTITY_PROMPT_HASH")).toHaveLength(1);
    expect(promptHashEvents.filter((entry) => entry.event === "SCENERY_PROMPT_HASH")).toHaveLength(12);
    logSpy.mockRestore();
  });
});
