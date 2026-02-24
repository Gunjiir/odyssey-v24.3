import { markFailedStuck, markFailedTimeout, readOpsState } from "./heartbeat.js";

export class StuckOrderError extends Error {
  code = "FAILED_STUCK";
  stepName: string;
  orderId: string;
  ageMs: number;

  constructor(params: { message: string; stepName: string; orderId: string; ageMs: number }) {
    super(params.message);
    this.name = "StuckOrderError";
    this.stepName = params.stepName;
    this.orderId = params.orderId;
    this.ageMs = params.ageMs;
  }
}

export class OrderTimeoutError extends Error {
  code = "FAILED_TIMEOUT";
  stepName: string;
  orderId: string;
  elapsedMs: number;

  constructor(params: { message: string; stepName: string; orderId: string; elapsedMs: number }) {
    super(params.message);
    this.name = "OrderTimeoutError";
    this.stepName = params.stepName;
    this.orderId = params.orderId;
    this.elapsedMs = params.elapsedMs;
  }
}

export async function assertProgressFresh(params: {
  orderId: string;
  stepName: string;
  ttlMs: number;
  nowMs?: number;
}) {
  const ops = await readOpsState(params.orderId);
  const lastProgressAt = String(ops?.lastProgressAt ?? "").trim();
  if (!lastProgressAt) return;
  const lastTs = Date.parse(lastProgressAt);
  if (!Number.isFinite(lastTs)) return;
  const nowMs = params.nowMs ?? Date.now();
  const ageMs = nowMs - lastTs;
  if (ageMs <= params.ttlMs) return;

  const error = new StuckOrderError({
    message: `No progress for ${ageMs}ms on step ${params.stepName}`,
    stepName: params.stepName,
    orderId: params.orderId,
    ageMs
  });
  await markFailedStuck({
    orderId: params.orderId,
    stepName: params.stepName,
    message: error.message,
    details: {
      ageMs,
      ttlMs: params.ttlMs,
      lastProgressAt
    }
  });
  throw error;
}

export async function assertWithinOrderDuration(params: {
  orderId: string;
  stepName: string;
  startedAtMs: number;
  maxDurationMs: number;
  nowMs?: number;
}) {
  const nowMs = params.nowMs ?? Date.now();
  const elapsedMs = nowMs - params.startedAtMs;
  if (elapsedMs <= params.maxDurationMs) return;
  const error = new OrderTimeoutError({
    message: "Global timeout exceeded (20m)",
    stepName: params.stepName,
    orderId: params.orderId,
    elapsedMs
  });
  await markFailedTimeout({
    orderId: params.orderId,
    stepName: params.stepName,
    message: error.message,
    details: {
      elapsedMs,
      maxDurationMs: params.maxDurationMs
    }
  });
  throw error;
}
