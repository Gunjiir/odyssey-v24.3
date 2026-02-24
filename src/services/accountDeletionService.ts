import { prisma } from "../infra/prisma.js";
import { deleteStorageKey } from "../providers/storageCleanup.js";

type DeletionResult = {
  userId: string;
  ordersDeleted: number;
  assetsDeleted: number;
  partialFailures: number;
};

async function safeDeleteKey(key: string | null | undefined): Promise<boolean> {
  if (!key) return false;
  try {
    await deleteStorageKey(key);
    return true;
  } catch {
    return false;
  }
}

export async function deleteAccountAndData(userId: string): Promise<DeletionResult> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    return { userId, ordersDeleted: 0, assetsDeleted: 0, partialFailures: 0 };
  }

  const orders = await prisma.order.findMany({
    where: { userId },
    include: { artifactsV1: true }
  });
  const sessionIds = Array.from(new Set(orders.map((o) => o.onboardingSessionId).filter(Boolean)));
  const shippingIds = Array.from(
    new Set(orders.map((o) => o.shippingAddressId).filter(Boolean))
  ) as string[];

  let assetsDeleted = 0;
  let partialFailures = 0;

  for (const order of orders) {
    const keys = new Set<string>();
    const assets = (order.assetsJson ?? {}) as Record<string, any>;
    if (assets.bookPdfKey) keys.add(String(assets.bookPdfKey));
    if (assets.workbookPdfKey) keys.add(String(assets.workbookPdfKey));
    if (assets.packPdfKey) keys.add(String(assets.packPdfKey));
    if (order.qrAssetId) {
      const qrAsset = await prisma.asset.findUnique({ where: { id: order.qrAssetId } });
      if (qrAsset?.storageKey) keys.add(qrAsset.storageKey);
    }
    for (const artifact of order.artifactsV1 ?? []) {
      if (artifact.storageKey) keys.add(artifact.storageKey);
    }

    const sessionAssets = await prisma.asset.findMany({
      where: { sessionId: order.onboardingSessionId }
    });
    for (const asset of sessionAssets) {
      if (asset.storageKey) keys.add(asset.storageKey);
    }

    for (const key of keys) {
      const ok = await safeDeleteKey(key);
      if (ok) assetsDeleted += 1;
      else partialFailures += 1;
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.authSession.deleteMany({ where: { userId } });
    const orderIds = orders.map((o) => o.id);
    if (orderIds.length) {
      await tx.generationArtifact.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.artifact.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.generationRun.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.generationJob.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.printOrder.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.dashboardLink.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    if (sessionIds.length) {
      await tx.asset.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await tx.onboardingEvent.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await tx.onboardingSession.deleteMany({ where: { id: { in: sessionIds } } });
    }
    if (shippingIds.length) {
      await tx.shippingAddress.deleteMany({ where: { id: { in: shippingIds } } });
    }
    await tx.user.deleteMany({ where: { id: userId } });
  });

  console.log(
    JSON.stringify({
      event: "account_deleted",
      userId,
      ordersDeleted: orders.length,
      assetsDeleted,
      partialFailures
    })
  );

  return { userId, ordersDeleted: orders.length, assetsDeleted, partialFailures };
}
