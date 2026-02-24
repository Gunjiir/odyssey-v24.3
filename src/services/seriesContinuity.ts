import { prisma } from "../infra/prisma.js";
import { buildContinuityBlock } from "../domain/generation/continuity.js";

export async function buildContinuityForOrder(params: {
  orderId: string;
  fallbackVolumeNumber?: number;
}): Promise<{ volumeNumber: number; continuityBlock: string }> {
  const fallback = params.fallbackVolumeNumber ?? 1;
  const volume = await prisma.volume.findUnique({ where: { orderId: params.orderId } });
  const volumeNumber = volume?.volumeNumber ?? fallback;
  if (volumeNumber <= 1) {
    return { volumeNumber, continuityBlock: "" };
  }
  if (!volume) {
    return {
      volumeNumber,
      continuityBlock: buildContinuityBlock({
        volumeNumber,
        canonSummary: null,
        canonFacts: null
      })
    };
  }
  const previous = await prisma.volume.findFirst({
    where: { seriesId: volume.seriesId, volumeNumber: { lt: volumeNumber } },
    orderBy: { volumeNumber: "desc" }
  });
  const continuityBlock = buildContinuityBlock({
    volumeNumber,
    canonSummary: previous?.canonSummary ?? null,
    canonFacts: (previous?.canonFacts as Record<string, unknown> | null) ?? null
  });
  return { volumeNumber, continuityBlock };
}
