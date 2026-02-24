import { beforeEach, describe, expect, it, vi } from "vitest";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";

type OrderState = {
  id: string;
  status: string;
  metadata: Record<string, unknown>;
  updatedAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  errorCode: string | null;
  errorMessage: string | null;
};

type GenerationRunState = {
  id: string;
  status: string;
  errorCode: string | null;
  errorMessage: string | null;
};

const state: {
  order: OrderState;
  generationRuns: Map<string, GenerationRunState>;
} = {
  order: {
    id: "order-1",
    status: "QUEUED",
    metadata: {},
    updatedAt: new Date("2026-02-18T10:00:00.000Z"),
    startedAt: null,
    finishedAt: null,
    errorCode: null,
    errorMessage: null
  },
  generationRuns: new Map<string, GenerationRunState>()
};

const prismaMock = {
  $transaction: vi.fn(async (fn: any) =>
    fn({
      order: {
        findUnique: async ({ where }: any) => {
          if (where?.id !== state.order.id) return null;
          return {
            id: state.order.id,
            status: state.order.status,
            metadata: state.order.metadata,
            updatedAt: state.order.updatedAt,
            startedAt: state.order.startedAt
          };
        },
        updateMany: async ({ where, data }: any) => {
          if (where?.id !== state.order.id) return { count: 0 };
          const whereUpdatedAt = where?.updatedAt;
          const currentUpdatedAt = state.order.updatedAt;
          if (
            !(whereUpdatedAt instanceof Date) ||
            whereUpdatedAt.getTime() !== currentUpdatedAt.getTime()
          ) {
            return { count: 0 };
          }
          if (typeof data?.status === "string") state.order.status = data.status;
          if (data?.metadata && typeof data.metadata === "object") {
            state.order.metadata = data.metadata as Record<string, unknown>;
          }
          state.order.startedAt =
            data?.startedAt instanceof Date ? data.startedAt : state.order.startedAt;
          state.order.finishedAt =
            data?.finishedAt instanceof Date || data?.finishedAt === null
              ? data.finishedAt
              : state.order.finishedAt;
          state.order.errorCode =
            typeof data?.errorCode === "string" || data?.errorCode === null
              ? data.errorCode
              : state.order.errorCode;
          state.order.errorMessage =
            typeof data?.errorMessage === "string" || data?.errorMessage === null
              ? data.errorMessage
              : state.order.errorMessage;
          state.order.updatedAt = new Date(state.order.updatedAt.getTime() + 1000);
          return { count: 1 };
        }
      },
      generationRun: {
        updateMany: async ({ where, data }: any) => {
          const run = state.generationRuns.get(where?.id);
          if (!run) return { count: 0 };
          const statuses = Array.isArray(where?.status?.in) ? where.status.in : [];
          if (statuses.length && !statuses.includes(run.status)) return { count: 0 };
          run.status = data.status ?? run.status;
          run.errorCode = data.errorCode ?? run.errorCode;
          run.errorMessage = data.errorMessage ?? run.errorMessage;
          state.generationRuns.set(run.id, run);
          return { count: 1 };
        }
      }
    })
  )
};

vi.mock("../src/infra/prisma.js", () => ({
  prisma: prismaMock
}));

const { acquireGenerationLock } = await import("../src/orchestration/worker/generationLock.js");

describe("generation lock idempotence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.order = {
      id: "order-1",
      status: "QUEUED",
      metadata: {},
      updatedAt: new Date("2026-02-18T10:00:00.000Z"),
      startedAt: null,
      finishedAt: null,
      errorCode: null,
      errorMessage: null
    };
    state.generationRuns = new Map<string, GenerationRunState>();
  });

  it("allows only one active acquisition for the same order", async () => {
    const nowMs = Date.parse("2026-02-18T10:00:00.000Z");
    const first = await acquireGenerationLock({
      orderId: "order-1",
      lockRunId: "lock-1",
      generationRunId: "run-1",
      stage: "text",
      stuckTtlMs: 5 * 60 * 1000,
      nowMs
    });
    const second = await acquireGenerationLock({
      orderId: "order-1",
      lockRunId: "lock-2",
      generationRunId: "run-1",
      stage: "text",
      stuckTtlMs: 5 * 60 * 1000,
      nowMs: nowMs + 1000
    });

    expect(first.acquired).toBe(true);
    expect(second).toMatchObject({ acquired: false, reason: "lock_denied" });
  });

  it("returns no-op on retry after one minute when heartbeat is fresh", async () => {
    const baseMs = Date.parse("2026-02-18T10:00:00.000Z");
    await acquireGenerationLock({
      orderId: "order-1",
      lockRunId: "lock-1",
      generationRunId: "run-1",
      stage: "text",
      stuckTtlMs: 5 * 60 * 1000,
      nowMs: baseMs
    });

    const retry = await acquireGenerationLock({
      orderId: "order-1",
      lockRunId: "lock-2",
      generationRunId: "run-1",
      stage: "text",
      stuckTtlMs: 5 * 60 * 1000,
      nowMs: baseMs + 60 * 1000
    });
    expect(retry).toMatchObject({ acquired: false, reason: "lock_denied" });
  });

  it("takes over stale lock and marks previous run FAILED_STUCK", async () => {
    const nowMs = Date.parse("2026-02-18T10:20:00.000Z");
    state.order.status = "GENERATING";
    state.order.metadata = {
      ops: {
        runId: "old-lock",
        generationRunId: "run-old",
        lastProgressAt: new Date(nowMs - 10 * 60 * 1000).toISOString()
      }
    };
    state.generationRuns.set("run-old", {
      id: "run-old",
      status: "RUNNING",
      errorCode: null,
      errorMessage: null
    });

    const takeover = await acquireGenerationLock({
      orderId: "order-1",
      lockRunId: "lock-new",
      generationRunId: "run-new",
      stage: "text",
      stuckTtlMs: 5 * 60 * 1000,
      nowMs
    });

    expect(takeover).toMatchObject({
      acquired: true,
      staleTakeover: true,
      previousGenerationRunId: "run-old"
    });
    expect(state.generationRuns.get("run-old")).toMatchObject({
      status: "ERROR",
      errorCode: "FAILED_STUCK"
    });
  });
});
