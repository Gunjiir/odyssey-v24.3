import { prisma } from "../src/infra/prisma.js";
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
  const order = await createOrder(session.id, parentOptions as any, "WORKBOOK");
  await markOrderPaid(order.id);

  await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "text" });
  await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "print" });

  const stored = await prisma.order.findUnique({ where: { id: order.id } });
  if (!stored?.workbookJson) {
    throw new Error("workbookJson missing");
  }
  const corrections = stored.workbookCorrectionsJson as any;
  if (!Array.isArray(corrections) || corrections.length !== 5) {
    throw new Error("workbookCorrectionsJson length invalid");
  }

  console.log("OK: smoke_generation_and_corrections", {
    orderId: order.id,
    corrections: corrections.length
  });
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("smoke_generation_and_corrections failed", err);
    process.exit(1);
  });
