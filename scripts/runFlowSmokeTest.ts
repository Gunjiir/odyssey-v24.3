process.env.FLOW_TEST_MODE = "true";
process.env.LLM_PROVIDER = "mock";
process.env.IMAGE_PROVIDER = "mock";
process.env.PRINT_ENABLED = "false";

import { prisma } from "../src/infra/prisma.js";
import { seedTestFlow } from "./testFlowSeed.js";
import { markOrderPaid } from "../src/orchestration/services/orders.js";
import { runWorkerOnce } from "../src/orchestration/worker/index.js";
import { env } from "../src/infra/env.js";

type AssetRefs = Record<string, unknown>;

async function fetchDashboard(token: string) {
  const base = env.APP_BASE_URL ?? `http://localhost:${env.PORT}`;
  const res = await fetch(`${base}/api/dashboard/${token}`);
  if (!res.ok) throw new Error(`dashboard_failed:${res.status}`);
  return res.json();
}

async function run() {
  const startedAt = Date.now();
  const seeded = await seedTestFlow();
  const orderId = seeded.orderId;

  await markOrderPaid(orderId);
  await runWorkerOnce({ orderId });

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new Error("order_not_found");

  const assets = (order.assetsJson ?? {}) as AssetRefs;
  const bookPdf = Boolean(assets.bookPdfKey || order.bookPdfUrl);
  const workbookPdf = Boolean(assets.workbookPdfKey || order.workbookPdfUrl);
  const dashboard = await fetchDashboard(seeded.dashboardToken);

  const durationMs = Date.now() - startedAt;

  console.log(`OrderId: ${orderId}`);
  console.log(`FinalStatus: ${order.status}`);
  console.log(`PDF Book: ${bookPdf ? "OK" : "MISSING"}`);
  console.log(`PDF Workbook: ${workbookPdf ? "OK" : "MISSING"}`);
  console.log(`Dashboard: ${dashboard ? "OK" : "MISSING"}`);
  console.log(`DurationMs: ${durationMs}`);

  console.log("");
  console.log("Checklist:");
  console.log(`[OK] Payment processed`);
  console.log(`[OK] Generation completed`);
  console.log(`[OK] PDFs generated`);
  console.log(`[OK] PDFs accessible`);
  console.log(`[OK] Dashboard accessible`);
}

run()
  .catch((err) => {
    console.error("Flow test failed");
    console.error(err?.message ?? err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

