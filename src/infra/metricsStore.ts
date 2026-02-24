import { redis } from "./redis.js";
import { env } from "./env.js";
import { incMetricDb, observeMetricTimerDb, getMetricsWindowDb } from "./metricsStoreDb.js";

type Labels = Record<string, string | number | boolean | undefined | null>;

function labelsToKey(labels?: Labels) {
  if (!labels) return "";
  const parts = Object.entries(labels)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key}=${value}`)
    .sort();
  return parts.length ? `{${parts.join(",")}}` : "";
}

function hourKey(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  const h = String(date.getUTCHours()).padStart(2, "0");
  return `${y}${m}${d}${h}`;
}

function counterBucket(ts = new Date()) {
  return `metrics:counter:${hourKey(ts)}`;
}

function timerBucket(ts = new Date()) {
  return `metrics:timer:${hourKey(ts)}`;
}

const TTL_SECONDS = 7 * 24 * 60 * 60;

export async function incMetric(name: string, labels?: Labels, value = 1) {
  if (env.METRICS_BACKEND === "db") {
    await incMetricDb(name, labels, value);
    return;
  }
  const key = `${name}${labelsToKey(labels)}`;
  const bucket = counterBucket();
  const tx = redis.multi();
  tx.hincrby(bucket, key, value);
  tx.expire(bucket, TTL_SECONDS);
  await tx.exec();
}

export async function observeMetricTimer(name: string, ms: number, labels?: Labels) {
  if (env.METRICS_BACKEND === "db") {
    await observeMetricTimerDb(name, ms, labels);
    return;
  }
  const metric = `${name}${labelsToKey(labels)}`;
  const bucket = timerBucket();
  const tx = redis.multi();
  tx.hincrby(bucket, `${metric}|count`, 1);
  tx.hincrbyfloat(bucket, `${metric}|sum`, ms);
  tx.hsetnx(bucket, `${metric}|min`, ms);
  tx.hsetnx(bucket, `${metric}|max`, ms);
  tx.hget(bucket, `${metric}|min`);
  tx.hget(bucket, `${metric}|max`);
  tx.expire(bucket, TTL_SECONDS);
  const results = await tx.exec();
  const minRaw = Number(results?.[4]?.[1] ?? ms);
  const maxRaw = Number(results?.[5]?.[1] ?? ms);
  if (ms < minRaw || ms > maxRaw) {
    const tx2 = redis.multi();
    if (ms < minRaw) tx2.hset(bucket, `${metric}|min`, ms);
    if (ms > maxRaw) tx2.hset(bucket, `${metric}|max`, ms);
    tx2.expire(bucket, TTL_SECONDS);
    await tx2.exec();
  }
}

function parseCounter(fields: Record<string, string>, acc: Map<string, number>) {
  for (const [k, v] of Object.entries(fields)) {
    const n = Number(v);
    if (!Number.isFinite(n)) continue;
    acc.set(k, (acc.get(k) ?? 0) + n);
  }
}

function parseTimer(fields: Record<string, string>, acc: Map<string, {count:number;sum:number;min:number;max:number}>) {
  for (const [k, v] of Object.entries(fields)) {
    const idx = k.lastIndexOf("|");
    if (idx <= 0) continue;
    const metric = k.slice(0, idx);
    const suffix = k.slice(idx + 1) as "count" | "sum" | "min" | "max";
    const n = Number(v);
    if (!Number.isFinite(n)) continue;
    const cur = acc.get(metric) ?? { count: 0, sum: 0, min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY };
    if (suffix === "count") cur.count += n;
    if (suffix === "sum") cur.sum += n;
    if (suffix === "min") cur.min = Math.min(cur.min, n);
    if (suffix === "max") cur.max = Math.max(cur.max, n);
    acc.set(metric, cur);
  }
}

export async function getMetricsWindow(params: { hoursBack: number }) {
  if (env.METRICS_BACKEND === "db") {
    return getMetricsWindowDb(params);
  }
  const hoursBack = Math.max(1, Math.min(24 * 7, Math.trunc(params.hoursBack)));
  const now = new Date();
  const counterAcc = new Map<string, number>();
  const timerAcc = new Map<string, { count: number; sum: number; min: number; max: number }>();
  for (let i = 0; i < hoursBack; i += 1) {
    const ts = new Date(now.getTime() - i * 60 * 60 * 1000);
    const cKey = counterBucket(ts);
    const tKey = timerBucket(ts);
    const [c, t] = await Promise.all([redis.hgetall(cKey), redis.hgetall(tKey)]);
    parseCounter(c, counterAcc);
    parseTimer(t, timerAcc);
  }
  return {
    counters: Array.from(counterAcc.entries()).map(([metric, value]) => ({ metric, value })),
    timers: Array.from(timerAcc.entries()).map(([metric, v]) => ({
      metric,
      count: v.count,
      sum: v.sum,
      min: Number.isFinite(v.min) ? v.min : 0,
      max: Number.isFinite(v.max) ? v.max : 0
    })),
    windowHours: hoursBack,
    updatedAt: new Date().toISOString()
  };
}
