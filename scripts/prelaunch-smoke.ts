import { loadEnv } from "./_env.js";
import { Queue, Worker } from "bullmq";

function fail(message: string) {
  console.error(`prelaunch-smoke failed: ${message}`);
  process.exit(1);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

loadEnv({ fallbackExample: true });

const baseUrl = (process.env.API_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const internalKey = process.env.INTERNAL_ADMIN_KEY;

async function fetchJson(url: string) {
  const headers: Record<string, string> = {};
  if (internalKey) headers["x-internal-key"] = internalKey;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${url} -> ${res.status} ${text}`);
  }
  return res.json();
}

async function assertWorkerClaim() {
  const { redis } = await import("../src/infra/redis.js");
  const queue = new Queue("prelaunch-smoke", { connection: redis });
  const worker = new Worker(
    "prelaunch-smoke",
    async () => true,
    { connection: redis, concurrency: 1 }
  );

  const job = await queue.add("ping", { ok: true }, { removeOnComplete: true, removeOnFail: true });
  let done = false;
  worker.on("completed", (completed) => {
    if (completed.id === job.id) done = true;
  });

  const startedAt = Date.now();
  while (!done) {
    if (Date.now() - startedAt > 5000) {
      await worker.close();
      await queue.close();
      fail("worker did not claim job in time");
    }
    await sleep(100);
  }

  await worker.close();
  await queue.close();
}

async function run() {
  await fetchJson(`${baseUrl}/internal/health`);
  await fetchJson(`${baseUrl}/internal/metrics`);
  await fetchJson(`${baseUrl}/internal/metrics/window?hours=1`);
  await assertWorkerClaim();
  console.log(JSON.stringify({ ok: true }));
}

run().catch((err) => {
  fail(err instanceof Error ? err.message : String(err));
});
