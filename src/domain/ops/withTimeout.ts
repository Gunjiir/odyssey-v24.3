import { markFailedTimeout, readOpsState } from "./heartbeat.js";
import { OPS_TIMEOUTS } from "./timeouts.js";

export class TimeoutError extends Error {
  code = "FAILED_TIMEOUT";
  stepName: string;
  orderId: string;
  timeoutMs: number;
  details?: Record<string, unknown>;

  constructor(params: {
    message: string;
    stepName: string;
    orderId: string;
    timeoutMs: number;
    details?: Record<string, unknown>;
  }) {
    super(params.message);
    this.name = "TimeoutError";
    this.stepName = params.stepName;
    this.orderId = params.orderId;
    this.timeoutMs = params.timeoutMs;
    this.details = params.details;
  }
}

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  params: {
    stepName: string;
    orderId: string;
    details?: Record<string, unknown>;
  }
): Promise<T> {
  let effectiveTimeoutMs = ms;
  let timeoutReason: "STEP" | "GLOBAL" = "STEP";
  const ops = await readOpsState(params.orderId);
  const startedAtRaw = String(ops?.startedAt ?? "").trim();
  const startedAtMs = Date.parse(startedAtRaw);
  if (Number.isFinite(startedAtMs)) {
    const elapsedMs = Date.now() - startedAtMs;
    const remainingMs = OPS_TIMEOUTS.OPS_MAX_ORDER_DURATION_MS - elapsedMs;
    if (remainingMs <= 0) {
      const timeoutError = new TimeoutError({
        message: "Global timeout exceeded (20m)",
        stepName: params.stepName,
        orderId: params.orderId,
        timeoutMs: OPS_TIMEOUTS.OPS_MAX_ORDER_DURATION_MS,
        details: {
          elapsedMs,
          maxOrderDurationMs: OPS_TIMEOUTS.OPS_MAX_ORDER_DURATION_MS,
          ...(params.details ?? {})
        }
      });
      await markFailedTimeout({
        orderId: params.orderId,
        stepName: params.stepName,
        message: timeoutError.message,
        details: timeoutError.details
      });
      throw timeoutError;
    }
    if (remainingMs < effectiveTimeoutMs) {
      effectiveTimeoutMs = remainingMs;
      timeoutReason = "GLOBAL";
    }
  }
  let timer: NodeJS.Timeout | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new TimeoutError({
          message:
            timeoutReason === "GLOBAL"
              ? "Global timeout exceeded (20m)"
              : `Timeout reached for step ${params.stepName} (${effectiveTimeoutMs}ms)`,
          stepName: params.stepName,
          orderId: params.orderId,
          timeoutMs: timeoutReason === "GLOBAL" ? OPS_TIMEOUTS.OPS_MAX_ORDER_DURATION_MS : effectiveTimeoutMs,
          details: {
            timeoutReason,
            ...(params.details ?? {})
          }
        })
      );
    }, effectiveTimeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } catch (err) {
    if (err instanceof TimeoutError) {
      await markFailedTimeout({
        orderId: params.orderId,
        stepName: params.stepName,
        message: err.message,
        details: {
          timeoutMs: effectiveTimeoutMs,
          timeoutReason,
          ...(params.details ?? {})
        }
      });
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
