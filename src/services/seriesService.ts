import crypto from "node:crypto";
import { prisma } from "../infra/prisma.js";

function normalizeValue(value: string | null | undefined): string {
  if (!value) return "";
  return value.trim().toLowerCase();
}

export function computeChildFingerprint(params: {
  childName: string;
  childAge: number;
  parentUserId?: string | null;
  parentEmail?: string | null;
}): string {
  const name = normalizeValue(params.childName);
  const age = Number.isFinite(params.childAge) ? String(params.childAge) : "";
  const parentKey = normalizeValue(params.parentUserId ?? params.parentEmail ?? "anon");
  const raw = `${name}|${age}|${parentKey}`;
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export async function getOrCreateSeries(params: {
  parentUserId?: string | null;
  childFingerprint: string;
}) {
  const parentUserId = params.parentUserId ?? null;
  const existing = await prisma.series.findFirst({
    where: {
      childFingerprint: params.childFingerprint,
      parentUserId
    }
  });
  if (existing) return existing;
  return prisma.series.create({
    data: {
      childFingerprint: params.childFingerprint,
      parentUserId
    }
  });
}

export async function attachVolume(params: {
  orderId: string;
  seriesId: string;
  volumeNumber: number;
}) {
  const existing = await prisma.volume.findUnique({ where: { orderId: params.orderId } });
  if (existing) return existing;
  return prisma.volume.create({
    data: {
      orderId: params.orderId,
      seriesId: params.seriesId,
      volumeNumber: params.volumeNumber
    }
  });
}

export async function getPreviousVolume(params: {
  seriesId: string;
  volumeNumber: number;
}) {
  if (params.volumeNumber <= 1) return null;
  return prisma.volume.findFirst({
    where: {
      seriesId: params.seriesId,
      volumeNumber: { lt: params.volumeNumber }
    },
    orderBy: { volumeNumber: "desc" }
  });
}

export async function storeCanon(params: {
  orderId: string;
  canonSummary: string;
  canonFacts: Record<string, unknown>;
}) {
  const existing = await prisma.volume.findUnique({ where: { orderId: params.orderId } });
  if (!existing) return null;
  return prisma.volume.update({
    where: { orderId: params.orderId },
    data: {
      canonSummary: params.canonSummary,
      canonFacts: params.canonFacts as any
    }
  });
}
