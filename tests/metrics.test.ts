import { describe, expect, it, vi } from "vitest";

vi.mock("../src/infra/metricsStore.js", () => ({
  incMetric: vi.fn(async () => undefined),
  observeMetricTimer: vi.fn(async () => undefined),
  getMetricsWindow: vi.fn(async () => ({
    counters: [],
    timers: [],
    windowHours: 1,
    updatedAt: new Date().toISOString()
  }))
}));

const { incCounter, getMetricsSnapshot } = await import("../src/infra/observability.js");

describe("metrics counters", () => {
  it("increments in-memory counters", async () => {
    incCounter("worker_stage_success", { stage: "text" });
    const snap = await getMetricsSnapshot();
    const found = snap.counters.find((c: any) => c.metric.startsWith("worker_stage_success"));
    expect(found?.value).toBeGreaterThan(0);
  });
});
