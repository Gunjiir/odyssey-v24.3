import { existsSync } from "fs";
import { resolve } from "path";
import { prisma } from "../src/infra/prisma.js";
import { env } from "../src/infra/env.js";
import { createOrder, markOrderPaid } from "../src/orchestration/services/orders.js";
import { runWorkerOnce } from "../src/orchestration/worker/index.ts";

async function main() {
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

  const artifacts = await prisma.artifact.findMany({ where: { orderId: order.id } });
  const pdf = artifacts.find((a) => a.type === "PDF_BOOK");
  const image = artifacts.find((a) => a.type === "IMAGE_PAGE");
  if (!pdf?.storageKey || !image?.storageKey) {
    throw new Error("Missing storageKey on artifacts");
  }
  if (env.STORAGE_PROVIDER === "local") {
    const pdfPath = resolve(env.STORAGE_LOCAL_DIR, pdf.storageKey);
    const imagePath = resolve(env.STORAGE_LOCAL_DIR, image.storageKey);
    if (!existsSync(pdfPath) || !existsSync(imagePath)) {
      throw new Error("Stored artifact files missing on disk");
    }
  }

  console.log("OK: smoke_storage_persistence", {
    orderId: order.id,
    pdfKey: pdf.storageKey,
    imageKey: image.storageKey
  });
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("smoke_storage_persistence failed", err);
    process.exit(1);
  });
