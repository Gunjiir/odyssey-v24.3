import { beforeEach, describe, expect, it, vi } from "vitest";

describe("identity replicate provider", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    process.env.NODE_ENV = "development";
    process.env.ODYSSEY_SIM_MODE = "false";
    process.env.AI_SIM_MODE = "false";
    process.env.OPENAI_API_KEY = "test-openai-key";
    delete process.env.IMAGE_IDENTITY_REPLICATE_ENABLED;
    delete process.env.REPLICATE_API_TOKEN;
    delete process.env.REPLICATE_MODEL;
    delete process.env.REPLICATE_MODEL_IMAGE_BASE;
    delete process.env.REPLICATE_MODEL_IMAGE_REF;
    delete process.env.REPLICATE_MODEL_IMAGE_IDENTITY;
  });

  it("throws when enabled and REPLICATE_API_TOKEN is missing", async () => {
    process.env.IMAGE_IDENTITY_REPLICATE_ENABLED = "true";
    process.env.REPLICATE_MODEL_IMAGE_IDENTITY = "owner/model";
    const providers = await import("../src/providers/image/imageProvider.js");
    expect(() => providers.createIdentityProvider()).toThrow(
      "REPLICATE_API_TOKEN missing (identity provider cannot run)"
    );
  });

  it("calls replicate once when identity provider is enabled", async () => {
    process.env.IMAGE_IDENTITY_REPLICATE_ENABLED = "true";
    process.env.REPLICATE_API_TOKEN = "replicate-test-token";
    process.env.REPLICATE_MODEL_IMAGE_IDENTITY = "owner/model";
    vi.doMock("../src/infra/globalLimiter.js", () => ({
      withGlobalLimit: async (_opts: unknown, fn: () => Promise<unknown>) => fn()
    }));

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: "pred_1",
            status: "succeeded",
            output: ["https://cdn.example.com/image.png"]
          }),
          { status: 201, headers: { "content-type": "application/json" } }
        )
      );
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    const providers = await import("../src/providers/image/imageProvider.js");
    const identityProvider = providers.createIdentityProvider();
    await identityProvider.generate({
      prompt: "hero portrait",
      width: 1024,
      height: 1024,
      orderId: "order-1",
      pageIndex: 0,
      references: { childFaceUrls: ["https://example.com/child.png"] }
    });

    const postCalls = fetchMock.mock.calls.filter(
      (call) => String(call[0]).includes("api.replicate.com") && call[1]?.method === "POST"
    );
    expect(postCalls).toHaveLength(1);
  });

  it("populates metadata.ops.providers summary", async () => {
    const usage = await import("../src/orchestration/providerUsage.js");
    const state = usage.initProviderUsage({
      identityEnabled: true,
      sceneryProvider: "openai_image"
    });
    usage.registerProviderCall(state, { provider: "replicate", role: "identity" });
    usage.registerProviderCall(state, { provider: "openai_image", role: "scenery" });

    const metadata = usage.withProvidersInMetadata({}, state) as Record<string, any>;
    expect(metadata.ops.providers.identity).toBe("replicate");
    expect(metadata.ops.providers.scenery).toBe("openai_image");
    expect(metadata.ops.providers.used).toMatchObject({
      replicateIdentityCalls: 1,
      openaiImageCalls: 1
    });
  });
});
