import { Prisma } from "@prisma/client";
import { prisma } from "../../infra/prisma.js";

type GenerationStage = "text" | "image" | "print";

type AcquireGenerationLockParams = {
  orderId: string;
  lockRunId: string;
  generationRunId?: string | null;
  stage: GenerationStage;
  stuckTtlMs: number;
  nowMs?: number;
};

type AcquireGenerationLockResult =
  | {
      acquired: true;
      orderStatus: string;
      attemptCount: number;
      startedAtMs: number;
      lastProgressAt: string;
      staleTakeover: boolean;
      previousGenerationRunId: string | null;
    }
  | {
      acquired: false;
      reason: "order_missing" | "ready" | "lock_denied" | "race";
      orderStatus?: string;
      existingRunId?: string | null;
      existingGenerationRunId?: string | null;
      lastProgressAt?: string | null;
    };

const MAX_LOCK_RACE_RETRIES = 3;

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function toInt(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.trunc(parsed));
}

function parseIso(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function acquireGenerationLock(
  params: AcquireGenerationLockParams
): Promise<AcquireGenerationLockResult> {
  for (let retry = 0; retry < MAX_LOCK_RACE_RETRIES; retry += 1) {
    const result: AcquireGenerationLockResult = await prisma.$transaction(
      async (tx): Promise<AcquireGenerationLockResult> => {
      const nowMs = params.nowMs ?? Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const nowDate = new Date(nowMs);
      const order = await tx.order.findUnique({
        where: { id: params.orderId },
        select: { id: true, status: true, metadata: true, updatedAt: true, startedAt: true }
      });
      if (!order) {
        return { acquired: false, reason: "order_missing" as const };
      }
      if (order.status === "DONE") {
        return {
          acquired: false,
          reason: "ready" as const,
          orderStatus: order.status
        };
      }

      const metadata = asRecord(order.metadata);
      const ops = asRecord(metadata.ops);
      const existingRunId = typeof ops.runId === "string" ? ops.runId : null;
      const existingGenerationRunId =
        typeof ops.generationRunId === "string" ? ops.generationRunId : null;
      const requestedGenerationRunId =
        typeof params.generationRunId === "string" && params.generationRunId.trim()
          ? params.generationRunId.trim()
          : null;
      const lastProgressAt = typeof ops.lastProgressAt === "string" ? ops.lastProgressAt : null;
      const lastProgressTs = parseIso(lastProgressAt);
      const isSameGenerationRun =
        requestedGenerationRunId !== null &&
        existingGenerationRunId !== null &&
        requestedGenerationRunId === existingGenerationRunId;
      const freshGenerating =
        order.status === "GENERATING" &&
        lastProgressTs !== null &&
        nowMs - lastProgressTs < params.stuckTtlMs &&
        !isSameGenerationRun;

      if (freshGenerating) {
        return {
          acquired: false,
          reason: "lock_denied" as const,
          orderStatus: order.status,
          existingRunId,
          existingGenerationRunId,
          lastProgressAt
        };
      }

      const staleTakeover = order.status === "GENERATING";
      const nextAttemptCount = toInt(ops.attemptCount) + 1;
      const nextMetadata = {
        ...metadata,
        ops: {
          ...ops,
          runId: params.lockRunId,
          generationRunId:
            requestedGenerationRunId
              ? requestedGenerationRunId
              : existingGenerationRunId,
          startedAt: nowIso,
          lastProgressAt: nowIso,
          currentStep: params.stage,
          attemptCount: nextAttemptCount,
          progress: {
            ...asRecord(ops.progress),
            message: `lock_acquired:${params.stage}`
          },
          ...(staleTakeover
            ? {
                lastError: {
                  step: params.stage,
                  message: "Previous generation lock was stale and has been replaced",
                  previousRunId: existingRunId
                }
              }
            : {})
        }
      } as Prisma.InputJsonValue;

      const update = await tx.order.updateMany({
        where: { id: order.id, updatedAt: order.updatedAt },
        data: {
          status: "GENERATING",
          startedAt: order.startedAt ?? nowDate,
          finishedAt: null,
          errorCode: null,
          errorMessage: null,
          metadata: nextMetadata
        }
      });
      if (update.count !== 1) {
        return { acquired: false, reason: "race" as const };
      }

      if (staleTakeover && existingGenerationRunId) {
        await tx.generationRun.updateMany({
          where: {
            id: existingGenerationRunId,
            status: { in: ["QUEUED", "RUNNING"] }
          },
          data: {
            status: "ERROR",
            errorCode: "FAILED_STUCK",
            errorMessage: "Previous run replaced after stale lock detection"
          }
        });
      }

      return {
        acquired: true,
        orderStatus: order.status,
        attemptCount: nextAttemptCount,
        startedAtMs: nowMs,
        lastProgressAt: nowIso,
        staleTakeover,
        previousGenerationRunId: existingGenerationRunId
      } as const;
      }
    );

    if (result.acquired) return result;
    if (
      result.reason === "lock_denied" ||
      result.reason === "ready" ||
      result.reason === "order_missing"
    ) {
      return result;
    }
  }

  return { acquired: false, reason: "race" };
}
