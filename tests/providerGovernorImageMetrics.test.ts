import { describe, expect, it, vi, beforeEach } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.IMAGE_CONCURRENCY = process.env.IMAGE_CONCURRENCY ?? "2";

vi.mock("../src/infra/observability.js", () => ({
  incCounter: vi.fn(),
  observeTimer: vi.fn()
}));

vi.mock("../src/infra/redis.js", () => ({
  redis: { status: "end" }
}));

const { withProviderGovernor, __test__resetProviderGovernor } = await import(
  "../src/services/providerGovernor.js"
);
const { incCounter } = await import("../src/infra/observability.js");

describe("provider governor image metrics", () => {
  beforeEach(() => {
    __test__resetProviderGovernor();
    (incCounter as any).mockClear();
  });

  it("increments image retry count on 429 retry", async () => {
    let attempt = 0;
    const result = await withProviderGovernor({
      provider: "image:test",
      attempts: 2,
      baseDelayMs: 0,
      jitterMs: 0,
      fn: async () => {
        if (attempt === 0) {
          attempt += 1;
          const err = new Error("rate limit") as Error & { status?: number };
          err.status = 429;
          throw err;
        }
        return true;
      }
    });
    expect(result).toBe(true);
    expect(incCounter).toHaveBeenCalledWith(
      "image_retry_count",
      expect.objectContaining({ provider: "image:test", reason: "429" })
    );
    expect(incCounter).toHaveBeenCalledWith(
      "image_429_count",
      expect.objectContaining({ provider: "image:test" })
    );
  });
});
