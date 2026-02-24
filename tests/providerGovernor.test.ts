import { describe, expect, it, vi, beforeEach } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.PROVIDER_MAX_INFLIGHT = process.env.PROVIDER_MAX_INFLIGHT ?? "1";

vi.mock("../src/infra/redis.js", () => ({
  redis: { status: "end" }
}));

const { withProviderGovernor, ProviderCircuitOpenError, __test__resetProviderGovernor } = await import(
  "../src/services/providerGovernor.js"
);

describe("provider governor", () => {
  beforeEach(() => {
    __test__resetProviderGovernor();
  });

  it("respects max in-flight", async () => {
    let active = 0;
    let maxObserved = 0;
    const task = () =>
      withProviderGovernor({
        provider: "test",
        maxInFlight: 1,
        fn: async () => {
          active += 1;
          maxObserved = Math.max(maxObserved, active);
          await new Promise((resolve) => setTimeout(resolve, 20));
          active -= 1;
          return true;
        }
      });

    await Promise.all([task(), task(), task()]);
    expect(maxObserved).toBe(1);
  });

  it("opens circuit after repeated 429", async () => {
    const fail = () =>
      withProviderGovernor({
        provider: "test-429",
        attempts: 1,
        circuitBreaker: { threshold: 2, windowSec: 60, openSec: 60 },
        fn: async () => {
          const err = new Error("rate limit") as Error & { status?: number };
          err.status = 429;
          throw err;
        }
      });

    await expect(fail()).rejects.toBeInstanceOf(Error);
    await expect(fail()).rejects.toBeInstanceOf(Error);
    await expect(fail()).rejects.toBeInstanceOf(ProviderCircuitOpenError);
  });

  it("closes circuit after open window", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-17T12:00:00.000Z"));
    const fail = () =>
      withProviderGovernor({
        provider: "test-429-close",
        attempts: 1,
        circuitBreaker: { threshold: 2, windowSec: 60, openSec: 30 },
        fn: async () => {
          const err = new Error("rate limit") as Error & { status?: number };
          err.status = 429;
          throw err;
        }
      });

    await expect(fail()).rejects.toBeInstanceOf(Error);
    await expect(fail()).rejects.toBeInstanceOf(Error);
    await expect(fail()).rejects.toBeInstanceOf(ProviderCircuitOpenError);

    vi.advanceTimersByTime(31000);
    vi.setSystemTime(new Date("2026-02-17T12:00:31.000Z"));
    const ok = await withProviderGovernor({
      provider: "test-429-close",
      attempts: 1,
      circuitBreaker: { threshold: 2, windowSec: 60, openSec: 30 },
      fn: async () => true
    });
    expect(ok).toBe(true);
    vi.useRealTimers();
  });
});
