import { loadEnv, requireBaseUrl } from "./_env.js";
import { prisma } from "../src/infra/prisma.js";
import { createOrder, markOrderPaid } from "../src/orchestration/services/orders.js";
import { runWorkerOnce } from "../src/orchestration/worker/index.ts";

async function main() {
  loadEnv();
  const baseUrl = requireBaseUrl();

  const session = await prisma.onboardingSession.create({
    data: { consentAt: new Date(), consentVersion: "v1" }
  });
  const parentOptions = {
    CHILD_NAME: "Lina",
    CHILD_AGE: 7,
    PARENT_NAME: "Sam",
    UNIVERSE_CATEGORY: "FOREST",
    universe: "FOREST"
  };
  const order = await createOrder(session.id, parentOptions as any, "BOOK");
  await markOrderPaid(order.id);
  await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "text" });
  await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "image" });
  await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "print" });

  const healthRes = await fetch(`${baseUrl}/internal/health`);
  if (!healthRes.ok) throw new Error("health endpoint failed");
  const health = await healthRes.json();
  if (!health.ok) throw new Error("health check not ok");

  const metricsRes = await fetch(`${baseUrl}/internal/metrics`);
  if (!metricsRes.ok) throw new Error("metrics endpoint failed");
  const metrics = await metricsRes.json();
  const hasStepSuccess = Array.isArray(metrics.counters)
    ? metrics.counters.some((item: any) => String(item.metric).includes("step_success_total"))
    : false;
  if (!hasStepSuccess) {
    throw new Error("step_success_total missing from metrics");
  }

  console.log("OK: smoke_observability", {
    orderId: order.id
  });
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("smoke_observability failed", err);
    process.exit(1);
  });
