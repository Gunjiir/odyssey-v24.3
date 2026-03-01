type AnyRecord = Record<string, unknown>;

export type OpsStepStatus = "pending" | "running" | "done" | "error";

export type OpsStepsState = {
  cover?: {
    status?: OpsStepStatus;
    coverImageUrl?: string;
    coverPdfUrl?: string;
    doneAt?: string;
  };
  backCover?: {
    status?: OpsStepStatus;
    blurbTextHash?: string;
    doneAt?: string;
  };
  spreads?: {
    doneIndexes?: number[];
    items?: Array<{ i: number; url: string; provider?: string; doneAt?: string }>;
  };
  interiorPdf?: {
    status?: OpsStepStatus;
    url?: string;
    doneAt?: string;
  };
};

function asRecord(value: unknown): AnyRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as AnyRecord;
}

function normalizeDoneIndexes(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const out = new Set<number>();
  for (const item of value) {
    const num = Number(item);
    if (Number.isFinite(num)) out.add(Math.max(0, Math.trunc(num)));
  }
  return Array.from(out.values()).sort((a, b) => a - b);
}

function normalizeSpreadItems(value: unknown): Array<{ i: number; url: string; provider?: string; doneAt?: string }> {
  if (!Array.isArray(value)) return [];
  const out: Array<{ i: number; url: string; provider?: string; doneAt?: string }> = [];
  const seen = new Set<number>();
  for (const entry of value) {
    const row = asRecord(entry);
    const i = Number(row.i);
    const url = typeof row.url === "string" ? row.url.trim() : "";
    if (!Number.isFinite(i) || !url || seen.has(i)) continue;
    seen.add(i);
    out.push({
      i: Math.max(0, Math.trunc(i)),
      url,
      provider: typeof row.provider === "string" ? row.provider : undefined,
      doneAt: typeof row.doneAt === "string" ? row.doneAt : undefined
    });
  }
  out.sort((a, b) => a.i - b.i);
  return out;
}

export function getOpsSteps(metadata: unknown): OpsStepsState {
  const root = asRecord(metadata);
  const ops = asRecord(root.ops);
  const steps = asRecord(ops.steps);
  const cover = asRecord(steps.cover);
  const backCover = asRecord(steps.backCover);
  const spreads = asRecord(steps.spreads);
  const interiorPdf = asRecord(steps.interiorPdf);
  return {
    cover: {
      status: typeof cover.status === "string" ? (cover.status as OpsStepStatus) : undefined,
      coverImageUrl: typeof cover.coverImageUrl === "string" ? cover.coverImageUrl : undefined,
      coverPdfUrl: typeof cover.coverPdfUrl === "string" ? cover.coverPdfUrl : undefined,
      doneAt: typeof cover.doneAt === "string" ? cover.doneAt : undefined
    },
    backCover: {
      status:
        typeof backCover.status === "string" ? (backCover.status as OpsStepStatus) : undefined,
      blurbTextHash:
        typeof backCover.blurbTextHash === "string" ? backCover.blurbTextHash : undefined,
      doneAt: typeof backCover.doneAt === "string" ? backCover.doneAt : undefined
    },
    spreads: {
      doneIndexes: normalizeDoneIndexes(spreads.doneIndexes),
      items: normalizeSpreadItems(spreads.items)
    },
    interiorPdf: {
      status:
        typeof interiorPdf.status === "string"
          ? (interiorPdf.status as OpsStepStatus)
          : undefined,
      url: typeof interiorPdf.url === "string" ? interiorPdf.url : undefined,
      doneAt: typeof interiorPdf.doneAt === "string" ? interiorPdf.doneAt : undefined
    }
  };
}

export function withOpsSteps(metadata: unknown, nextSteps: OpsStepsState): AnyRecord {
  const root = asRecord(metadata);
  const ops = asRecord(root.ops);
  return {
    ...root,
    ops: {
      ...ops,
      steps: nextSteps
    }
  };
}

export function markBackCoverDone(
  metadata: unknown,
  params: { blurbTextHash: string; nowIso: string }
): AnyRecord {
  const steps = getOpsSteps(metadata);
  return withOpsSteps(metadata, {
    ...steps,
    backCover: {
      status: "done",
      blurbTextHash: params.blurbTextHash,
      doneAt: params.nowIso
    }
  });
}

export function markSpreadDone(
  metadata: unknown,
  params: { index: number; url: string; provider?: string; nowIso: string }
): AnyRecord {
  const steps = getOpsSteps(metadata);
  const doneIndexes = new Set<number>(steps.spreads?.doneIndexes ?? []);
  const normalizedIndex = Math.max(0, Math.trunc(params.index));
  doneIndexes.add(normalizedIndex);
  const currentItems = steps.spreads?.items ?? [];
  const nextItems = currentItems.filter((item) => item.i !== normalizedIndex);
  nextItems.push({
    i: normalizedIndex,
    url: params.url,
    provider: params.provider,
    doneAt: params.nowIso
  });
  nextItems.sort((a, b) => a.i - b.i);
  return withOpsSteps(metadata, {
    ...steps,
    spreads: {
      doneIndexes: Array.from(doneIndexes.values()).sort((a, b) => a - b),
      items: nextItems
    }
  });
}

export function markCoverImageDone(
  metadata: unknown,
  params: { coverImageUrl: string; nowIso: string; coverPdfUrl?: string | null }
): AnyRecord {
  const steps = getOpsSteps(metadata);
  return withOpsSteps(metadata, {
    ...steps,
    cover: {
      status: "done",
      coverImageUrl: params.coverImageUrl,
      coverPdfUrl:
        typeof params.coverPdfUrl === "string" && params.coverPdfUrl.trim().length
          ? params.coverPdfUrl
          : steps.cover?.coverPdfUrl,
      doneAt: params.nowIso
    }
  });
}

export function markCoverPdfDone(
  metadata: unknown,
  params: { coverPdfUrl: string; nowIso: string }
): AnyRecord {
  const steps = getOpsSteps(metadata);
  return withOpsSteps(metadata, {
    ...steps,
    cover: {
      status: "done",
      coverImageUrl: steps.cover?.coverImageUrl,
      coverPdfUrl: params.coverPdfUrl,
      doneAt: params.nowIso
    }
  });
}

export function markInteriorPdfDone(
  metadata: unknown,
  params: { url: string; nowIso: string }
): AnyRecord {
  const steps = getOpsSteps(metadata);
  return withOpsSteps(metadata, {
    ...steps,
    interiorPdf: {
      status: "done",
      url: params.url,
      doneAt: params.nowIso
    }
  });
}

export function getSpreadDoneSet(metadata: unknown): Set<number> {
  const steps = getOpsSteps(metadata);
  return new Set<number>(steps.spreads?.doneIndexes ?? []);
}

export function getSpreadItemUrl(metadata: unknown, index: number): string | null {
  const steps = getOpsSteps(metadata);
  const normalized = Math.max(0, Math.trunc(index));
  const found = (steps.spreads?.items ?? []).find((item) => item.i === normalized);
  return found?.url ?? null;
}

export function getSpreadItemProvider(metadata: unknown, index: number): string | null {
  const steps = getOpsSteps(metadata);
  const normalized = Math.max(0, Math.trunc(index));
  const found = (steps.spreads?.items ?? []).find((item) => item.i === normalized);
  return found?.provider ?? null;
}

export function shouldSkipBackCover(metadata: unknown, existingSummary: string | null): boolean {
  const steps = getOpsSteps(metadata);
  const root = asRecord(metadata);
  const cover = asRecord(root.cover);
  const coverSynopsis = typeof cover.synopsis === "string" ? cover.synopsis.trim() : "";
  if ((existingSummary && existingSummary.trim()) || coverSynopsis) return true;
  return Boolean(steps.backCover?.status === "done");
}

export function shouldSkipCoverImages(params: {
  metadata: unknown;
  coverFrontUrl?: string | null;
  coverBackUrl?: string | null;
}): boolean {
  if (params.coverFrontUrl && params.coverBackUrl) return true;
  const steps = getOpsSteps(params.metadata);
  return Boolean(steps.cover?.status === "done" && (steps.cover?.coverImageUrl ?? "").trim());
}

export function shouldSkipCoverPdf(params: {
  metadata: unknown;
  coverPdfUrl?: string | null;
}): boolean {
  if (params.coverPdfUrl) return true;
  const steps = getOpsSteps(params.metadata);
  return Boolean(steps.cover?.status === "done" && (steps.cover?.coverPdfUrl ?? "").trim());
}

export function shouldSkipInteriorPdf(params: {
  metadata: unknown;
  interiorPdfUrl?: string | null;
}): boolean {
  if (params.interiorPdfUrl) return true;
  const steps = getOpsSteps(params.metadata);
  return Boolean(steps.interiorPdf?.status === "done" && (steps.interiorPdf?.url ?? "").trim());
}

export function getPendingSpreadIndexes(params: {
  allIndexes: number[];
  doneFromResults: Set<number>;
  metadata: unknown;
}): number[] {
  const done = new Set<number>(params.doneFromResults);
  for (const idx of getSpreadDoneSet(params.metadata)) done.add(idx);
  return params.allIndexes.filter((idx) => !done.has(Math.max(0, Math.trunc(idx))));
}
