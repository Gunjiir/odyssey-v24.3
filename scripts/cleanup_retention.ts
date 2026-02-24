import { prisma } from "../src/infra/prisma.js";
import { deleteStorageKey } from "../src/providers/storage/cleanup.js";

async function cleanup() {
  const now = new Date();
  const sessions = await prisma.onboardingSession.findMany({
    where: { retentionUntil: { lt: now } }
  });

  for (const session of sessions) {
    const orders = await prisma.order.findMany({ where: { onboardingSessionId: session.id } });
    for (const order of orders) {
      const artifacts = await prisma.artifact.findMany({ where: { orderId: order.id } });
      for (const artifact of artifacts) {
        await deleteStorageKey(artifact.storageKey);
      }
    }
    const assets = await prisma.asset.findMany({ where: { sessionId: session.id } });
    for (const asset of assets) {
      await deleteStorageKey(asset.storageKey);
    }
    await prisma.onboardingSession.delete({ where: { id: session.id } });
  }

  console.info(`Retention cleanup complete. Sessions deleted: ${sessions.length}`);
}

cleanup().finally(async () => {
  await prisma.$disconnect();
});

