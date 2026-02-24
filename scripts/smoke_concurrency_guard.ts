import { prisma } from "../src/infra/prisma.js";
import { env } from "../src/infra/env.js";
import { createOrder, markOrderPaid } from "../src/orchestration/services/orders.js";
import { getImageConcurrencyStats, runWorkerOnce } from "../src/orchestration/worker/index.ts";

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

  const orders = await Promise.all(
    Array.from({ length: 10 }).map(() => createOrder(session.id, parentOptions as any, "BOOK"))
  );
  for (const order of orders) {
    await markOrderPaid(order.id);
    await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "text" });
  }

  await Promise.all(
    orders.map((order) => runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "image" }))
  );

  const stats = getImageConcurrencyStats();
  if (stats.maxObserved > env.IMAGE_WORKER_CONCURRENCY) {
    throw new Error(
      `Image concurrency exceeded limit: ${stats.maxObserved} > ${env.IMAGE_WORKER_CONCURRENCY}`
    );
  }

  console.log("OK: smoke_concurrency_guard", stats);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("smoke_concurrency_guard failed", err);
    process.exit(1);
  });
