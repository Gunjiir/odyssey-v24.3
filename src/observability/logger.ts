type LogLevel = "info" | "warn" | "error";

const REDACT_KEYS = [/token/i, /secret/i, /authorization/i, /cookie/i, /email/i, /prompt/i, /url/i];

function redactValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return "[redacted]";
  return "[redacted]";
}

function redactObject(input: Record<string, unknown>) {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (REDACT_KEYS.some((pattern) => pattern.test(key))) {
      output[key] = redactValue(value);
      continue;
    }
    output[key] = value;
  }
  return output;
}

export function log(
  level: LogLevel,
  event: string,
  data?: Record<string, unknown>,
  requestId?: string
) {
  const payload = {
    level,
    event,
    ...(data ? redactObject(data) : {}),
    ...(requestId ? { requestId } : {})
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
    return;
  }
  if (level === "warn") {
    console.warn(line);
    return;
  }
  console.log(line);
}

export const logInfo = (event: string, data?: Record<string, unknown>, requestId?: string) =>
  log("info", event, data, requestId);
export const logWarn = (event: string, data?: Record<string, unknown>, requestId?: string) =>
  log("warn", event, data, requestId);
export const logError = (event: string, data?: Record<string, unknown>, requestId?: string) =>
  log("error", event, data, requestId);
