import type { ConnectionOptions, WorkerOptions } from "bullmq";
import { env } from "../../infra/env.js";

const MIN_LOCK_DURATION_MS = 25 * 60 * 1000;

export function buildCommonWorkerOptions(connection: ConnectionOptions): WorkerOptions {
  return {
    connection,
    skipVersionCheck: env.NODE_ENV !== "production",
    lockDuration: Math.max(MIN_LOCK_DURATION_MS, env.OPS_WORKER_LOCK_DURATION_MS),
    stalledInterval: env.OPS_WORKER_STALLED_INTERVAL_MS,
    maxStalledCount: 1
  };
}

export function buildTextWorkerOptions(
  connection: ConnectionOptions
): WorkerOptions {
  return {
    ...buildCommonWorkerOptions(connection),
    concurrency: env.TEXT_WORKER_CONCURRENCY,
    limiter: {
      max: env.TEXT_RATE_LIMIT_MAX,
      duration: env.TEXT_RATE_LIMIT_WINDOW_MS
    }
  };
}
