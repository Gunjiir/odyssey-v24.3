import { env } from "../infra/env.js";

type MetricSnapshot = {
  counters: Array<{ metric: string; value: number }>;
};

function getMetric(counters: Array<{ metric: string; value: number }>, prefix: string) {
  return counters
    .filter((c) => c.metric.startsWith(prefix))
    .reduce((acc, item) => acc + item.value, 0);
}

function extractTopCodes(
  counters: Array<{ metric: string; value: number }>,
  prefix: string
): Array<{ code: string; value: number }> {
  const acc = new Map<string, number>();
  for (const item of counters) {
    if (!item.metric.startsWith(prefix)) continue;
    const match = item.metric.match(/code=([^,}]+)/);
    const code = match?.[1];
    if (!code) continue;
    acc.set(code, (acc.get(code) ?? 0) + item.value);
  }
  return Array.from(acc.entries())
    .map(([code, value]) => ({ code, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 3);
}

export function shouldAlert(snapshot: MetricSnapshot): boolean {
  const fails = getMetric(snapshot.counters, "worker_step_fail");
  const webhookFails =
    getMetric(snapshot.counters, "webhook_fail") +
    getMetric(snapshot.counters, "webhook_invalid_signature");
  const rate429 = getMetric(snapshot.counters, "provider_429_count") + getMetric(snapshot.counters, "provider_429");
  const llmFails =
    getMetric(snapshot.counters, "llm_text_fail_count") +
    getMetric(snapshot.counters, "llm_text_invalid_json_count");
  const dl5xx = getMetric(snapshot.counters, "download_5xx") + snapshot.counters
    .filter((c) => c.metric.startsWith("download_error") && /status=5\d\d/.test(c.metric))
    .reduce((acc, item) => acc + item.value, 0);
  return (
    fails + webhookFails + llmFails >= env.ALERT_FAILS_15MIN ||
    rate429 >= env.ALERT_429_15MIN ||
    dl5xx >= env.ALERT_DOWNLOAD_5XX_15MIN
  );
}

export function buildEmailText(snapshot: MetricSnapshot): string {
  const fails = snapshot.counters.filter((c) => c.metric.startsWith("worker_step_fail"));
  const topCodes = extractTopCodes(snapshot.counters, "worker_step_fail");
  const webhookFails = snapshot.counters.filter((c) => c.metric.startsWith("webhook_"));
  const rate429 = snapshot.counters.filter((c) => c.metric.startsWith("provider_429_count") || c.metric.startsWith("provider_429"));
  const llmFails = snapshot.counters.filter(
    (c) => c.metric.startsWith("llm_text_fail_count") || c.metric.startsWith("llm_text_invalid_json_count") || c.metric.startsWith("llm_text_refusal_count")
  );
  const dlErrors = snapshot.counters.filter((c) =>
    c.metric.startsWith("download_error") || c.metric.startsWith("download_5xx")
  );
  return [
    "Odyssey monitoring alert (15m window)",
    "",
    `worker_step_fail total=${fails.reduce((a, v) => a + v.value, 0)}`,
    "top_error_codes:",
    ...topCodes.map((item) => `- ${item.code}: ${item.value}`),
    ...fails.map((x) => `- ${x.metric}: ${x.value}`),
    "",
    `webhook_fail total=${webhookFails.reduce((a, v) => a + v.value, 0)}`,
    ...webhookFails.map((x) => `- ${x.metric}: ${x.value}`),
    "",
    `provider_429 total=${rate429.reduce((a, v) => a + v.value, 0)}`,
    ...rate429.map((x) => `- ${x.metric}: ${x.value}`),
    "",
    `llm_text_fail total=${llmFails.reduce((a, v) => a + v.value, 0)}`,
    ...llmFails.map((x) => `- ${x.metric}: ${x.value}`),
    "",
    `download_error total=${dlErrors.reduce((a, v) => a + v.value, 0)}`,
    ...dlErrors.map((x) => `- ${x.metric}: ${x.value}`)
  ].join("\n");
}
