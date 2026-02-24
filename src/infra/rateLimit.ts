import { redis } from "./redis.js";
import { env } from "./env.js";

type RateLimitResult = {
  ok: boolean;
  remaining: number;
  resetAt: number;
};

type Counter = { count: number; resetAt: number };
type TokenBucket = { tokens: number; last: number };

const memoryCounters = new Map<string, Counter>();
const memoryBuckets = new Map<string, TokenBucket>();

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

async function incrementWithRedis(key: string, windowSec: number): Promise<Counter> {
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, windowSec);
  }
  const ttl = await redis.ttl(key);
  return { count, resetAt: nowSec() + Math.max(ttl, 0) };
}

function incrementInMemory(key: string, windowSec: number): Counter {
  const current = memoryCounters.get(key);
  const now = nowSec();
  if (!current || current.resetAt <= now) {
    const next = { count: 1, resetAt: now + windowSec };
    memoryCounters.set(key, next);
    return next;
  }
  current.count += 1;
  return current;
}

function incrementTokenBucketInMemory(params: {
  key: string;
  limit: number;
  windowSec: number;
}): { ok: boolean; remaining: number; resetAt: number } {
  const now = nowSec();
  const capacity = Math.max(1, params.limit);
  const windowSec = Math.max(1, params.windowSec);
  const refillRate = capacity / windowSec;
  const current = memoryBuckets.get(params.key);
  const last = current?.last ?? now;
  const tokens = Math.min(
    capacity,
    (current?.tokens ?? capacity) + Math.max(0, now - last) * refillRate
  );
  const ok = tokens >= 1;
  const nextTokens = ok ? tokens - 1 : tokens;
  memoryBuckets.set(params.key, { tokens: nextTokens, last: now });
  const resetAt = Math.floor(now + (capacity - nextTokens) / refillRate);
  return { ok, remaining: Math.max(0, Math.floor(nextTokens)), resetAt };
}

const TOKEN_BUCKET_LUA = `
local now = tonumber(ARGV[1])
local capacity = tonumber(ARGV[2])
local rate = tonumber(ARGV[3])
local ttl = tonumber(ARGV[4])
local data = redis.call("HMGET", KEYS[1], "tokens", "last")
local tokens = tonumber(data[1])
local last = tonumber(data[2])
if tokens == nil then tokens = capacity end
if last == nil then last = now end
if now < last then last = now end
local elapsed = now - last
tokens = math.min(capacity, tokens + elapsed * rate)
local allowed = 0
if tokens >= 1 then
  allowed = 1
  tokens = tokens - 1
end
redis.call("HMSET", KEYS[1], "tokens", tokens, "last", now)
redis.call("EXPIRE", KEYS[1], ttl)
local resetAt = math.floor(now + ((capacity - tokens) / rate))
return { allowed, tokens, resetAt }
`;

export async function checkRateLimit(params: {
  key: string;
  limit: number;
  windowSec: number;
}): Promise<RateLimitResult> {
  const { key, limit, windowSec } = params;
  const counter =
    env.REDIS_URL && redis.status === "ready"
      ? await incrementWithRedis(key, windowSec)
      : incrementInMemory(key, windowSec);
  return {
    ok: counter.count <= limit,
    remaining: Math.max(limit - counter.count, 0),
    resetAt: counter.resetAt
  };
}

export async function checkRateLimitTokenBucket(params: {
  key: string;
  limit: number;
  windowSec: number;
}): Promise<RateLimitResult> {
  const now = nowSec();
  const capacity = Math.max(1, params.limit);
  const windowSec = Math.max(1, params.windowSec);
  const refillRate = capacity / windowSec;

  if (env.REDIS_URL && redis.status === "ready") {
    const ttl = Math.max(2, Math.ceil(windowSec * 2));
    const result = (await redis.eval(TOKEN_BUCKET_LUA, 1, params.key, now, capacity, refillRate, ttl)) as [
      number,
      number,
      number
    ];
    const allowed = Number(result?.[0] ?? 0) === 1;
    const tokens = Number(result?.[1] ?? 0);
    const resetAt = Number(result?.[2] ?? now + windowSec);
    return {
      ok: allowed,
      remaining: Math.max(0, Math.floor(tokens)),
      resetAt
    };
  }

  return incrementTokenBucketInMemory({
    key: params.key,
    limit: capacity,
    windowSec
  });
}
