type SpreadResource = { i: number; url?: string | null };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const BARRIER_TIMEOUT_MS = 5_000;
const BARRIER_DELAYS_MS = [500, 1000, 2000];

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  fetchImpl: FetchLike,
  input: string,
  init: RequestInit,
  timeoutMs: number
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function assertSpreadAssetBarrier(params: {
  expected: number;
  spreads: SpreadResource[];
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  retryDelaysMs?: number[];
}) {
  const expected = Math.max(0, Math.trunc(params.expected));
  const byIndex = new Map<number, string>();
  for (const spread of params.spreads) {
    const i = Math.max(0, Math.trunc(Number(spread?.i)));
    const url = String(spread?.url ?? "").trim();
    if (!i || !url) continue;
    byIndex.set(i, url);
  }
  const missingIndexes: number[] = [];
  for (let i = 1; i <= expected; i += 1) {
    if (!byIndex.get(i)) missingIndexes.push(i);
  }
  if (missingIndexes.length > 0) {
    const err = new Error(
      `FAIL_ASSET_NOT_READY: missing spread checkpoints for indexes [${missingIndexes.join(",")}]`
    ) as Error & { code?: string; missing?: number[] };
    err.code = "FAIL_ASSET_NOT_READY";
    err.missing = missingIndexes;
    throw err;
  }

  const fetchImpl = params.fetchImpl ?? ((input: string, init?: RequestInit) => fetch(input, init));
  const timeoutMs =
    typeof params.timeoutMs === "number" && Number.isFinite(params.timeoutMs)
      ? Math.max(100, Math.trunc(params.timeoutMs))
      : BARRIER_TIMEOUT_MS;
  const retryDelaysMs =
    Array.isArray(params.retryDelaysMs) && params.retryDelaysMs.length > 0
      ? params.retryDelaysMs
      : BARRIER_DELAYS_MS;
  const unavailable: number[] = [];
  for (let i = 1; i <= expected; i += 1) {
    const url = byIndex.get(i);
    if (!url) {
      unavailable.push(i);
      continue;
    }
    let ok = false;
    for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
      ok = await (async () => {
        try {
          const head = await fetchWithTimeout(fetchImpl, url, { method: "HEAD" }, timeoutMs);
          if (head.ok) return true;
          if (head.status !== 405 && head.status !== 501) return false;
          const get = await fetchWithTimeout(fetchImpl, url, { method: "GET" }, timeoutMs);
          return get.ok;
        } catch {
          return false;
        }
      })();
      if (ok) break;
      if (attempt < retryDelaysMs.length) {
        await sleep(retryDelaysMs[attempt]);
      }
    }
    if (!ok) unavailable.push(i);
  }
  if (unavailable.length > 0) {
    const err = new Error(
      `FAIL_ASSET_NOT_READY: unreachable spread assets for indexes [${unavailable.join(",")}]`
    ) as Error & { code?: string; missing?: number[] };
    err.code = "FAIL_ASSET_NOT_READY";
    err.missing = unavailable;
    throw err;
  }
}
