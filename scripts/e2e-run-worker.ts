import { spawn } from "node:child_process";
import { loadEnv } from "./_env.js";

function fail(message: string) {
  console.error(`[E2E] FAIL: ${message}`);
  process.exit(1);
}

function parseArgs() {
  const arg = process.argv.find((item) => item.startsWith("--orderNumber="));
  if (!arg) return null;
  return arg.split("=", 2)[1] ?? null;
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

loadEnv({ fallbackExample: true });

if (!process.env.NODE_ENV) process.env.NODE_ENV = "development";
if (process.env.NODE_ENV === "production") {
  fail("NODE_ENV=production is not allowed for e2e-run-worker");
}

process.env.ODYSSEY_E2E_MODE = process.env.ODYSSEY_E2E_MODE ?? "true";
process.env.ODYSSEY_SIM_MODE = process.env.ODYSSEY_SIM_MODE ?? "true";
process.env.AI_SIM_MODE = process.env.AI_SIM_MODE ?? "true";
process.env.WORKER_CONCURRENCY = process.env.WORKER_CONCURRENCY ?? "1";

const orderNumber = parseArgs();
if (!orderNumber) {
  fail("Usage: node scripts/e2e-run-worker.ts --orderNumber=ODY-000123");
}

const worker = spawn(
  process.execPath,
  ["--import", "tsx", "src/orchestration/worker/index.ts"],
  {
    env: { ...process.env, WORKER_CONCURRENCY: "1" },
    stdio: "inherit"
  }
);

const { findOrderByNumber } = await import("../src/services/orderLookup.js");

const timeoutMs = 5 * 60 * 1000;
const start = Date.now();

while (Date.now() - start < timeoutMs) {
  const order = await findOrderByNumber(orderNumber);
  if (!order) {
    worker.kill();
    fail("Order not found while waiting for worker");
  }
  const status = order.status;
  if (status === "DONE") {
    worker.kill();
    console.log(`[E2E] Worker finished for ${orderNumber}`);
    process.exit(0);
  }
  if (status === "ERROR") {
    worker.kill();
    fail(`Order failed with status ERROR`);
  }
  console.log(`[E2E] status=${status}`);
  await sleep(5000);
}

worker.kill();
fail("Timeout waiting for worker to finish");
