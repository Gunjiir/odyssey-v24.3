import { describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

vi.mock("../src/infra/redis.js", () => ({
  redis: { status: "end" }
}));

const { checkRateLimitTokenBucket } = await import("../src/infra/rateLimit.js");

describe("rateLimit token bucket", () => {
  it("returns not ok after threshold", async () => {
    const key = `test:bucket:${Date.now()}`;
    const first = await checkRateLimitTokenBucket({ key, limit: 2, windowSec: 60 });
    const second = await checkRateLimitTokenBucket({ key, limit: 2, windowSec: 60 });
    const third = await checkRateLimitTokenBucket({ key, limit: 2, windowSec: 60 });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(third.ok).toBe(false);
  });
});
