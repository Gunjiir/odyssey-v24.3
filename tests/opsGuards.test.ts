import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";

const state: {
  metadata: Record<string, unknown>;
  status: string;
  errorCode: string | null;
  errorMessage: string | null;
} = {
  metadata: {},
  status: "QUEUED",
  errorCode: null,
  errorMessage: null
};

const findUniqueMock = vi.fn(async ({ where }: any) => {
  if (where?.id !== "o1") return null;
  return { id: "o1", metadata: state.metadata };
});

const updateMock = vi.fn(async ({ where, data }: any) => {
  if (where?.id !== "o1") return null;
  if (data?.metadata) state.metadata = data.metadata as Record<string, unknown>;
  if (typeof data?.status === "string") state.status = data.status;
  if (typeof data?.errorCode === "string" || data?.errorCode === null) state.errorCode = data.errorCode;
  if (typeof data?.errorMessage === "string" || data?.errorMessage === null) {
    state.errorMessage = data.errorMessage;
  }
  return { id: "o1", metadata: state.metadata };
});

vi.mock("../src/infra/prisma.js", () => ({
  prisma: {
    order: {
      findUnique: findUniqueMock,
      update: updateMock
    }
  }
}));

const { withTimeout } = await import("../src/domain/ops/withTimeout.js");
const { setStep, updateProgress } = await import("../src/domain/ops/heartbeat.js");
const { assertProgressFresh, assertWithinOrderDuration } = await import("../src/domain/ops/stuckDetector.js");
const { OPS_TIMEOUTS } = await import("../src/domain/ops/timeouts.js");
const { precheckPdfResources } = await import("../src/domain/ops/pdfPrecheck.js");

describe("ops guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.metadata = {};
    state.status = "QUEUED";
    state.errorCode = null;
    state.errorMessage = null;
  });

  it("withTimeout marks FAILED_TIMEOUT on slow promise", async () => {
    vi.useFakeTimers();
    try {
      const pending = new Promise<never>(() => undefined);
      const guarded = withTimeout(pending, 100, {
        stepName: "story",
        orderId: "o1",
        details: { phase: "unit-test" }
      });
      const rejection = expect(guarded).rejects.toMatchObject({ code: "FAILED_TIMEOUT" });
      await vi.advanceTimersByTimeAsync(120);
      await rejection;
      expect(state.status).toBe("ERROR");
      expect(state.errorCode).toBe("FAILED_TIMEOUT");
      expect(String(state.errorMessage ?? "")).toContain("Timeout reached for step story");
    } finally {
      vi.useRealTimers();
    }
  });

  it("stuck detector marks FAILED_STUCK when progress is stale", async () => {
    const nowMs = Date.parse("2026-02-18T12:00:00.000Z");
    state.metadata = {
      ops: {
        currentStep: "images",
        lastProgressAt: new Date(nowMs - 10 * 60 * 1000).toISOString(),
        progress: { spreadsDone: 3, totalSpreads: 12 }
      }
    };

    await expect(
      assertProgressFresh({
        orderId: "o1",
        stepName: "images",
        ttlMs: 5 * 60 * 1000,
        nowMs
      })
    ).rejects.toMatchObject({ code: "FAILED_STUCK" });

    expect(state.errorCode).toBe("FAILED_STUCK");
    expect(state.status).toBe("ERROR");
  });

  it("global cap triggers FAILED_TIMEOUT after 20 minutes", async () => {
    const startedAtMs = Date.parse("2026-02-18T12:00:00.000Z");
    state.metadata = {
      ops: {
        startedAt: new Date(startedAtMs).toISOString(),
        currentStep: "images",
        lastProgressAt: new Date(startedAtMs + 2 * 60 * 1000).toISOString(),
        progress: { spreadsDone: 9, totalSpreads: 12 }
      }
    };

    await expect(
      assertWithinOrderDuration({
        orderId: "o1",
        stepName: "images",
        startedAtMs,
        maxDurationMs: 20 * 60 * 1000,
        nowMs: startedAtMs + 20 * 60 * 1000 + 1
      })
    ).rejects.toMatchObject({ code: "FAILED_TIMEOUT" });

    expect(state.errorCode).toBe("FAILED_TIMEOUT");
    expect(state.status).toBe("ERROR");
    expect(String(state.errorMessage ?? "")).toContain("Global timeout exceeded (20m)");
  });

  it("heartbeat updates lastProgressAt and counters", async () => {
    await setStep("o1", "images", { totalSpreads: 12 });
    const firstTs = String((state.metadata as any)?.ops?.lastProgressAt ?? "");
    expect(firstTs).toBeTruthy();

    await updateProgress("o1", { spreadsDone: 4, message: "images progressing" });
    const ops = (state.metadata as any).ops;
    expect(Number(ops?.progress?.spreadsDone)).toBe(4);
    expect(Number(ops?.progress?.totalSpreads)).toBe(12);
    expect(String(ops?.progress?.message ?? "")).toContain("progressing");
    expect(Date.parse(String(ops?.lastProgressAt ?? ""))).toBeGreaterThanOrEqual(Date.parse(firstTs));
  });

  it("pdf precheck substitutes placeholder for missing local image path", () => {
    const result = precheckPdfResources({
      imageResults: [{ page: 1, url: "C:\\tmp\\missing-image.png" }],
      totalPages: 2,
      placeholderUrl: "https://cdn.example.test/placeholder.png",
      fileExists: () => false
    });

    expect(result.missingLocalFiles).toEqual(["C:\\tmp\\missing-image.png"]);
    expect(result.missingPages).toEqual([2]);
    expect(result.usedPlaceholder).toBe(true);
    expect(result.normalizedResults).toEqual([
      { page: 1, url: "https://cdn.example.test/placeholder.png" },
      { page: 2, url: "https://cdn.example.test/placeholder.png" }
    ]);
  });

  it("uses retry cap=1 for images and keeps placeholder fallback path", () => {
    expect(OPS_TIMEOUTS.IMAGE_RETRY_MAX).toBe(1);
    const result = precheckPdfResources({
      imageResults: [{ page: 1, url: "C:\\tmp\\missing-image.png" }],
      totalPages: 1,
      placeholderUrl: "https://cdn.example.test/placeholder.png",
      fileExists: () => false
    });
    expect(result.normalizedResults[0]?.url).toContain("placeholder");
  });
});
