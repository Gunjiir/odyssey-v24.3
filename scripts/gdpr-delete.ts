import { loadEnv } from "./_env.js";

loadEnv();

const { prisma } = await import("../src/infra/prisma.js");
const { deleteStorageKey } = await import("../src/providers/storage/cleanup.js");

type Args = { userId?: string; email?: string };

function parseArgs(): Args {
  const args: Args = {};
  for (const raw of process.argv.slice(2)) {
    if (!raw.startsWith("--")) continue;
    const [key, value] = raw.slice(2).split("=");
    if (!value) continue;
    if (key === "userId") args.userId = value.trim();
    if (key === "email") args.email = value.trim().toLowerCase();
  }
  return args;
}

function maskEmail(email: string) {
  const [user, domain] = email.split("@");
  if (!domain) return "***";
  const safeUser = user.length <= 2 ? `${user[0]}*` : `${user.slice(0, 2)}***`;
  const domainParts = domain.split(".");
  const domainName = domainParts[0] ?? "";
  const safeDomain =
    domainName.length <= 2 ? `${domainName[0]}*` : `${domainName.slice(0, 2)}***`;
  const domainSuffix = domainParts.slice(1).join(".");
  return `${safeUser}@${safeDomain}${domainSuffix ? `.${domainSuffix}` : ""}`;
}

async function collectStorageKeys(orders: any[]) {
  const keys = new Set<string>();
  const sessionIds = new Set<string>();
  for (const order of orders) {
    if (order.onboardingSessionId) sessionIds.add(order.onboardingSessionId);
    const assets = (order.assetsJson ?? {}) as Record<string, any>;
    if (assets.bookPdfKey) keys.add(String(assets.bookPdfKey));
    if (assets.workbookPdfKey) keys.add(String(assets.workbookPdfKey));
    if (assets.packPdfKey) keys.add(String(assets.packPdfKey));
    if (assets.coverFrontKey) keys.add(String(assets.coverFrontKey));
    if (assets.coverBackKey) keys.add(String(assets.coverBackKey));
    if (order.qrAssetId) {
      const qrAsset = await prisma.asset.findUnique({ where: { id: order.qrAssetId } });
      if (qrAsset?.storageKey) keys.add(qrAsset.storageKey);
    }
    for (const artifact of order.artifactsV1 ?? []) {
      if (artifact.storageKey) keys.add(artifact.storageKey);
    }
  }

  if (sessionIds.size) {
    const sessionAssets = await prisma.asset.findMany({
      where: { sessionId: { in: Array.from(sessionIds) } }
    });
    for (const asset of sessionAssets) {
      if (asset.storageKey) keys.add(asset.storageKey);
    }
  }

  return { keys: Array.from(keys), sessionIds: Array.from(sessionIds) };
}

async function main() {
  const { userId, email } = parseArgs();
  if (!userId && !email) {
    console.error("Usage: npm run gdpr:delete -- --userId=... OR --email=...");
    process.exit(1);
  }

  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId } })
    : email
      ? await prisma.user.findFirst({ where: { email } })
      : null;

  const orderWhere = [];
  if (userId) orderWhere.push({ userId });
  if (email) orderWhere.push({ payerEmail: email });
  if (user?.id && !userId) orderWhere.push({ userId: user.id });
  const orders = orderWhere.length
    ? await prisma.order.findMany({
        where: { OR: orderWhere },
        include: { artifactsV1: true }
      })
    : [];

  if (!orders.length && !user) {
    console.log("gdpr-delete: nothing to delete");
    return;
  }

  const orderIds = orders.map((o) => o.id);
  const shippingIds = Array.from(
    new Set(orders.map((o) => o.shippingAddressId).filter(Boolean))
  ) as string[];

  const { keys, sessionIds } = await collectStorageKeys(orders);
  let storageDeleted = 0;
  for (const key of keys) {
    try {
      await deleteStorageKey(key);
      storageDeleted += 1;
    } catch {
      // best effort
    }
  }

  await prisma.$transaction(async (tx) => {
    if (orderIds.length) {
      await tx.claimToken.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.orderUpgrade.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.generationArtifact.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.artifact.deleteMany({ where: { orderId: { in: orderIds } } });
      await tx.stepRun.deleteMany({ where: { orderId: { in: orderIds } } });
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
    if (user?.id || userId) {
      const id = userId ?? user?.id ?? null;
      if (id) {
        await tx.authSession.deleteMany({ where: { userId: id } });
        await tx.user.deleteMany({ where: { id } });
      }
    }
  });

  const target = userId ? `userId=${userId}` : email ? `email=${maskEmail(email)}` : "unknown";
  console.log(
    JSON.stringify({
      event: "gdpr_delete",
      target,
      ordersDeleted: orderIds.length,
      storageDeleted
    })
  );
}

main()
  .catch((err) => {
    console.error("gdpr-delete failed");
    console.error(err?.message ?? err);
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());
