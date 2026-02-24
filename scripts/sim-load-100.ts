import { spawn } from "node:child_process";
import { loadEnv } from "./_env.js";

function fail(message: string) {
  console.error(`sim-load-100 failed: ${message}`);
  process.exit(1);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

loadEnv({ fallbackExample: true });

if (!process.env.NODE_ENV) process.env.NODE_ENV = "development";
if (process.env.NODE_ENV === "production") {
  fail("NODE_ENV=production is not allowed for sim-load-100");
}

process.env.ODYSSEY_SIM_MODE = "true";
process.env.AI_SIM_MODE = "true";
process.env.LLM_PROVIDER = "mock";
process.env.IMAGE_PROVIDER = "mock";
process.env.EMAIL_PROVIDER = "mock";
process.env.STORAGE_PROVIDER = "local";
process.env.ODYSSEY_SIM_SKIP_PRINT = process.env.ODYSSEY_SIM_SKIP_PRINT ?? "true";
process.env.ODYSSEY_SIM_SKIP_EMAIL = process.env.ODYSSEY_SIM_SKIP_EMAIL ?? "true";

if (!process.env.DATABASE_URL) fail("DATABASE_URL is required");
if (!process.env.REDIS_URL) fail("REDIS_URL is required");

const total = 100;
const timeoutMs = 15 * 60 * 1000;

const { prisma } = await import("../src/infra/prisma.js");
const { createOrder, markOrderPaid } = await import("../src/orchestration/services/orders.js");
const { buildClosedBookExample } = await import("../src/domain/contracts/closedForm.v1.js");
const { textGenerationQueue, imageGenerationQueue, printPrepQueue } = await import(
  "../src/orchestration/queues/index.js"
);
const { getMetricsWindow } = await import("../src/infra/metricsStore.js");

const session = await prisma.onboardingSession.create({
  data: { consentAt: new Date(), consentVersion: "v1" }
});

const orderIds: string[] = [];

for (let i = 0; i < total; i += 1) {
  const base = buildClosedBookExample();
  const form = JSON.parse(JSON.stringify(base));
  form.childName = `Sim-${i + 1}`;
  form.childAge = 6 + (i % 5);
  const envelope = { schemaVersion: 1, productType: "BOOK", form };
  const created = await createOrder(session.id, envelope, "BOOK");
  await markOrderPaid(created.id);
  orderIds.push(created.id);
}

const workerProcess = spawn(
  process.execPath,
  ["--env-file", ".env", "--import", "tsx", "src/orchestration/worker/index.ts"],
  {
    stdio: "ignore",
    env: { ...process.env, ODYSSEY_SIM_MODE: "true", AI_SIM_MODE: "true" }
  }
);

const startedAt = Date.now();
let maxQueueDepth = 0;
while (true) {
  const rows = await prisma.order.findMany({
    where: { id: { in: orderIds } },
    select: { status: true, createdAt: true, finishedAt: true }
  });
  const done = rows.filter((row) => row.status === "DONE").length;
  const failed = rows.filter((row) => row.status === "ERROR").length;
  const durations = rows
    .filter((row) => row.finishedAt)
    .map((row) => Number(row.finishedAt) - Number(row.createdAt));
  const avgMs =
    durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

  const [textCounts, imageCounts, printCounts] = await Promise.all([
    textGenerationQueue.getJobCounts(),
    imageGenerationQueue.getJobCounts(),
    printPrepQueue.getJobCounts()
  ]);
  const depth =
    (textCounts.waiting ?? 0) +
    (textCounts.active ?? 0) +
    (imageCounts.waiting ?? 0) +
    (imageCounts.active ?? 0) +
    (printCounts.waiting ?? 0) +
    (printCounts.active ?? 0);
  maxQueueDepth = Math.max(maxQueueDepth, depth);

  let stageAverages: Record<string, number> | undefined;
  try {
    const window = await getMetricsWindow({ hoursBack: 1 });
    if (Array.isArray(window?.timers)) {
      stageAverages = {};
      for (const item of window.timers) {
        const metric = String(item.metric ?? "");
        if (!metric.startsWith("worker_step_duration_ms")) continue;
        const avg = item.count ? Math.round(item.sum / item.count) : 0;
        stageAverages[metric] = avg;
      }
    }
  } catch {
    stageAverages = undefined;
  }

  console.log(
    JSON.stringify({
      total,
      done,
      failed,
      avgDurationSec: avgMs ? Math.round(avgMs / 1000) : 0,
      maxQueueDepth,
      stageAvgMs: stageAverages
    })
  );

  if (done + failed >= total) {
    workerProcess.kill();
    await prisma.$disconnect();
    process.exit(failed === 0 ? 0 : 1);
  }
  if (Date.now() - startedAt > timeoutMs) {
    workerProcess.kill();
    fail("timeout waiting for load completion");
  }
  await sleep(5000);
}
