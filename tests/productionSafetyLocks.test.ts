import { beforeEach, describe, expect, it, vi } from "vitest";

describe("production safety locks", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.NODE_ENV = "production";
    process.env.PROMPT_MODE = "prod";
    process.env.ODYSSEY_MODE = "PROD";
    process.env.ODYSSEY_SIM_MODE = "false";
    process.env.AI_SIM_MODE = "false";
    process.env.DEV_TOOLS_ENABLED = "false";
    process.env.FLOW_TEST_MODE = "false";
    process.env.LLM_PROVIDER = "openai";
    process.env.OPENAI_API_KEY = "test-openai-key";
    process.env.IMAGE_PROVIDER = "replicate";
    process.env.PRINT_ENABLED = "false";
    process.env.REPLICATE_API_TOKEN = "replicate-test-token";
    process.env.REPLICATE_MODEL = "owner/model";
    process.env.IMAGE_IDENTITY_REPLICATE_ENABLED = "true";
    process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
    process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
    process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
    process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";
    process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test";
    process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_test";
    process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
    process.env.SEED_SALT = process.env.SEED_SALT ?? "test-seed";
  });

  it("calls replicate identity once with photos and reuses identity on rerun", async () => {
    let metadataState: Record<string, unknown> = {};
    const identityGenerate = vi.fn(async () => ({
      imageUrl: "https://cdn.example/identity.png",
      provider: "replicate"
    }));
    const sceneryGenerate = vi.fn(async () => ({
      buffer: Buffer.from("img"),
      provider: "openai_image"
    }));

    vi.doMock("../src/infra/prisma.js", () => ({
      prisma: {
        order: {
          findUnique: vi.fn(async () => ({
            metadata: metadataState,
            updatedAt: new Date("2026-02-20T10:00:00.000Z")
          })),
          updateMany: vi.fn(async ({ data }: any) => {
            metadataState = (data?.metadata ?? {}) as Record<string, unknown>;
            return { count: 1 };
          })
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

    const { generateImagesForOrder } = await import("../src/services/imagePipeline.js");
    const result = await generateImagesForOrder({
      orderId: "order-prod-1",
      storyJSON: { pages: [{ pageNumber: 1 }, { pageNumber: 2 }] },
      styleToken: "STYLE",
      universe: "SPACE",
      childAvatarRef: "hero",
      childPhotoUrls: ["https://assets.example/child.jpg"]
    });
    const secondRun = await generateImagesForOrder({
      orderId: "order-prod-1",
      storyJSON: { pages: [{ pageNumber: 1 }, { pageNumber: 2 }] },
      styleToken: "STYLE",
      universe: "SPACE",
      childAvatarRef: "hero",
      childPhotoUrls: ["https://assets.example/child.jpg"]
    });

    expect(identityGenerate).toHaveBeenCalledTimes(1);
    expect(result.images).toHaveLength(2);
    expect(secondRun.images).toHaveLength(2);
    expect(result.expectedSpreads).toBe(2);
    expect((metadataState as any)?.ops?.identityProvider).toBe("replicate");
    expect((metadataState as any)?.ops?.identityCalls).toBe(1);
    expect((metadataState as any)?.ops?.identityRequired).toBe(true);
  });

  it("keeps attempts=2, fixed backoff 20m, lockDuration>=25m, and canonical deterministic jobId", async () => {
    process.env.OPS_JOB_ATTEMPTS = "9";
    vi.resetModules();
    const { buildGenerationJobOptions } = await import("../src/orchestration/queues/index.js");
    const { buildTextJobId } = await import("../src/orchestration/queues/textJobs.js");
    const { buildCommonWorkerOptions } = await import("../src/orchestration/worker/workerOptions.js");

    const options = buildGenerationJobOptions({
      priority: 10,
      jobId: "order:o1"
    }) as Record<string, any>;
    const workerOptions = buildCommonWorkerOptions({} as any) as Record<string, any>;

    expect(Number(options.attempts)).toBe(2);
    expect(String(options.jobId)).toBe("order__o1");
    expect(options.backoff).toMatchObject({ type: "fixed", delay: 20 * 60 * 1000 });
    expect(Number(workerOptions.lockDuration)).toBeGreaterThanOrEqual(25 * 60 * 1000);
    expect(Number(workerOptions.maxStalledCount)).toBe(1);
    expect(buildTextJobId({ orderId: "o1", runId: "r1", suffix: "retry" })).toBe(
      "order:o1:retry"
    );
    expect(buildTextJobId({ orderId: "o1" })).toBe("order:o1");
  });

  it("gates PDF rendering behind the asset barrier", async () => {
    const { assertSpreadAssetBarrier } = await import("../src/domain/ops/assetBarrier.js");
    const renderPdf = vi.fn(async () => Buffer.from("pdf"));

    await expect(
      (async () => {
        await assertSpreadAssetBarrier({
          expected: 2,
          spreads: [{ i: 1, url: "https://cdn.example/1.png" }],
          fetchImpl: vi.fn(async () => new Response(null, { status: 200 })) as any
        });
        await renderPdf();
      })()
    ).rejects.toMatchObject({ code: "FAIL_ASSET_NOT_READY" });
    expect(renderPdf).not.toHaveBeenCalled();

    await assertSpreadAssetBarrier({
      expected: 2,
      spreads: [
        { i: 1, url: "https://cdn.example/1.png" },
        { i: 2, url: "https://cdn.example/2.png" }
      ],
      fetchImpl: vi.fn(async () => new Response(null, { status: 200 })) as any
    });
    await renderPdf();
    expect(renderPdf).toHaveBeenCalledTimes(1);
  });
});
