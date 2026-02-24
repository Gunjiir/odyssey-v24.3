import { Prisma } from "@prisma/client";
import { prisma } from "../../infra/prisma.js";
import { env } from "../../infra/env.js";

type OpsStep = "story" | "images" | "pdf" | "upload" | "done" | string;

type OpsProgress = {
  spreadsDone?: number;
  totalSpreads?: number;
  pagesDone?: number;
  totalPages?: number;
  message?: string;
};

type OpsState = {
  startedAt?: string;
  endedAt?: string;
  currentStep?: string;
  lastProgressAt?: string;
  progress?: Record<string, unknown>;
  attempt?: Record<string, number>;
  lastError?: Record<string, unknown>;
};

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function toIsoNow() {
  return new Date().toISOString();
}

function toInt(value: unknown): number | undefined {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return undefined;
  return Math.max(0, Math.trunc(parsed));
}

async function withOrderMetadata<T>(
  orderId: string,
  mutate: (metadata: Record<string, unknown>, nowIso: string) => T
) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, metadata: true }
  });
  if (!order) return null;
  const metadata = asRecord(order.metadata);
  const nowIso = toIsoNow();
  const nextData = mutate(metadata, nowIso);
  return { order, metadata, nowIso, nextData };
}

export async function setStep(orderId: string, stepName: OpsStep, progress?: OpsProgress) {
  const prepared = await withOrderMetadata(orderId, (metadata, nowIso) => {
    const ops = asRecord(metadata.ops);
    const attempt = asRecord(ops.attempt);
    const nextAttempt = {
      ...attempt,
      [stepName]: (toInt(attempt[stepName]) ?? 0) + 1
    };
    const existingProgress = asRecord(ops.progress);
    const nextProgress: Record<string, unknown> = {
      ...existingProgress
    };
    if (progress) {
      if (progress.spreadsDone !== undefined) nextProgress.spreadsDone = toInt(progress.spreadsDone) ?? 0;
      if (progress.totalSpreads !== undefined) nextProgress.totalSpreads = toInt(progress.totalSpreads) ?? 0;
      if (progress.pagesDone !== undefined) nextProgress.pagesDone = toInt(progress.pagesDone) ?? 0;
      if (progress.totalPages !== undefined) nextProgress.totalPages = toInt(progress.totalPages) ?? 0;
      if (progress.message) nextProgress.message = progress.message;
    }
    return {
      ...metadata,
      ops: {
        ...ops,
        startedAt: typeof ops.startedAt === "string" && ops.startedAt.trim() ? ops.startedAt : nowIso,
        currentStep: stepName,
        lastProgressAt: nowIso,
        attempt: nextAttempt,
        progress: nextProgress
      }
    } as Prisma.InputJsonValue;
  });
  if (!prepared) return;
  await prisma.order.update({
    where: { id: orderId },
    data: { metadata: prepared.nextData as Prisma.InputJsonValue }
  });
}

export async function updateProgress(orderId: string, payload: OpsProgress) {
  const prepared = await withOrderMetadata(orderId, (metadata, nowIso) => {
    const ops = asRecord(metadata.ops);
    const currentProgress = asRecord(ops.progress);
    const nextProgress: Record<string, unknown> = { ...currentProgress };
    if (payload.spreadsDone !== undefined) nextProgress.spreadsDone = toInt(payload.spreadsDone) ?? 0;
    if (payload.totalSpreads !== undefined) nextProgress.totalSpreads = toInt(payload.totalSpreads) ?? 0;
    if (payload.pagesDone !== undefined) nextProgress.pagesDone = toInt(payload.pagesDone) ?? 0;
    if (payload.totalPages !== undefined) nextProgress.totalPages = toInt(payload.totalPages) ?? 0;
    if (payload.message !== undefined) nextProgress.message = payload.message;
    return {
      ...metadata,
      ops: {
        ...ops,
        lastProgressAt: nowIso,
        progress: nextProgress
      }
    } as Prisma.InputJsonValue;
  });
  if (!prepared) return;
  await prisma.order.update({
    where: { id: orderId },
    data: { metadata: prepared.nextData as Prisma.InputJsonValue }
  });
}

export async function setError(orderId: string, error: unknown, stepName: OpsStep) {
  const prepared = await withOrderMetadata(orderId, (metadata, nowIso) => {
    const ops = asRecord(metadata.ops);
    const err = error as Record<string, unknown>;
    const message =
      typeof err?.message === "string" && err.message.trim()
        ? err.message.trim()
        : String(error ?? "unknown_error");
    const stack =
      env.NODE_ENV === "development" && typeof err?.stack === "string" ? err.stack : undefined;
    return {
      ...metadata,
      ops: {
        ...ops,
        currentStep: stepName,
        lastProgressAt: nowIso,
        lastError: {
          step: stepName,
          message,
          ...(stack ? { stack } : {})
        }
      }
    } as Prisma.InputJsonValue;
  });
  if (!prepared) return;
  await prisma.order.update({
    where: { id: orderId },
    data: { metadata: prepared.nextData as Prisma.InputJsonValue }
  });
}

export async function setDone(orderId: string, stepName: OpsStep = "done") {
  const prepared = await withOrderMetadata(orderId, (metadata, nowIso) => {
    const ops = asRecord(metadata.ops);
    return {
      ...metadata,
      ops: {
        ...ops,
        currentStep: stepName,
        lastProgressAt: nowIso,
        endedAt: nowIso
      }
    } as Prisma.InputJsonValue;
  });
  if (!prepared) return;
  await prisma.order.update({
    where: { id: orderId },
    data: { metadata: prepared.nextData as Prisma.InputJsonValue }
  });
}

export async function readOpsState(orderId: string): Promise<OpsState | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { metadata: true }
  });
  if (!order) return null;
  const metadata = asRecord(order.metadata);
  return asRecord(metadata.ops) as OpsState;
}

export async function markFailedStuck(params: {
  orderId: string;
  stepName: OpsStep;
  message: string;
  details?: Record<string, unknown>;
}) {
  const prepared = await withOrderMetadata(params.orderId, (metadata, nowIso) => {
    const ops = asRecord(metadata.ops);
    const currentProgress = asRecord(ops.progress);
    return {
      ...metadata,
      ops: {
        ...ops,
        startedAt: typeof ops.startedAt === "string" && ops.startedAt.trim() ? ops.startedAt : nowIso,
        endedAt: nowIso,
        currentStep: params.stepName,
        lastProgressAt: nowIso,
        progress: currentProgress,
        lastError: {
          step: params.stepName,
          message: params.message,
          ...(params.details ? { details: params.details } : {})
        }
      }
    } as Prisma.InputJsonValue;
  });
  if (!prepared) return;
  await prisma.order.update({
    where: { id: params.orderId },
    data: {
      status: "ERROR",
      errorCode: "FAILED_STUCK",
      errorMessage: params.message,
      metadata: prepared.nextData as Prisma.InputJsonValue
    }
  });
}

export async function markFailedTimeout(params: {
  orderId: string;
  stepName: OpsStep;
  message: string;
  details?: Record<string, unknown>;
}) {
  const prepared = await withOrderMetadata(params.orderId, (metadata, nowIso) => {
    const ops = asRecord(metadata.ops);
    const currentProgress = asRecord(ops.progress);
    return {
      ...metadata,
      ops: {
        ...ops,
        startedAt: typeof ops.startedAt === "string" && ops.startedAt.trim() ? ops.startedAt : nowIso,
        endedAt: nowIso,
        currentStep: params.stepName,
        lastProgressAt: nowIso,
        progress: currentProgress,
        lastError: {
          step: params.stepName,
          message: params.message,
          ...(params.details ? { details: params.details } : {})
        }
      }
    } as Prisma.InputJsonValue;
  });
  if (!prepared) return;
  await prisma.order.update({
    where: { id: params.orderId },
    data: {
      status: "ERROR",
      errorCode: "FAILED_TIMEOUT",
      errorMessage: params.message,
      metadata: prepared.nextData as Prisma.InputJsonValue
    }
  });
}

export async function ensureOpsStartedAt(orderId: string): Promise<number | null> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { metadata: true }
  });
  if (!order) return null;
  const metadata = asRecord(order.metadata);
  const ops = asRecord(metadata.ops);
  const existingStartedAt = typeof ops.startedAt === "string" ? ops.startedAt.trim() : "";
  const parsedExisting = Date.parse(existingStartedAt);
  if (Number.isFinite(parsedExisting)) return parsedExisting;

  const nowIso = toIsoNow();
  const nextMetadata = {
    ...metadata,
    ops: {
      ...ops,
      startedAt: nowIso,
      lastProgressAt:
        typeof ops.lastProgressAt === "string" && ops.lastProgressAt.trim() ? ops.lastProgressAt : nowIso
    }
  } as Prisma.InputJsonValue;
  await prisma.order.update({
    where: { id: orderId },
    data: { metadata: nextMetadata }
  });
  return Date.parse(nowIso);
}
