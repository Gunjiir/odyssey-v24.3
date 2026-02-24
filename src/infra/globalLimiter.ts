import { redis } from "./redis.js";

export class GlobalLimitError extends Error {
  code = "GLOBAL_LIMIT";
  status = 429;
  constructor(message = "GLOBAL_LIMIT") {
    super(message);
    this.name = "GlobalLimitError";
  }
}

export async function withGlobalLimit<T>(
  opts: { key: string; maxInFlight: number; ttlMs: number },
  fn: () => Promise<T>
): Promise<T> {
  const max = Math.max(1, opts.maxInFlight);
  const ttlMs = Math.max(1000, opts.ttlMs);
  const value = await redis.incr(opts.key);
  let acquired = false;
  try {
    if (value === 1) {
      await redis.pexpire(opts.key, ttlMs);
    } else {
      const ttl = await redis.pttl(opts.key);
      if (ttl < 0) {
        await redis.pexpire(opts.key, ttlMs);
      }
    }
    if (value > max) {
      await redis.decr(opts.key);
      throw new GlobalLimitError();
    }
    acquired = true;
    return await fn();
  } finally {
    if (acquired) {
      try {
        const next = await redis.decr(opts.key);
        if (typeof next === "number" && next < 0) {
          await redis.set(opts.key, "0", "PX", ttlMs);
        }
      } catch {
        // swallow to avoid masking original errors
      }
    }
  }
}
