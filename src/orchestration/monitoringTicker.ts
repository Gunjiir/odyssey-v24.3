import { env } from "../infra/env.js";
import { redis } from "../infra/redis.js";
import { getMetricsWindow } from "../infra/metricsStore.js";
import { createEmailProvider } from "../providers/email.js";
import { buildEmailText, shouldAlert } from "../services/alerting.js";

const LAST_ALERT_KEY = "alerts:lastSentAt";

export function startMonitoringTicker() {
  if (!env.ALERT_EMAIL) return;
  if (env.ODYSSEY_SIM_MODE && !env.MONITOR_ENABLE_IN_SIM) return;
  if (env.NODE_ENV !== "production") return;

  const intervalMs = Math.max(60, env.MONITOR_TICK_SEC) * 1000;
  const email = createEmailProvider({
    provider: env.EMAIL_PROVIDER,
    from: env.EMAIL_FROM,
    smtp:
      env.EMAIL_PROVIDER === "smtp"
        ? {
            host: env.SMTP_HOST ?? "",
            port: env.SMTP_PORT,
            user: env.SMTP_USER ?? "",
            pass: env.SMTP_PASS ?? ""
          }
        : undefined
  });

  const run = async () => {
    try {
      const window = await getMetricsWindow({ hoursBack: 1 });
      const snapshot = { counters: window.counters };
      if (!shouldAlert(snapshot)) return;
      const now = Date.now();
      const last = Number((await redis.get(LAST_ALERT_KEY)) ?? 0);
      if (last && now - last < 20 * 60 * 1000) return;
      await email.send({
        to: env.ALERT_EMAIL!,
        subject: "[ODYSSEY] Alert: worker failures spike",
        text: buildEmailText(snapshot)
      });
      await redis.set(LAST_ALERT_KEY, String(now), "EX", 7 * 24 * 3600);
    } catch {
      // keep ticker resilient
    }
  };

  setInterval(() => {
    run().catch(() => undefined);
  }, intervalMs);
}
