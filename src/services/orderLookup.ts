import { prisma } from "../infra/prisma.js";

const prismaAny = prisma as any;

export async function findOrderByNumber<T = any>(orderNumber: string, args: Record<string, any> = {}) {
  if (!orderNumber) return null as T | null;
  return prismaAny.order.findFirst({ where: { orderNumber }, ...args }) as Promise<T | null>;
}

