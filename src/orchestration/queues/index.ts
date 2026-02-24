import { Queue } from "bullmq";
import { redis } from "../../infra/redis.js";
import { env } from "../../infra/env.js";

const GENERATION_ATTEMPTS_MAX = 2;
const GENERATION_BACKOFF_FIXED_MS = 20 * 60 * 1000;

function resolveGenerationAttempts() {
  return Math.min(GENERATION_ATTEMPTS_MAX, Math.max(1, Math.trunc(env.OPS_JOB_ATTEMPTS)));
}

function resolveGenerationBackoff() {
  const attempts = resolveGenerationAttempts();
  if (attempts <= 1) return undefined;
  return { type: "fixed" as const, delay: GENERATION_BACKOFF_FIXED_MS };
}

export const textGenerationQueue = new Queue("text-generation", {
  connection: redis,
  skipVersionCheck: env.NODE_ENV !== "production",
  defaultJobOptions: {
    attempts: resolveGenerationAttempts(),
    backoff: resolveGenerationBackoff(),
    removeOnComplete: true,
    removeOnFail: 100
  }
});

export const imageGenerationQueue = new Queue("image-generation", {
  connection: redis,
  skipVersionCheck: env.NODE_ENV !== "production",
  defaultJobOptions: {
    attempts: resolveGenerationAttempts(),
    backoff: resolveGenerationBackoff(),
    removeOnComplete: true,
    removeOnFail: 100
  }
});

export const printPrepQueue = new Queue("print-prep", {
  connection: redis,
  skipVersionCheck: env.NODE_ENV !== "production",
  defaultJobOptions: {
    attempts: resolveGenerationAttempts(),
    backoff: resolveGenerationBackoff(),
    removeOnComplete: true,
    removeOnFail: 100
  }
});

export const regenQueue = new Queue("regen", {
  connection: redis,
  skipVersionCheck: env.NODE_ENV !== "production"
});

// Backward-compatible export (legacy name).
export const generationQueue = textGenerationQueue;

export const QUEUE_PRIORITIES = {
  text: 10,
  image: 5,
  print: 1,
  regen: 3
} as const;

export function toBullmqJobId(jobId: string) {
  // BullMQ rejects ":" in custom IDs.
  return String(jobId).replace(/:/g, "__");
}

export function buildGenerationJobOptions(params: {
  priority: number;
  jobId: string;
  delay?: number;
}) {
  const attempts = resolveGenerationAttempts();
  const backoff = resolveGenerationBackoff();
  return {
    jobId: toBullmqJobId(params.jobId),
    priority: params.priority,
    ...(params.delay && params.delay > 0 ? { delay: params.delay } : {}),
    attempts,
    ...(backoff ? { backoff } : {}),
    removeOnComplete: true,
    removeOnFail: 100
  };
}
