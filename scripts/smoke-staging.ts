import { loadEnv, requireDevSecretHeader } from "./_env.js";

loadEnv();

const apiBase =
  process.env.STAGING_API_URL ||
  process.env.APP_BASE_URL ||
  process.env.BASE_URL ||
  "http://localhost:3000";
const webBase =
  process.env.STAGING_WEB_URL ||
  process.env.PUBLIC_BASE_URL ||
  process.env.SITE_URL ||
  apiBase;
const consentVersion = process.env.CONSENT_VERSION || "v1";
const simulatePaid =
  process.env.STAGING_SIMULATE_PAID === "true" || process.env.ODYSSEY_SIM_MODE === "true";
const claimToken = process.env.STAGING_CLAIM_TOKEN || "";
const devHeaders = simulatePaid ? requireDevSecretHeader() : {};

async function assertOk(res: Response, label: string) {
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${label} failed: ${res.status} ${text}`);
  }
}

async function main() {
  console.log(`smoke:staging web=${webBase} api=${apiBase}`);

  const homeRes = await fetch(`${webBase}/`);
  await assertOk(homeRes, "GET /");

  const startRes = await fetch(`${apiBase}/api/onboarding/start`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({})
  });
  await assertOk(startRes, "POST /api/onboarding/start");
  const { sessionId } = (await startRes.json()) as { sessionId: string };

  const consentRes = await fetch(`${apiBase}/api/consent`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      sessionId,
      consented: true,
      consentVersion,
      schemaVersion: 1
    })
  });
  await assertOk(consentRes, "POST /api/consent");

  const orderRes = await fetch(`${apiBase}/api/orders`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ onboarding_session_id: sessionId })
  });
  await assertOk(orderRes, "POST /api/orders");
  const { orderNumber } = (await orderRes.json()) as { orderNumber: string };

  if (simulatePaid) {
    const paidRes = await fetch(`${apiBase}/api/dev/mark-paid`, {
      method: "POST",
      headers: { "content-type": "application/json", ...devHeaders },
      body: JSON.stringify({ orderNumber })
    });
    if (!paidRes.ok) {
      console.warn(`simulate paid skipped: ${paidRes.status}`);
    }
  }

  let dashRes: Response;
  if (claimToken) {
    const claimRes = await fetch(`${apiBase}/api/claim/session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: claimToken })
    });
    if (!claimRes.ok) {
      throw new Error(`POST /api/claim/session failed: ${claimRes.status}`);
    }
    const cookie = claimRes.headers.get("set-cookie") ?? "";
    dashRes = await fetch(`${apiBase}/api/dashboard`, {
      headers: cookie ? { cookie } : undefined
    });
    await assertOk(dashRes, "GET /api/dashboard");
  } else {
    dashRes = await fetch(`${apiBase}/api/dashboard`);
    if (![200, 401, 403].includes(dashRes.status)) {
      throw new Error(`GET /api/dashboard unexpected status: ${dashRes.status}`);
    }
  }

  console.log("smoke:staging ok", { orderNumber });
}

main().catch((err) => {
  console.error(err?.message ?? "smoke:staging failed");
  process.exit(1);
});
