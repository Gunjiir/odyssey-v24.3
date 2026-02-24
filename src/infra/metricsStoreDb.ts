import { prisma } from "./prisma.js";

const prismaAny = prisma as any;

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

export async function incMetricDb(name: string, labels?: Labels, value = 1) {
  const metric = `${name}${labelsToKey(labels)}`;
  const bucket = hourKey();
  await prismaAny.metricCounter.upsert({
    where: { bucket_metric: { bucket, metric } },
    create: { bucket, metric, value },
    update: { value: { increment: value } }
  });
}

export async function observeMetricTimerDb(name: string, ms: number, labels?: Labels) {
  const metric = `${name}${labelsToKey(labels)}`;
  const bucket = hourKey();
  const existing = await prismaAny.metricTimer.findUnique({
    where: { bucket_metric: { bucket, metric } }
  });
  if (!existing) {
    await prismaAny.metricTimer.create({
      data: { bucket, metric, count: 1, sum: ms, min: ms, max: ms }
    });
    return;
  }
  await prismaAny.metricTimer.update({
    where: { bucket_metric: { bucket, metric } },
    data: {
      count: { increment: 1 },
      sum: existing.sum + ms,
      min: Math.min(existing.min, ms),
      max: Math.max(existing.max, ms)
    }
  });
}

export async function getMetricsWindowDb(params: { hoursBack: number }) {
  const hoursBack = Math.max(1, Math.min(24 * 7, Math.trunc(params.hoursBack)));
  const now = new Date();
  const buckets: string[] = [];
  for (let i = 0; i < hoursBack; i += 1) {
    const ts = new Date(now.getTime() - i * 60 * 60 * 1000);
    buckets.push(hourKey(ts));
  }
  const [counters, timers] = await Promise.all([
    prismaAny.metricCounter.findMany({ where: { bucket: { in: buckets } } }),
    prismaAny.metricTimer.findMany({ where: { bucket: { in: buckets } } })
  ]);
  const counterAcc = new Map<string, number>();
  for (const row of counters) {
    counterAcc.set(row.metric, (counterAcc.get(row.metric) ?? 0) + row.value);
  }
  const timerAcc = new Map<
    string,
    { count: number; sum: number; min: number; max: number }
  >();
  for (const row of timers) {
    const current = timerAcc.get(row.metric) ?? {
      count: 0,
      sum: 0,
      min: Number.POSITIVE_INFINITY,
      max: Number.NEGATIVE_INFINITY
    };
    current.count += row.count;
    current.sum += row.sum;
    current.min = Math.min(current.min, row.min);
    current.max = Math.max(current.max, row.max);
    timerAcc.set(row.metric, current);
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
