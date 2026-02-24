import { setTimeout as sleep } from "node:timers/promises";
import { requireDevSecretHeader } from "../_env.js";

const webBase = process.env.ODYSSEY_WEB_URL || "http://localhost:3000";
const backendBase = process.env.BACKEND_API_BASE_URL || "http://localhost:3001";
const simMode = process.env.ODYSSEY_SIM_MODE === "true";
const devHeaders = requireDevSecretHeader();

if (!simMode) {
  console.error("ODYSSEY_SIM_MODE must be true for dev smoke test.");
  process.exit(1);
}

async function postJson<T>(
  url: string,
  body: unknown,
  headers: Record<string, string> = {}
): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(text || `Request failed: ${res.status}`);
  }
  return JSON.parse(text) as T;
}

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, { headers });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(text || `Request failed: ${res.status}`);
  }
  return JSON.parse(text) as T;
}

async function download(url: string): Promise<number> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  return buf.length;
}

async function main() {
  const start = Date.now();
  const session = await postJson<{ sessionId: string }>(
    `${webBase}/api/onboarding/start`,
    {}
  );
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

  const info = await getJson<any>(`${webBase}/api/orders/${order.orderNumber}`);
  let dashboardUrl = info?.links?.dashboardUrl;
  if (!dashboardUrl) {
    const devDash = await getJson<any>(`${backendBase}/api/dev/dashboard/${order.orderNumber}`, devHeaders);
    dashboardUrl = devDash?.dashboardUrl;
  }
  if (!dashboardUrl) throw new Error("Missing dashboardUrl");

  const tokenMatch = dashboardUrl.match(/\/d\/([^/?#]+)/);
  const token = tokenMatch?.[1];
  if (!token) throw new Error("Missing dashboard token");

  const downloadUrl = `${webBase}/api/orders/${encodeURIComponent(
    order.orderNumber
  )}/download/book?token=${encodeURIComponent(token)}`;
  const size = await download(downloadUrl);
  if (size <= 0) throw new Error("Downloaded PDF is empty");

  const durationSec = Math.round((Date.now() - start) / 1000);
  console.log("OK Order created");
  console.log("OK Marked paid (simulated)");
  console.log("OK Worker completed");
  console.log("OK PDFs generated");
  console.log("OK Downloads OK");
  console.log(`Duration: ${durationSec}s`);
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
