import IORedis from "ioredis";
import { env } from "../infra/env.js";

if (!env.REDIS_URL) {
  throw new Error("REDIS_URL is required");
}

const isTestEnv = env.NODE_ENV === "test";

export const redis = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: isTestEnv ? 1 : null,
  enableOfflineQueue: env.NODE_ENV !== "production" && !isTestEnv,
  retryStrategy: isTestEnv ? () => null : undefined
});

redis.on("error", (err) => {
  if (!isTestEnv) {
    console.warn(`[redis] ${err?.message ?? "unknown error"}`);
  }
});

export async function assertRedisAvailable(timeoutMs = 2000) {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("REDIS_TIMEOUT")), timeoutMs)
  );
  try {
    await Promise.race([redis.ping(), timeout]);
  } catch {
    if (redis.status === "connecting" || redis.status === "connect" || redis.status === "ready") {
      await Promise.race([
        new Promise<void>((resolve, reject) => {
          redis.once("ready", () => resolve());
          redis.once("error", (err) => reject(err));
        }),
        timeout
      ]);
      await Promise.race([redis.ping(), timeout]);
      return;
    }
    await Promise.race([redis.connect(), timeout]);
    await Promise.race([redis.ping(), timeout]);
  }
}
