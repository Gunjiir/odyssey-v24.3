import { loadEnv, requireBaseUrl, requireDevSecretHeader } from "./_env.js";

loadEnv();
const baseUrl = requireBaseUrl();
const devHeaders = requireDevSecretHeader();

const sessionId = process.argv[2];
if (!sessionId) {
  console.error("Usage: node scripts/e2e_order.ts <sessionId>");
  process.exit(1);
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  try {
    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ onboarding_session_id: sessionId })
    });
    if (!orderRes.ok) throw new Error(`order create failed: ${orderRes.status}`);
    const { orderNumber } = await orderRes.json();

    const markPaidRes = await fetch(`${baseUrl}/api/dev/mark-paid`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...devHeaders },
      body: JSON.stringify({ orderNumber })
    });
    if (!markPaidRes.ok) throw new Error(`mark-paid failed: ${markPaidRes.status}`);

    const timeoutMs = 30000;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const statusRes = await fetch(`${baseUrl}/api/orders/${orderNumber}`);
      if (!statusRes.ok) throw new Error(`order status failed: ${statusRes.status}`);
      const status = await statusRes.json();
      if (status.status === "DONE") {
        console.log("orderNumber:", orderNumber);
        console.log("status:", status.status);
        console.log("links:", status.links);
        if (status.links?.dashboardUrl) {
          console.log("dashboard:", status.links.dashboardUrl);
        }
        return;
      }
      if (status.status === "ERROR") {
        console.error("orderNumber:", orderNumber);
        console.error("status:", status.status);
        console.error("error:", status.errorCode, status.errorMessage);
        process.exit(1);
      }
      await sleep(1000);
    }

    throw new Error("Timeout waiting for DONE");
  } catch (err) {
    console.error("e2e_order failed", err);
    process.exit(1);
  }
}

main();
