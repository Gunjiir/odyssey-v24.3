import { incCounter } from "../infra/observability.js";

type ImageLike = {
  page?: number;
  url?: string | null;
  meta?: Record<string, unknown>;
  providerMeta?: Record<string, unknown>;
  width?: number;
  height?: number;
};

const MIN_RATIO = 0.8;
const MAX_RATIO = 1.25;

function extractRatio(item: ImageLike): number | null {
  const meta = (item.meta ?? item.providerMeta ?? {}) as Record<string, unknown>;
  const width = Number((meta as any)?.width ?? item.width ?? NaN);
  const height = Number((meta as any)?.height ?? item.height ?? NaN);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return width / height;
}

export function sanitizeImageResultsForPdf(
  results: any,
  kind: "book" | "workbook"
): Array<{ page: number; url?: string | null }> {
  if (!Array.isArray(results)) return [];
  const output: Array<{ page: number; url?: string | null }> = [];
  for (const item of results as ImageLike[]) {
    const page = Number(item?.page);
    if (!Number.isFinite(page)) continue;
    const url = typeof item?.url === "string" ? item.url : null;
    if (!url) {
      incCounter("pdf_image_framing_warning", { kind, reason: "missing" });
      continue;
    }
    const ratio = extractRatio(item);
    if (ratio !== null && (ratio < MIN_RATIO || ratio > MAX_RATIO)) {
      incCounter("pdf_image_framing_warning", { kind, reason: "ratio" });
      continue;
    }
    output.push({ page, url });
  }
  return output;
}

export const __test__IMAGE_RATIO_LIMITS = { MIN_RATIO, MAX_RATIO };
