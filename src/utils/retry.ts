type RetryOptions = {
  attempts?: number;
  delayMs?: number;
  backoff?: number;
  timeoutMs?: number;
  retryOn?: (error: unknown) => boolean;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 3);
  const baseDelay = Math.max(0, options.delayMs ?? 1000);
  const backoff = Math.max(1, options.backoff ?? 2);
  const timeoutMs = options.timeoutMs ?? 0;
  const retryOn = typeof options.retryOn === "function" ? options.retryOn : () => true;
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      if (timeoutMs > 0) {
        return await Promise.race([
          fn(),
          new Promise<T>((_, reject) =>
            setTimeout(() => reject(new Error("timeout")), timeoutMs)
          )
        ]);
      }
      return await fn();
    } catch (err) {
      lastError = err;
      if (!retryOn(err)) {
        throw err;
      }
      if (attempt < attempts - 1) {
        const wait = Math.round(baseDelay * Math.pow(backoff, attempt));
        if (wait > 0) {
          await sleep(wait);
        }
      }
    }
  }
  throw lastError;
}
