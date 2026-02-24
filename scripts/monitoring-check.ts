import { loadEnv } from "./_env.js";

loadEnv({ fallbackExample: true });

const base =
  process.env.API_BASE_URL ||
  process.env.APP_BASE_URL ||
  `http://localhost:${process.env.PORT ?? 3000}`;

function fail(message: string) {
  console.error(`monitoring-check failed: ${message}`);
  process.exit(1);
}

function internalHeaders() {
  const key = process.env.INTERNAL_ADMIN_KEY;
  return key ? { "x-internal-key": key } : {};
}

async function assertOk(res: Response, label: string) {
  if (!res.ok) {
    const text = await res.text();
    fail(`${label} failed: ${res.status} ${text}`);
  }
}

async function main() {
  const health = await fetch(`${base}/internal/health`);
  await assertOk(health, "GET /internal/health");

  const metrics = await fetch(`${base}/internal/metrics`);
  await assertOk(metrics, "GET /internal/metrics");

  if (process.env.ALERT_EMAIL) {
    if (!process.env.INTERNAL_ADMIN_KEY) {
      fail("INTERNAL_ADMIN_KEY is required to test alerts when ALERT_EMAIL is set");
    }
    const alertRes = await fetch(`${base}/internal/alerts/test`, {
      method: "POST",
      headers: { "content-type": "application/json", ...internalHeaders() },
      body: JSON.stringify({})
    });
    await assertOk(alertRes, "POST /internal/alerts/test");
  }

  console.log("monitoring-check ok");
}

main().catch((err) => fail(err?.message ?? String(err)));
