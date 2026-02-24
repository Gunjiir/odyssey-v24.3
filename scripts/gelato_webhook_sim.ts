import { loadEnv, requireBaseUrl } from "./_env.js";
import { createHmac } from "crypto";

loadEnv();
const baseUrl = requireBaseUrl();

const orderId = process.argv[2];
if (!orderId) {
  console.error("Usage: node scripts/gelato_webhook_sim.ts <orderId>");
  process.exit(1);
}

async function postStatus(status: string, tracking?: { url?: string; number?: string; carrier?: string }) {
  const payload = {
    event: "order_status_updated",
    orderId: `gelato_${orderId}`,
    orderReferenceId: orderId,
    status,
    tracking
  };
  const res = await fetch(`${baseUrl}/api/webhooks/gelato`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.GELATO_WEBHOOK_SECRET
        ? {
            "x-gelato-signature": createHmac("sha256", process.env.GELATO_WEBHOOK_SECRET)
              .update(JSON.stringify(payload))
              .digest("hex")
          }
        : {})
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    throw new Error(`Webhook failed: ${res.status}`);
  }
  console.log(`Webhook ${status} ok`);
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  try {
    await postStatus("IN_PRODUCTION");
    await sleep(500);
    await postStatus("SHIPPED", {
      url: "https://tracking.example.com/track/TEST123",
      number: "TEST123",
      carrier: "MockCarrier"
    });
    await sleep(500);
    await postStatus("DELIVERED");
  } catch (err) {
    console.error("gelato_webhook_sim failed", err);
    process.exit(1);
  }
}

main();
