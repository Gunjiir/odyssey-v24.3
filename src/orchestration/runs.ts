import { prisma } from "../infra/prisma.js";
import { Prisma, ProductType } from "@prisma/client";

export async function getNextRunIndex(orderId: string): Promise<number> {
  const last = await prisma.generationRun.findFirst({
    where: { orderId },
    orderBy: { runIndex: "desc" }
  });
  return (last?.runIndex ?? 0) + 1;
}

export async function createGenerationRun(params: {
  orderId: string;
  productType: ProductType;
  inputFormJson: Record<string, unknown>;
  identityJson?: Record<string, unknown> | null;
  seasonId?: string | null;
}): Promise<{ runId: string; runIndex: number }> {
  const runIndex = await getNextRunIndex(params.orderId);
  const run = await prisma.generationRun.create({
    data: {
      orderId: params.orderId,
      productType: params.productType,
      runIndex,
      inputFormJson: params.inputFormJson as Prisma.InputJsonValue,
      identityJson: params.identityJson
        ? (params.identityJson as Prisma.InputJsonValue)
        : undefined,
      seasonId: params.seasonId ?? null
    }
  });
  return { runId: run.id, runIndex: run.runIndex };
}

export async function getLatestRun(orderId: string) {
  return prisma.generationRun.findFirst({
    where: { orderId },
    orderBy: { runIndex: "desc" }
  });
}




