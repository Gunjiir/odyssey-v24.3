import { QUEUE_PRIORITIES, buildGenerationJobOptions, textGenerationQueue } from "./index.js";
import { prisma } from "../../infra/prisma.js";
import { OPS_TIMEOUTS } from "../../domain/ops/timeouts.js";

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function parseIso(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function isFreshSessionOrder(params: {
  status: string;
  metadata: unknown;
  updatedAt: Date;
  nowMs: number;
}) {
  if (params.status === "QUEUED") {
    return params.nowMs - params.updatedAt.getTime() < OPS_TIMEOUTS.STUCK_TTL_MS;
  }
  if (params.status !== "GENERATING") return false;
  const ops = asRecord(asRecord(params.metadata).ops);
  const lastProgressAt = parseIso(ops.lastProgressAt);
  const referenceTs = lastProgressAt ?? params.updatedAt.getTime();
  return params.nowMs - referenceTs < OPS_TIMEOUTS.STUCK_TTL_MS;
}

export type EnqueueTextJobParams = {
  orderId: string;
  sessionId?: string;
  runId?: string;
  includeCorrections?: boolean;
  correctionsOnly?: boolean;
  stage?: "text";
  suffix?: string;
};

export function buildTextJobId(params: {
  orderId: string;
  runId?: string;
  suffix?: string;
}) {
  const suffix =
    typeof params.suffix === "string" && params.suffix.trim().length > 0
      ? params.suffix.trim()
      : null;
  if (suffix) {
    return `order:${params.orderId}:${suffix}`;
  }
  const runId =
    typeof params.runId === "string" && params.runId.trim().length > 0
      ? params.runId.trim()
      : null;
  if (runId) {
    return `order:${params.orderId}:run:${runId}`;
  }
  return `order:${params.orderId}`;
}

export async function enqueueTextGenerationJob(params: EnqueueTextJobParams): Promise<{
  enqueued: boolean;
  jobId: string;
  reason?: string;
}> {
  const jobId = buildTextJobId({
    orderId: params.orderId,
    runId: params.runId,
    suffix: params.suffix
  });
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    select: { status: true, metadata: true, onboardingSessionId: true, updatedAt: true }
  });
  const nowMs = Date.now();
  const ops =
    order?.metadata && typeof order.metadata === "object" && !Array.isArray(order.metadata)
      ? ((order.metadata as Record<string, unknown>).ops as Record<string, unknown> | undefined)
      : undefined;
  const lastProgressAt = typeof ops?.lastProgressAt === "string" ? ops.lastProgressAt.trim() : "";
  const lastTs = Date.parse(lastProgressAt);
  const isFreshGenerating =
    order?.status === "GENERATING" &&
    Number.isFinite(lastTs) &&
    nowMs - lastTs < OPS_TIMEOUTS.STUCK_TTL_MS;
  const hasExplicitRunId =
    typeof params.runId === "string" && params.runId.trim().length > 0;
  if (isFreshGenerating && !hasExplicitRunId) {
    console.log(
      JSON.stringify({
        event: "enqueue_text_skip_generating_fresh",
        orderId: params.orderId,
        jobId,
        lastProgressAt
      })
    );
    return { enqueued: false, jobId, reason: "generating_fresh" };
  }
  const sessionId = params.sessionId ?? order?.onboardingSessionId;
  if (sessionId) {
    const conflictingOrder = await prisma.order.findFirst({
      where: {
        onboardingSessionId: sessionId,
        id: { not: params.orderId },
        status: { in: ["QUEUED", "GENERATING"] }
      },
      orderBy: { updatedAt: "desc" },
      select: { id: true, status: true, metadata: true, updatedAt: true }
    });
    if (
      conflictingOrder &&
      isFreshSessionOrder({
        status: conflictingOrder.status,
        metadata: conflictingOrder.metadata,
        updatedAt: conflictingOrder.updatedAt,
        nowMs
      })
    ) {
      console.log(
        JSON.stringify({
          event: "enqueue_text_skip_session_locked",
          orderId: params.orderId,
          blockedByOrderId: conflictingOrder.id,
          sessionId,
          jobId
        })
      );
      return { enqueued: false, jobId, reason: "session_locked" };
    }
  }
  try {
    await textGenerationQueue.add(
      "text-generation",
      {
        orderId: params.orderId,
        sessionId: params.sessionId,
        runId: params.runId,
        includeCorrections: params.includeCorrections,
        correctionsOnly: params.correctionsOnly,
        stage: params.stage ?? "text"
      },
      buildGenerationJobOptions({
        jobId,
        priority: QUEUE_PRIORITIES.text
      })
    );
    return { enqueued: true, jobId, reason: "enqueued" };
  } catch (err: any) {
    const message = String(err?.message ?? "");
    if (
      message.includes("Redis version needs to be greater or equal than 5.0.0") ||
      message.includes("ECONNREFUSED")
    ) {
      console.warn(
        JSON.stringify({
          event: "enqueue_text_queue_unavailable",
          orderId: params.orderId,
          jobId,
          error: message
        })
      );
      return { enqueued: false, jobId, reason: "queue_unavailable" };
    }
    if (err?.name !== "JobExistsError" && !message.includes("Job exists")) {
      throw err;
    }
    return { enqueued: false, jobId, reason: "job_exists" };
  }
}
