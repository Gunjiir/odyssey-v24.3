import { describe, expect, it, vi } from "vitest";

describe("ops timeout defaults", () => {
  it("uses 20m global cap and local-safe defaults", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevDeploy = process.env.DEPLOY_TARGET;
    process.env.NODE_ENV = "development";
    process.env.DEPLOY_TARGET = "local";
    delete process.env.OPS_MAX_ORDER_DURATION_MS;
    delete process.env.OPS_STORY_TIMEOUT_MS;
    delete process.env.OPS_IMAGE_TIMEOUT_MS;
    delete process.env.OPS_IMAGES_TOTAL_TIMEOUT_MS;
    delete process.env.OPS_PDF_TIMEOUT_MS;
    delete process.env.OPS_PDF_TOTAL_TIMEOUT_MS;
    delete process.env.OPS_UPLOAD_TIMEOUT_MS;
    delete process.env.OPS_STUCK_TTL_MS;
    delete process.env.OPS_LLM_RETRY_MAX;
    delete process.env.OPS_IMAGE_RETRY_MAX;

    vi.resetModules();
    const { resolveOpsTimeouts } = await import("../src/domain/ops/timeouts.js");
    const timeouts = resolveOpsTimeouts();

    expect(timeouts.OPS_MAX_ORDER_DURATION_MS).toBe(1_200_000);
    expect(timeouts.STORY_TIMEOUT_MS).toBe(240_000);
    expect(timeouts.LLM_CALL_TIMEOUT_MS).toBe(90_000);
    expect(timeouts.IMAGE_TIMEOUT_MS).toBe(240_000);
    expect(timeouts.IMAGES_TOTAL_TIMEOUT_MS).toBe(1_050_000);
    expect(timeouts.PDF_TIMEOUT_MS).toBe(60_000);
    expect(timeouts.PDF_TOTAL_TIMEOUT_MS).toBe(240_000);
    expect(timeouts.UPLOAD_TIMEOUT_MS).toBe(90_000);
    expect(timeouts.STUCK_TTL_MS).toBe(300_000);
    expect(timeouts.LLM_RETRY_MAX).toBe(1);
    expect(timeouts.IMAGE_RETRY_MAX).toBe(1);

    process.env.NODE_ENV = prevNodeEnv;
    process.env.DEPLOY_TARGET = prevDeploy;
  });
});
