import { beforeEach, describe, expect, it, vi } from "vitest";

const incCounter = vi.fn();
const observeTimer = vi.fn();

vi.mock("../src/infra/observability.js", () => ({
  incCounter: (...args: any[]) => incCounter(...args),
  observeTimer: (...args: any[]) => observeTimer(...args)
}));

describe("image monitoring metrics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("error 429 increments provider_429_count and image_failed_count", async () => {
    const { runImageWithMetrics } = await import("../src/orchestration/imageMetrics.js");
    await expect(
      runImageWithMetrics({
        providerHint: "replicate",
        mode: "SCENERY",
        run: async () => {
          const err: any = new Error("rate limit 429");
          err.status = 429;
          throw err;
        }
      })
    ).rejects.toThrow();

    expect(incCounter).toHaveBeenCalledWith("provider_429_count", { provider: "replicate" });
    expect(incCounter).toHaveBeenCalledWith(
      "image_failed_count",
      expect.objectContaining({ provider: "replicate", mode: "SCENERY", code: "429" })
    );
  });

  it("success observes duration", async () => {
    const { runImageWithMetrics } = await import("../src/orchestration/imageMetrics.js");
    const out = await runImageWithMetrics({
      providerHint: "replicate",
      mode: "IDENTITY",
      run: async () => ({ result: { provider: "replicate" } })
    });
    expect(out.result?.provider).toBe("replicate");
    expect(observeTimer).toHaveBeenCalledWith(
      "image_gen_duration_ms",
      expect.any(Number),
      { provider: "replicate", mode: "IDENTITY" }
    );
  });
});
