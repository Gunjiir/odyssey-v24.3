import type { GenerationInputV1 } from "../domain/generation/generationInput.js";
import { prisma } from "../infra/prisma.js";
import { env } from "../infra/env.js";
import { buildVariationPack, type VariationPack } from "../domain/variation/variationPack.js";
import { computeStoryFingerprint } from "../domain/variation/fingerprint.js";
import { rerollSeed } from "../domain/variation/seed.js";

const prismaAny = prisma as any;

export type VariationSelection = {
  pack: VariationPack;
  seedUsed: string;
  fingerprint: string;
  rerolled: boolean;
};

export function resolveSeedWithHistory(params: {
  seed: string;
  history: Set<string>;
  buildPack: (seed: string) => VariationPack;
}): VariationSelection {
  const pack = params.buildPack(params.seed);
  const fingerprint = computeStoryFingerprint(pack);
  if (!params.history.has(fingerprint)) {
    return { pack, seedUsed: params.seed, fingerprint, rerolled: false };
  }
  const seedUsed = rerollSeed(params.seed);
  const rerolledPack = params.buildPack(seedUsed);
  const rerolledFingerprint = computeStoryFingerprint(rerolledPack);
  return {
    pack: rerolledPack,
    seedUsed,
    fingerprint: rerolledFingerprint,
    rerolled: true
  };
}

export async function selectVariationPackForOrder(params: {
  orderId: string;
  baseSeed: string;
  input: GenerationInputV1;
  seasonId?: string | null;
}): Promise<VariationSelection> {
  const buildPack = (seed: string) =>
    buildVariationPack({
      seed,
      bump: 0,
      totalPages: params.input.book.totalPages,
      ageMode: params.input.aging.mode,
      universeId: params.input.narrative.universeCategory ?? "",
      seasonId: params.seasonId ?? null
    });
  if (!prismaAny.storyFingerprint?.findMany) {
    const pack = buildPack(params.baseSeed);
    const fingerprint = computeStoryFingerprint(pack);
    return { pack, seedUsed: params.baseSeed, fingerprint, rerolled: false };
  }
  const window = Math.max(1, env.VARIATION_FINGERPRINT_WINDOW ?? 200);
  let recent: Array<{ fingerprintHash: string }> = [];
  try {
    recent = await prismaAny.storyFingerprint.findMany({
      orderBy: { createdAt: "desc" },
      take: window,
      select: { fingerprintHash: true }
    });
  } catch (err: any) {
    // Local/dev safety: continue generation if fingerprint storage isn't available yet.
    if (err?.code !== "P2021") throw err;
  }
  const history = new Set<string>(
    Array.isArray(recent) ? recent.map((row: any) => String(row.fingerprintHash)) : []
  );
  return resolveSeedWithHistory({ seed: params.baseSeed, history, buildPack });
}

export async function storeStoryFingerprint(params: {
  orderId: string;
  pack: VariationPack;
  fingerprint: string;
}) {
  if (!prismaAny.storyFingerprint?.create) {
    return;
  }
  try {
    await prismaAny.storyFingerprint.create({
      data: {
        orderId: params.orderId,
        fingerprintHash: params.fingerprint,
        meta: {
          universe: params.pack.universeId,
          ageMode: params.pack.ageMode,
          templateId: params.pack.template.id
        }
      }
    });
  } catch (err: any) {
    if (err?.code !== "P2021") throw err;
  }
}
