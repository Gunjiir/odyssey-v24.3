export function parseRetryAfterMs(headers: Headers | Record<string, string> | undefined | null): number | null {
  if (!headers) return null;
  const value = typeof (headers as Headers).get === "function"
    ? (headers as Headers).get("retry-after")
    : (headers as Record<string, string>)?.["retry-after"] ??
      (headers as Record<string, string>)?.["Retry-After"];
  if (!value) return null;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const asNumber = Number(trimmed);
  if (Number.isFinite(asNumber)) {
    return Math.max(0, Math.round(asNumber * 1000));
  }
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    const diff = parsedDate - Date.now();
    return diff > 0 ? diff : 0;
  }
  return null;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function computeBackoffMs(attempt: number, baseMs = 1000, capMs = 15000): number {
  const exp = baseMs * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(capMs, exp + jitter);
}
