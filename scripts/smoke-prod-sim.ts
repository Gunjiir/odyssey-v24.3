import { setTimeout as sleep } from "node:timers/promises";
import { issueForOrder } from "../src/services/claimTokenService.js";
import { findOrderByNumber } from "../src/services/orderLookup.js";
import { requireDevSecretHeader } from "./_env.js";

const webBase = process.env.ODYSSEY_WEB_URL || "http://localhost:3000";
const backendBase = process.env.BACKEND_API_BASE_URL || "http://localhost:3001";
const simMode = process.env.ODYSSEY_SIM_MODE === "true";
const devHeaders = requireDevSecretHeader();

if (!simMode) {
  console.error("ODYSSEY_SIM_MODE must be true for prod-sim smoke test.");
  process.exit(1);
}

async function postJson<T>(url: string, body: unknown, headers?: Record<string, string>): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(headers ?? {}) },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(text || `Request failed: ${res.status}`);
  }
  return JSON.parse(text) as T;
}

async function getJson<T>(url: string, headers?: Record<string, string>): Promise<T> {
  const res = await fetch(url, { headers });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(text || `Request failed: ${res.status}`);
  }
  return JSON.parse(text) as T;
}

async function main() {
  const start = Date.now();
  const session = await postJson<{ sessionId: string }>(`${webBase}/api/onboarding/start`, {});
  await postJson(`${webBase}/api/consent`, {
    schemaVersion: 1,
    sessionId: session.sessionId,
    consented: true,
    consentVersion: "v1"
  });

  const contracts = await getJson<any>(`${backendBase}/api/dev/contracts/v1`, devHeaders);
  const exampleForm = contracts?.examples?.book?.form;
  if (!exampleForm) throw new Error("Missing dev contract example");

  const order = await postJson<{ orderNumber: string }>(`${webBase}/api/orders`, {
    onboarding_session_id: session.sessionId,
    parent_options: { schemaVersion: 1, productType: "BOOK", form: exampleForm }
  });

  await postJson(`${webBase}/api/dev/mark-paid`, { orderNumber: order.orderNumber }, devHeaders);

  let state = "processing";
  let attempts = 0;
  while (state === "processing" && attempts < 90) {
    await sleep(2000);
    attempts += 1;
    const status = await getJson<any>(
      `${webBase}/api/orders/${encodeURIComponent(order.orderNumber)}/status`
    );
    state = status.state;
  }

  if (state !== "ready") {
    throw new Error(`Order did not complete: ${state}`);
  }

  const orderRow = await findOrderByNumber(order.orderNumber);
  if (!orderRow) {
    throw new Error("Order not found for claim token");
  }
  const claim = await issueForOrder(orderRow.id as string);
  const authHeader = { Authorization: `Bearer ${claim.token}` };

  let downloadRes = await fetch(
    `${backendBase}/api/download/${encodeURIComponent(order.orderNumber)}/book`,
    { headers: authHeader }
  );
  if (![200, 302].includes(downloadRes.status)) {
    downloadRes = await fetch(
      `${backendBase}/api/download/${encodeURIComponent(order.orderNumber)}/book?token=${encodeURIComponent(
        claim.token
      )}`
    );
  }
  if (![200, 302].includes(downloadRes.status)) {
    throw new Error(`Download failed: ${downloadRes.status}`);
  }

  try {
    await postJson(
      `${backendBase}/api/orders/${order.orderNumber}/resend-email`,
      {},
      authHeader
    );
    console.log("OK Resend email ok");
  } catch (err: any) {
    const msg = String(err?.message ?? "");
    if (msg.includes("Missing payer email")) {
      console.log("INFO Resend email skipped (missing payer email)");
    } else {
      throw err;
    }
  }

  const durationSec = Math.round((Date.now() - start) / 1000);
  console.log("OK Order created");
  console.log("OK Marked paid (simulated)");
  console.log("OK Worker completed");
  console.log("OK PDF download ok");
  console.log(`Duration: ${durationSec}s`);
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
