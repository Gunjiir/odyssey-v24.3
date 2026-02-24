import { prisma } from "../infra/prisma.js";
import { ArtifactType } from "@prisma/client";

export async function ensureArtifact(params: {
  orderId: string;
  jobId: string | null;
  type: ArtifactType;
  storageKey?: string | null;
  url?: string | null;
  mimeType?: string | null;
  pageNumber?: number | null;
}) {
  const normalizedPageNumber =
    params.pageNumber ?? (params.type === "IMAGE_PAGE" ? null : 0);
  const existing = await prisma.artifact.findFirst({
    where: {
      orderId: params.orderId,
      type: params.type,
      pageNumber: normalizedPageNumber
    }
  });
  if (existing) return existing;
  return prisma.artifact.create({
    data: {
      orderId: params.orderId,
      jobId: params.jobId ?? undefined,
      type: params.type,
      storageKey: params.storageKey ?? undefined,
      url: params.url ?? undefined,
      mimeType: params.mimeType ?? undefined,
      pageNumber: normalizedPageNumber ?? undefined
    }
  });
}
