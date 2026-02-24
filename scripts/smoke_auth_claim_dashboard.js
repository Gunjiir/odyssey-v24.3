import { prisma } from "../src/infra/prisma.js";
import { createOrder, markOrderPaid } from "../src/orchestration/services/orders.js";
import { runWorkerOnce } from "../src/orchestration/worker/index.ts";
import crypto from "node:crypto";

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
  const order = await createOrder(session.id, parentOptions, "WORKBOOK");
  await markOrderPaid(order.id);

  await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "text" });
  await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "print" });

  const email = `parent-${crypto.randomBytes(4).toString("hex")}@example.com`;
  const user = await prisma.user.create({ data: { email } });
  const token = crypto.randomBytes(24).toString("hex");
  await prisma.authSession.create({
    data: {
      userId: user.id,
      token,
      purpose: "session",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000)
    }
  });

  await prisma.order.update({ where: { id: order.id }, data: { userId: user.id } });

  const orders = await prisma.order.findMany({ where: { userId: user.id } });
  if (!orders.length) throw new Error("No orders for user");

  const claimed = await prisma.order.findUnique({ where: { id: order.id } });
  const corrections = claimed?.workbookCorrectionsJson;
  if (!Array.isArray(corrections) || corrections.length !== 5) {
    throw new Error("Workbook corrections missing");
  }

  console.log("OK: auth/claim/dashboard smoke", {
    userId: user.id,
    orderId: order.id,
    orders: orders.length
  });
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Smoke auth/claim/dashboard failed", err);
    process.exit(1);
  });
