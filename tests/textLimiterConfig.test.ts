import { describe, expect, it } from "vitest";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";

describe("text worker limiter config", () => {
  it("uses env defaults for limiter", async () => {
    const { env } = await import("../src/infra/env.js");
    const { buildTextWorkerOptions } = await import("../src/orchestration/worker/workerOptions.js");
    const opts = buildTextWorkerOptions({} as any);
    expect(opts.limiter?.max).toBe(env.TEXT_RATE_LIMIT_MAX);
    expect(opts.limiter?.duration).toBe(env.TEXT_RATE_LIMIT_WINDOW_MS);
    expect(opts.concurrency).toBe(env.TEXT_WORKER_CONCURRENCY);
    expect(opts.lockDuration).toBeGreaterThanOrEqual(25 * 60 * 1000);
    expect(opts.stalledInterval).toBe(env.OPS_WORKER_STALLED_INTERVAL_MS);
    expect(opts.maxStalledCount).toBe(1);
  });
});
