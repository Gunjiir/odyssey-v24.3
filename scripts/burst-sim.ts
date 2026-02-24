import { loadEnv } from "./_env.js";
import { spawn } from "node:child_process";

function fail(message: string) {
  console.error(`burst-sim failed: ${message}`);
  process.exit(1);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

loadEnv({ fallbackExample: true });

if (!process.env.NODE_ENV) process.env.NODE_ENV = "development";
if (process.env.NODE_ENV === "production") {
  fail("NODE_ENV=production is not allowed for burst sim");
}

process.env.ODYSSEY_SIM_MODE = process.env.ODYSSEY_SIM_MODE ?? "true";
process.env.AI_SIM_MODE = process.env.AI_SIM_MODE ?? "true";
process.env.ODYSSEY_SIM_SKIP_PRINT = process.env.ODYSSEY_SIM_SKIP_PRINT ?? "true";
process.env.ODYSSEY_SIM_SKIP_EMAIL = process.env.ODYSSEY_SIM_SKIP_EMAIL ?? "true";

if (!process.env.DATABASE_URL) fail("DATABASE_URL is required");
if (!process.env.REDIS_URL) fail("REDIS_URL is required");

const shouldStartWorker = process.env.BURST_START_WORKER === "true";
const total = Number(process.env.BURST_COUNT ?? 100);
const timeoutMs = Number(process.env.BURST_TIMEOUT_MS ?? 15 * 60 * 1000);

const { prisma } = await import("../src/infra/prisma.js");
const { createOrder, markOrderPaid } = await import("../src/orchestration/services/orders.js");
const { buildClosedBookExample } = await import("../src/domain/contracts/closedForm.v1.js");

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

let workerProcess: ReturnType<typeof spawn> | null = null;
if (shouldStartWorker) {
  workerProcess = spawn(
    process.execPath,
    ["--env-file", ".env", "--import", "tsx", "src/orchestration/worker/index.ts"],
    {
      stdio: "ignore",
      env: { ...process.env, ODYSSEY_SIM_MODE: "true", AI_SIM_MODE: "true" }
    }
  );
}

const startedAt = Date.now();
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

  console.log(
    JSON.stringify({
      total,
      done,
      failed,
      avgDurationSec: avgMs ? Math.round(avgMs / 1000) : 0
    })
  );

  if (!shouldStartWorker) {
    console.log("Worker not started (set BURST_START_WORKER=true to process jobs).");
    break;
  }

  if (done + failed >= total) {
    break;
  }
  if (Date.now() - startedAt > timeoutMs) {
    fail("timeout waiting for burst completion");
  }
  await sleep(5000);
}

if (workerProcess) {
  workerProcess.kill();
}

await prisma.$disconnect();
