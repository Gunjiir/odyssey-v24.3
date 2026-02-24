import { readFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { loadEnv } from "./_env.js";
import { STORY_IMAGE_PAGES_TOTAL, IDENTITY_IMAGE_COUNT } from "../src/config/imagePlan.js";

function fail(message: string) {
  console.error(`prod-premium-1 failed: ${message}`);
  process.exit(1);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

loadEnv({ fallbackExample: false });

process.env.NODE_ENV = "production";
process.env.ODYSSEY_SIM_MODE = "false";
process.env.AI_SIM_MODE = "false";
process.env.LLM_PROVIDER = "openai";
process.env.IMAGE_PROVIDER = "openai_image";

const required = ["DATABASE_URL", "REDIS_URL", "OPENAI_API_KEY", "REPLICATE_API_TOKEN"];
for (const key of required) {
  if (!process.env[key]) fail(`${key} is required`);
}

const fixturePath = path.resolve("scripts", "fixtures", "premiumOrder.json");
const raw = await readFile(fixturePath, "utf-8");
const envelope = JSON.parse(raw);

const { prisma } = await import("../src/infra/prisma.js");
const { createOrder, markOrderPaid } = await import("../src/orchestration/services/orders.js");

const session = await prisma.onboardingSession.create({
  data: { consentAt: new Date(), consentVersion: "v1" }
});

const created = await createOrder(session.id, envelope, "BOOK");
await markOrderPaid(created.id);

const workerProcess = spawn(
  process.execPath,
  ["--env-file", ".env", "--import", "tsx", "src/orchestration/worker/index.ts"],
  {
    stdio: "ignore",
    env: { ...process.env, ODYSSEY_SIM_MODE: "false", AI_SIM_MODE: "false" }
  }
);

const timeoutMs = 30 * 60 * 1000;
const startedAt = Date.now();
let orderRow = await prisma.order.findUnique({ where: { id: created.id } });
while (orderRow && orderRow.status !== "DONE") {
  if (orderRow.status === "ERROR") {
    workerProcess.kill();
    fail("order failed");
  }
  if (Date.now() - startedAt > timeoutMs) {
    workerProcess.kill();
    fail("timeout waiting for order completion");
  }
  await sleep(5000);
  orderRow = await prisma.order.findUnique({ where: { id: created.id } });
}
workerProcess.kill();

if (!orderRow?.storyJson) {
  fail("story not generated");
}
const storyPages = Array.isArray((orderRow.storyJson as any)?.pages)
  ? (orderRow.storyJson as any).pages
  : [];
if (storyPages.length < STORY_IMAGE_PAGES_TOTAL) {
  fail(`story pages < ${STORY_IMAGE_PAGES_TOTAL}`);
}

const imageResults = Array.isArray(orderRow.imageResultsJson)
  ? (orderRow.imageResultsJson as Array<Record<string, any>>)
  : [];
const storyImagePages = imageResults.filter((item) => Number(item?.page) > 0 && Number(item?.page) <= STORY_IMAGE_PAGES_TOTAL);
const okImages = storyImagePages.filter((item) => item?.status === "OK");
if (okImages.length !== STORY_IMAGE_PAGES_TOTAL) {
  fail(`images count ${okImages.length} != ${STORY_IMAGE_PAGES_TOTAL}`);
}

const providerCounts = okImages.reduce(
  (acc, item) => {
    const provider = String(item?.providerUsed ?? item?.provider ?? "");
    if (provider.includes("replicate")) acc.replicate += 1;
    else if (provider.includes("openai_image") || provider.includes("openai")) acc.openai += 1;
    return acc;
  },
  { replicate: 0, openai: 0 }
);
if (providerCounts.replicate !== IDENTITY_IMAGE_COUNT) {
  fail(`replicate count ${providerCounts.replicate} != ${IDENTITY_IMAGE_COUNT}`);
}
if (providerCounts.openai !== STORY_IMAGE_PAGES_TOTAL - IDENTITY_IMAGE_COUNT) {
  fail(`openai count ${providerCounts.openai} != ${STORY_IMAGE_PAGES_TOTAL - IDENTITY_IMAGE_COUNT}`);
}

const pdfArtifact = await prisma.artifact.findFirst({
  where: { orderId: created.id, type: "PDF_BOOK" }
});
if (!pdfArtifact) {
  fail("PDF artifact missing");
}

console.log("✓ story ok");
console.log("✓ images ok");
console.log("✓ pdf ok");

await prisma.$disconnect();
