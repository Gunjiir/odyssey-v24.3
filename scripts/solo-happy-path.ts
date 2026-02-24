import { spawn } from "node:child_process";
import { loadEnv } from "./_env.js";

function fail(message: string) {
  console.error(`solo-happy-path failed: ${message}`);
  process.exit(1);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

loadEnv({ fallbackExample: true });

if (!process.env.NODE_ENV) process.env.NODE_ENV = "development";
if (process.env.NODE_ENV === "production") {
  fail("NODE_ENV=production is not allowed for solo-happy-path");
}

process.env.ODYSSEY_SIM_MODE = process.env.ODYSSEY_SIM_MODE ?? "true";
process.env.AI_SIM_MODE = process.env.AI_SIM_MODE ?? "true";
process.env.ODYSSEY_SIM_SKIP_PRINT = process.env.ODYSSEY_SIM_SKIP_PRINT ?? "true";
process.env.ODYSSEY_SIM_SKIP_EMAIL = process.env.ODYSSEY_SIM_SKIP_EMAIL ?? "true";

if (!process.env.DATABASE_URL) fail("DATABASE_URL is required");
if (!process.env.REDIS_URL) fail("REDIS_URL is required");

const { prisma } = await import("../src/infra/prisma.js");
const { createOrder, markOrderPaid } = await import("../src/orchestration/services/orders.js");
const { buildClosedBookExample } = await import("../src/domain/contracts/closedForm.v1.js");

async function main() {
  const session = await prisma.onboardingSession.create({
    data: { consentAt: new Date(), consentVersion: "v1" }
  });

  const base = buildClosedBookExample();
  const envelope = { schemaVersion: 1, productType: "BOOK", form: base };
  const created = await createOrder(session.id, envelope, "BOOK");
  console.log("✓ order created");

  await markOrderPaid(created.id);

  const worker = spawn(
    process.execPath,
    ["--env-file", ".env", "--import", "tsx", "src/orchestration/worker/index.ts"],
    {
      stdio: "ignore",
      env: { ...process.env, ODYSSEY_SIM_MODE: "true", AI_SIM_MODE: "true" }
    }
  );

  const timeoutMs = 10 * 60 * 1000;
  const startedAt = Date.now();
  let orderRow = await prisma.order.findUnique({ where: { id: created.id } });
  while (orderRow && orderRow.status !== "DONE") {
    if (orderRow.status === "ERROR") {
      worker.kill();
      fail("order failed in SIM mode");
    }
    if (Date.now() - startedAt > timeoutMs) {
      worker.kill();
      fail("timeout waiting for order completion");
    }
    await sleep(3000);
    orderRow = await prisma.order.findUnique({ where: { id: created.id } });
  }
  worker.kill();
  console.log("✓ worker completed");

  if (!orderRow?.storyJson) {
    fail("story not generated");
  }

  const imageCount = await prisma.image.count({
    where: { orderId: created.id, status: "DONE" }
  });
  if (imageCount < 1) {
    fail("no images generated");
  }

  const pdfArtifact = await prisma.artifact.findFirst({
    where: { orderId: created.id, type: "PDF_BOOK" }
  });
  if (!pdfArtifact) {
    fail("PDF artifact missing");
  }

  console.log("✓ artifact ready");
}

main()
  .catch((err) => {
    fail(err?.message ?? String(err));
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
