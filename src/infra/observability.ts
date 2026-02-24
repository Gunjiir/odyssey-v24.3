type Labels = Record<string, string | number | boolean | undefined | null>;

type CounterKey = string;
type TimerKey = string;

const counters = new Map<CounterKey, number>();
const timers = new Map<TimerKey, { count: number; sum: number; min: number; max: number }>();

function labelsToKey(labels?: Labels) {
  if (!labels) return "";
  const parts = Object.entries(labels)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key}=${value}`)
    .sort();
  return parts.length ? `{${parts.join(",")}}` : "";
}

export function incCounter(name: string, labels?: Labels, value = 1) {
  const key = `${name}${labelsToKey(labels)}`;
  counters.set(key, (counters.get(key) ?? 0) + value);
  import("./metricsStore.js")
    .then((m) => m.incMetric(name, labels, value))
    .catch(() => undefined);
}

export function observeTimer(name: string, valueMs: number, labels?: Labels) {
  const key = `${name}${labelsToKey(labels)}`;
  const current = timers.get(key) ?? { count: 0, sum: 0, min: valueMs, max: valueMs };
  const next = {
    count: current.count + 1,
    sum: current.sum + valueMs,
    min: Math.min(current.min, valueMs),
    max: Math.max(current.max, valueMs)
  };
  timers.set(key, next);
  import("./metricsStore.js")
    .then((m) => m.observeMetricTimer(name, valueMs, labels))
    .catch(() => undefined);
}

export function logStep(event: {
  orderId: string;
  stepName: string;
  attempt: number;
  durationMs: number;
  outcome: "success" | "fail" | "skip";
  provider?: string | null;
}) {
  console.log(
    JSON.stringify({
      event: "step",
      orderId: event.orderId,
      stepName: event.stepName,
      attempt: event.attempt,
      durationMs: event.durationMs,
      outcome: event.outcome,
      provider: event.provider ?? undefined
    })
  );
}

export function logError(event: {
  orderId: string;
  stepName: string;
  attempt: number;
  errorCode: string;
  classifiedType: string;
  message?: string | null;
  parentSafeMessage?: string | null;
}) {
  console.error(
    JSON.stringify({
      event: "error",
      orderId: event.orderId,
      stepName: event.stepName,
      attempt: event.attempt,
      errorCode: event.errorCode,
      classifiedType: event.classifiedType
    })
  );
}

export async function getMetricsSnapshot() {
  const counterEntries = Array.from(counters.entries()).map(([key, value]) => ({
    metric: key,
    value
  }));
  const timerEntries = Array.from(timers.entries()).map(([key, value]) => ({
    metric: key,
    ...value
  }));
  let redisWindow: any = null;
  try {
    const { getMetricsWindow } = await import("./metricsStore.js");
    redisWindow = await getMetricsWindow({ hoursBack: 24 });
  } catch {
    redisWindow = null;
  }
  return {
    counters: counterEntries,
    timers: timerEntries,
    updatedAt: new Date().toISOString(),
    redis: redisWindow
  };
}
