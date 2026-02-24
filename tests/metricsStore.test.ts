import { describe, expect, it, vi, beforeEach } from "vitest";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.METRICS_BACKEND = "redis";

const execMock = vi.fn(async () => [
  ["hincrby", 1],
  ["expire", 1],
  ["hincrbyfloat", 1],
  ["hsetnx", 1],
  ["hget", "10"],
  ["hget", "10"]
]);

const multiMock = vi.fn(() => ({
  hincrby: vi.fn().mockReturnThis(),
  expire: vi.fn().mockReturnThis(),
  hincrbyfloat: vi.fn().mockReturnThis(),
  hsetnx: vi.fn().mockReturnThis(),
  hget: vi.fn().mockReturnThis(),
  exec: execMock
}));

const hgetallMock = vi.fn(async () => ({}));

vi.mock("../src/infra/redis.js", () => ({
  redis: {
    multi: multiMock,
    hgetall: hgetallMock
  }
}));

describe("metricsStore (redis)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("increments counters with TTL", async () => {
    const { incMetric } = await import("../src/infra/metricsStore.js");
    await incMetric("worker_step_success", { step: "text" });
    expect(multiMock).toHaveBeenCalled();
    const chain = multiMock.mock.results[0]?.value;
    expect(chain.hincrby).toHaveBeenCalled();
    expect(chain.expire).toHaveBeenCalled();
  });

  it("records timers with min/max", async () => {
    const { observeMetricTimer } = await import("../src/infra/metricsStore.js");
    await observeMetricTimer("provider_call_duration_ms", 10, { provider: "llm" });
    expect(multiMock).toHaveBeenCalled();
    expect(execMock).toHaveBeenCalled();
  });

  it("aggregates metrics window", async () => {
    hgetallMock
      .mockResolvedValueOnce({ "download_error{kind=book,status=500}": "2" })
      .mockResolvedValueOnce({
        "provider_call_duration_ms{provider=llm}|count": "1",
        "provider_call_duration_ms{provider=llm}|sum": "10",
        "provider_call_duration_ms{provider=llm}|min": "10",
        "provider_call_duration_ms{provider=llm}|max": "10"
      });
    const { getMetricsWindow } = await import("../src/infra/metricsStore.js");
    const window = await getMetricsWindow({ hoursBack: 1 });
    expect(window.counters[0]?.metric).toContain("download_error");
    expect(window.timers[0]?.metric).toContain("provider_call_duration_ms");
  });
});
