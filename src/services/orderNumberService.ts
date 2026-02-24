import { prisma } from "../infra/prisma.js";

const prismaAny = prisma as any;

export function formatOrderNumber(n: number) {
  const value = Math.max(1, Math.floor(n));
  return `ODY-${String(value).padStart(6, "0")}`;
}

export async function assignOrderNumber(orderId: string): Promise<string | null> {
  const existing = await prismaAny.order.findUnique({
    where: { id: orderId },
    select: { orderNumber: true }
  });
  if (!existing) return null;
  if (existing.orderNumber) return existing.orderNumber;

  return prismaAny.$transaction(async (tx: any) => {
    await tx.$executeRaw`
      INSERT INTO "OrderCounter" (id, "nextNumber", "updatedAt")
      VALUES (1, 1, NOW())
      ON CONFLICT (id) DO NOTHING
    `;
    const rows = await tx.$queryRaw<{ nextNumber: number }[]>`
      UPDATE "OrderCounter"
      SET "nextNumber" = "nextNumber" + 1,
          "updatedAt" = NOW()
      WHERE id = 1
      RETURNING "nextNumber"
    `;
    const nextNumber = rows?.[0]?.nextNumber ?? 1;
    const formatted = formatOrderNumber(nextNumber - 1);
    await tx.order.updateMany({
      where: { id: orderId, orderNumber: null },
      data: { orderNumber: formatted }
    });
    const updated = await tx.order.findUnique({
      where: { id: orderId },
      select: { orderNumber: true }
    });
    return updated?.orderNumber ?? formatted;
  });
}
