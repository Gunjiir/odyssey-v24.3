import { loadEnv, requireBaseUrl, requireDevSecretHeader } from "./_env.js";

loadEnv();
const baseUrl = requireBaseUrl();
const devHeaders = requireDevSecretHeader();

const sessionId = process.argv[2];
if (!sessionId) {
  console.error("Usage: node scripts/e2e_dashboard.ts <sessionId>");
  process.exit(1);
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

    const timeoutMs = 45000;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const statusRes = await fetch(`${baseUrl}/api/orders/${orderNumber}`);
      if (!statusRes.ok) throw new Error(`order status failed: ${statusRes.status}`);
      const status = await statusRes.json();
      if (status.status === "DONE") {
        const dashboardUrl = status.links?.dashboardUrl ?? null;
        if (!dashboardUrl) {
          throw new Error("dashboardUrl missing on order links");
        }
        const token = dashboardUrl.split("/d/")[1];
        const dashboardRes = await fetch(`${baseUrl}/api/dashboard/${token}`);
        if (!dashboardRes.ok) throw new Error(`dashboard fetch failed: ${dashboardRes.status}`);
        const dashboard = await dashboardRes.json();
        console.log("dashboard token:", token);
        console.log("runs:", dashboard.runs?.length ?? 0);

        const rerunRes = await fetch(`${baseUrl}/api/dashboard/${token}/rerun`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "season", seasonId: "christmas" })
        });
        if (!rerunRes.ok) throw new Error(`rerun failed: ${rerunRes.status}`);
        const rerun = await rerunRes.json();
        console.log("rerun:", rerun);
        return;
      }
      if (status.status === "ERROR") {
        throw new Error(`order error ${status.errorCode ?? ""}`);
      }
      await sleep(1000);
    }
    throw new Error("Timeout waiting for DONE");
  } catch (err) {
    console.error("e2e_dashboard failed", err);
    process.exit(1);
  }
}

main();
