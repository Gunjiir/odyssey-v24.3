type SafeError = {
  name?: string;
  code?: string | number;
  status?: number;
  message?: string;
};

export function safeError(err: unknown, opts?: { includeMessage?: boolean }): SafeError {
  if (!err || typeof err !== "object") {
    return opts?.includeMessage ? { message: String(err) } : {};
  }
  const anyErr = err as {
    name?: string;
    code?: string | number;
    status?: number;
    message?: string;
  };
  const safe: SafeError = {
    name: anyErr.name,
    code: anyErr.code,
    status: anyErr.status
  };
  if (opts?.includeMessage) {
    safe.message = typeof anyErr.message === "string" ? anyErr.message : undefined;
  }
  return safe;
}
