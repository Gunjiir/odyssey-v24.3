import { describe, expect, it, vi } from "vitest";

describe("globalLimiter", () => {
  it("acquires and releases slot under limit", async () => {
    let counter = 0;
    const redisMock = {
      incr: vi.fn(async () => {
        counter += 1;
        return counter;
      }),
      decr: vi.fn(async () => {
        counter -= 1;
        return counter;
      }),
      pexpire: vi.fn(async () => 1),
      pttl: vi.fn(async () => -1),
      set: vi.fn(async () => "OK")
    };

    vi.doMock("../src/infra/redis.js", () => ({ redis: redisMock }));
    const { withGlobalLimit } = await import("../src/infra/globalLimiter.js");
    const result = await withGlobalLimit(
      { key: "k", maxInFlight: 1, ttlMs: 1000 },
      async () => "ok"
    );
    expect(result).toBe("ok");
    expect(counter).toBe(0);
    vi.resetModules();
  });

  it("rejects when limit exceeded and releases slot", async () => {
    let counter = 1;
    const redisMock = {
      incr: vi.fn(async () => {
        counter += 1;
        return counter;
      }),
      decr: vi.fn(async () => {
        counter -= 1;
        return counter;
      }),
      pexpire: vi.fn(async () => 1),
      pttl: vi.fn(async () => -1),
      set: vi.fn(async () => "OK")
    };

    vi.doMock("../src/infra/redis.js", () => ({ redis: redisMock }));
    const { withGlobalLimit, GlobalLimitError } = await import("../src/infra/globalLimiter.js");
    await expect(
      withGlobalLimit({ key: "k", maxInFlight: 1, ttlMs: 1000 }, async () => "ok")
    ).rejects.toBeInstanceOf(GlobalLimitError);
    expect(counter).toBe(1);
    vi.resetModules();
  });

  it("throttles concurrent calls when maxInFlight=1", async () => {
    let counter = 0;
    const redisMock = {
      incr: vi.fn(async () => {
        counter += 1;
        return counter;
      }),
      decr: vi.fn(async () => {
        counter -= 1;
        return counter;
      }),
      pexpire: vi.fn(async () => 1),
      pttl: vi.fn(async () => -1),
      set: vi.fn(async () => "OK")
    };

    vi.doMock("../src/infra/redis.js", () => ({ redis: redisMock }));
    const { withGlobalLimit, GlobalLimitError } = await import("../src/infra/globalLimiter.js");
    const gate: { resolve?: () => void } = {};
    const first = withGlobalLimit({ key: "k", maxInFlight: 1, ttlMs: 1000 }, async () => {
      await new Promise<void>((resolve) => {
        gate.resolve = resolve;
      });
      return "first";
    });
    await expect(
      withGlobalLimit({ key: "k", maxInFlight: 1, ttlMs: 1000 }, async () => "second")
    ).rejects.toBeInstanceOf(GlobalLimitError);
    gate.resolve?.();
    await first;
    vi.resetModules();
  });
});
