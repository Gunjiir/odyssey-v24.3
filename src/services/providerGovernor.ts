import { env } from "../infra/env.js";
import { redis } from "../infra/redis.js";
import { incCounter, observeTimer } from "../infra/observability.js";

type ProviderContext = {
  requestId?: string;
  jobId?: string;
  orderId?: string;
};

type ProviderGovernorOptions = {
  provider: string;
  fn: () => Promise<any>;
  maxInFlight?: number;
  attempts?: number;
  baseDelayMs?: number;
  backoff?: number;
  jitterMs?: number;
  circuitBreaker?: {
    threshold?: number;
    windowSec?: number;
    openSec?: number;
    statuses?: number[];
  };
  context?: ProviderContext;
};

type SemaphoreState = {
  limit: number;
  active: number;
  queue: Array<() => void>;
};

type CircuitState = {
  count: number;
  windowEndsAt: number;
  openUntil: number;
};

const semaphores = new Map<string, SemaphoreState>();
const circuitMemory = new Map<string, CircuitState>();

export class ProviderCircuitOpenError extends Error {
  provider: string;
  constructor(provider: string) {
    super(`PROVIDER_CIRCUIT_OPEN:${provider}`);
    this.provider = provider;
  }
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function getSemaphore(provider: string, limit: number): SemaphoreState {
  const existing = semaphores.get(provider);
  if (existing) {
    existing.limit = limit;
    return existing;
  }
  const state: SemaphoreState = { limit, active: 0, queue: [] };
  semaphores.set(provider, state);
  return state;
}

async function acquire(provider: string, limit: number) {
  const state = getSemaphore(provider, limit);
  if (state.active < state.limit) {
    state.active += 1;
    return () => {
      state.active -= 1;
      const next = state.queue.shift();
      if (next) next();
    };
  }
  await new Promise<void>((resolve) => state.queue.push(resolve));
  state.active += 1;
  return () => {
    state.active -= 1;
    const next = state.queue.shift();
    if (next) next();
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter(ms: number, jitterMs: number) {
  if (jitterMs <= 0) return ms;
  return ms + Math.floor(Math.random() * jitterMs);
}

function extractStatus(err: any): number | null {
  const direct =
    typeof err?.status === "number"
      ? err.status
      : typeof err?.statusCode === "number"
      ? err.statusCode
      : typeof err?.response?.status === "number"
      ? err.response.status
      : null;
  if (direct) return direct;
  const msg = String(err?.message ?? "");
  const match = msg.match(/\b(429|4\d\d|5\d\d)\b/);
  if (match) return Number(match[1]);
  return null;
}

function isRetryable(status: number | null, err: any) {
  if (status === 429 || (status !== null && status >= 500)) return true;
  const msg = String(err?.message ?? "").toLowerCase();
  return msg.includes("timeout") || msg.includes("temporar") || msg.includes("overloaded");
}

function isRedisReady() {
  return Boolean(env.REDIS_URL && redis.status === "ready");
}

async function isCircuitOpen(provider: string): Promise<boolean> {
  if (isRedisReady()) {
    const key = `provider:cb:open:${provider}`;
    const value = await redis.get(key);
    return Boolean(value);
  }
  const now = nowSec();
  const state = circuitMemory.get(provider);
  return Boolean(state && state.openUntil > now);
}

async function recordFailure(params: {
  provider: string;
  status: number | null;
  threshold: number;
  windowSec: number;
  openSec: number;
  statuses?: number[];
  isImageProvider: boolean;
}) {
  const status = params.status;
  const allowed =
    params.statuses && params.statuses.length > 0
      ? status !== null && params.statuses.includes(status)
      : status === 429 || (status !== null && status >= 500);
  if (!allowed) return;
  if (isRedisReady()) {
    const countKey = `provider:cb:count:${params.provider}`;
    const openKey = `provider:cb:open:${params.provider}`;
    const count = await redis.incr(countKey);
    if (count === 1) {
      await redis.expire(countKey, params.windowSec);
    }
    if (count >= params.threshold) {
      await redis.set(openKey, "1", "EX", params.openSec);
      incCounter("provider_circuit_open", { provider: params.provider });
      if (params.isImageProvider) {
        incCounter("image_circuit_open_count", { provider: params.provider });
      }
    }
    return;
  }
  const now = nowSec();
  const current = circuitMemory.get(params.provider);
  const withinWindow = current && current.windowEndsAt > now;
  const next: CircuitState = withinWindow
    ? {
        count: current!.count + 1,
        windowEndsAt: current!.windowEndsAt,
        openUntil: current!.openUntil
      }
    : { count: 1, windowEndsAt: now + params.windowSec, openUntil: 0 };
  if (next.count >= params.threshold) {
    next.openUntil = now + params.openSec;
    incCounter("provider_circuit_open", { provider: params.provider });
    if (params.isImageProvider) {
      incCounter("image_circuit_open_count", { provider: params.provider });
    }
  }
  circuitMemory.set(params.provider, next);
}

async function resetFailureCount(provider: string) {
  if (isRedisReady()) {
    const countKey = `provider:cb:count:${provider}`;
    await redis.del(countKey);
    return;
  }
  if (circuitMemory.has(provider)) {
    circuitMemory.delete(provider);
  }
}

function logProviderCall(params: {
  provider: string;
  status: string | number;
  durationMs: number;
  attempt: number;
  context?: ProviderContext;
}) {
  console.log(
    JSON.stringify({
      event: "provider_call",
      provider: params.provider,
      status: params.status,
      durationMs: params.durationMs,
      attempt: params.attempt,
      requestId: params.context?.requestId,
      jobId: params.context?.jobId,
      orderId: params.context?.orderId
    })
  );
}

export async function withProviderGovernor<T>(options: ProviderGovernorOptions): Promise<T> {
  const provider = options.provider;
  const isImageProvider = provider.startsWith("image:");
  const maxInFlight = Math.max(
    1,
    options.maxInFlight ??
      (isImageProvider ? env.IMAGE_CONCURRENCY ?? env.PROVIDER_MAX_INFLIGHT : env.PROVIDER_MAX_INFLIGHT) ??
      2
  );
  const attempts = Math.max(1, options.attempts ?? env.PROVIDER_RETRY_ATTEMPTS ?? 3);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? env.PROVIDER_RETRY_BASE_DELAY_MS ?? 500);
  const backoff = Math.max(1, options.backoff ?? env.PROVIDER_RETRY_BACKOFF ?? 2);
  const jitterMs = Math.max(0, options.jitterMs ?? env.PROVIDER_RETRY_JITTER_MS ?? 200);
  const threshold = Math.max(
    1,
    options.circuitBreaker?.threshold ??
      (isImageProvider ? env.IMAGE_CIRCUIT_429_THRESHOLD ?? 6 : env.PROVIDER_CIRCUIT_BREAKER_THRESHOLD ?? 5)
  );
  const windowSec = Math.max(
    10,
    options.circuitBreaker?.windowSec ??
      (isImageProvider ? 300 : env.PROVIDER_CIRCUIT_BREAKER_WINDOW_SEC ?? 60)
  );
  const openSec = Math.max(
    30,
    options.circuitBreaker?.openSec ??
      (isImageProvider ? env.IMAGE_CIRCUIT_PAUSE_SEC ?? 60 : env.PROVIDER_CIRCUIT_BREAKER_OPEN_SEC ?? 300)
  );
  const circuitStatuses =
    options.circuitBreaker?.statuses ??
    (isImageProvider ? [429] : undefined);

  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (await isCircuitOpen(provider)) {
      incCounter("provider_circuit_blocked", { provider });
      throw new ProviderCircuitOpenError(provider);
    }

    const release = await acquire(provider, maxInFlight);
    const startedAt = Date.now();
    let shouldRetry = false;
    let retryDelay = 0;
    try {
      const result = await options.fn();
      const durationMs = Date.now() - startedAt;
      observeTimer("provider_call_duration_ms", durationMs, { provider, status: "ok" });
      logProviderCall({
        provider,
        status: "ok",
        durationMs,
        attempt: attempt + 1,
        context: options.context
      });
      if (isImageProvider) {
        await resetFailureCount(provider);
      }
      return result as T;
    } catch (err: any) {
      lastError = err;
      const durationMs = Date.now() - startedAt;
      const status = extractStatus(err);
      if (status === 429) {
        incCounter("provider_429_count", { provider });
        if (isImageProvider) {
          incCounter("image_429_count", { provider });
        }
      }
      if (status !== null && status >= 500) incCounter("provider_5xx_count", { provider, status });
      observeTimer("provider_call_duration_ms", durationMs, {
        provider,
        status: status ?? "error"
      });
      logProviderCall({
        provider,
        status: status ?? "error",
        durationMs,
        attempt: attempt + 1,
        context: options.context
      });
      await recordFailure({
        provider,
        status,
        threshold,
        windowSec,
        openSec,
        statuses: circuitStatuses,
        isImageProvider
      });
      if (attempt < attempts - 1 && isRetryable(status, err)) {
        shouldRetry = true;
        if (isImageProvider) {
          const message = String(err?.message ?? "").toLowerCase();
          const reason =
            status === 429
              ? "429"
              : status !== null && status >= 500
              ? "5xx"
              : message.includes("timeout") || message.includes("temporar")
              ? "timeout"
              : "unknown";
          incCounter("image_retry_count", { provider, reason });
        }
        retryDelay = jitter(Math.round(baseDelayMs * Math.pow(backoff, attempt)), jitterMs);
      } else {
        throw err;
      }
    } finally {
      release();
    }
    if (shouldRetry && retryDelay > 0) {
      await sleep(retryDelay);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export function __test__resetProviderGovernor() {
  semaphores.clear();
  circuitMemory.clear();
}
