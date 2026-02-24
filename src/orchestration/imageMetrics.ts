import { incCounter, observeTimer } from "../infra/observability.js";

type ImageModeMetric = "IDENTITY" | "SCENERY" | "SCENERY_COVER" | "WORKBOOK";

function extractStatusCode(err: any): string {
  const status = Number(err?.status ?? err?.statusCode ?? err?.response?.status);
  if (Number.isFinite(status) && status > 0) return String(status);
  const code = typeof err?.code === "string" ? err.code : "";
  if (code) return code;
  const message = String(err?.message ?? "");
  const statusMatch = message.match(/\b(\d{3})\b/);
  if (statusMatch?.[1]) return statusMatch[1];
  return "unknown";
}

function isRateLimited(err: any): boolean {
  const status = Number(err?.status ?? err?.statusCode ?? err?.response?.status);
  if (status === 429) return true;
  const message = String(err?.message ?? "").toLowerCase();
  return message.includes("429") || message.includes("rate limit");
}

export async function runImageWithMetrics<T extends { result?: { provider?: string } }>(params: {
  providerHint: string;
  mode: ImageModeMetric;
  run: () => Promise<T>;
}): Promise<T> {
  const startedAt = Date.now();
  try {
    const out = await params.run();
    const provider = out?.result?.provider ?? params.providerHint ?? "unknown";
    const duration = Date.now() - startedAt;
    observeTimer("image_gen_duration_ms", duration, { provider, mode: params.mode });
    observeTimer("image_step_duration_ms", duration, { provider, mode: params.mode });
    incCounter("image_success_count", { provider, mode: params.mode });
    return out;
  } catch (err: any) {
    const provider = params.providerHint ?? "unknown";
    const code = extractStatusCode(err);
    if (isRateLimited(err)) {
      incCounter("provider_429_count", { provider });
    }
    incCounter("image_failed_count", { provider, mode: params.mode, code });
    throw err;
  }
}
