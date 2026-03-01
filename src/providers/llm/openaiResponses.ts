import { withProviderGovernor } from "../../services/providerGovernor.js";
import { computeBackoffMs, parseRetryAfterMs, sleep } from "../../infra/retryHttp.js";
import { withGlobalLimit } from "../../infra/globalLimiter.js";
import { env } from "../../infra/env.js";

type GenerateJsonWithSchemaParams = {
  apiKey: string;
  baseUrl: string;
  model: string;
  temperature: number;
  timeoutMs?: number;
  retryAttempts?: number;
  system: string;
  user: string;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
};

function findRefusal(payload: any): string | null {
  if (!payload || typeof payload !== "object") return null;
  if (typeof (payload as any).refusal === "string") return (payload as any).refusal;
  const output = Array.isArray((payload as any)?.output) ? (payload as any).output : [];
  for (const item of output) {
    if (item?.type === "refusal" && typeof item?.refusal === "string") return item.refusal;
    const content = Array.isArray(item?.content) ? item.content : [];
    for (const chunk of content) {
      if (chunk?.type === "refusal" && typeof chunk?.refusal === "string") return chunk.refusal;
    }
  }
  return null;
}

function extractJson(payload: any): unknown | null {
  if (payload?.output_parsed !== undefined && payload?.output_parsed !== null) {
    return payload.output_parsed;
  }
  const output = Array.isArray(payload?.output) ? payload.output : [];
  for (const item of output) {
    const content = Array.isArray(item?.content) ? item.content : [];
    for (const chunk of content) {
      if (chunk?.type === "json_schema" && chunk?.json) return chunk.json;
      if (chunk?.type === "json" && chunk?.json) return chunk.json;
      if (chunk?.type === "output_text" && typeof chunk?.text === "string") return chunk.text;
      if (chunk?.type === "text" && typeof chunk?.text === "string") return chunk.text;
    }
  }
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) return payload.output_text;
  return null;
}

export async function generateJsonWithSchema(params: GenerateJsonWithSchemaParams): Promise<unknown> {
  const maxAttempts =
    Number.isFinite(params.retryAttempts) && Number(params.retryAttempts) > 0
      ? Math.max(1, Math.trunc(Number(params.retryAttempts)))
      : 3;
  const requestTimeoutMs =
    Number.isFinite(params.timeoutMs) && Number(params.timeoutMs) > 0
      ? Math.trunc(Number(params.timeoutMs))
      : env.LLM_TIMEOUT_MS;
  let lastError: unknown;
  const json = await (async () => {
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        return await withProviderGovernor({
          provider: "llm:openai",
          attempts: 1,
          fn: async () =>
            withGlobalLimit(
              {
                key: "lim:openai:text",
                maxInFlight: env.PROVIDER_MAX_INFLIGHT,
                ttlMs: env.PROVIDER_INFLIGHT_TTL_MS
              },
              async () => {
                const controller = new AbortController();
                const timeoutHandle = setTimeout(() => controller.abort(), requestTimeoutMs);
                let res: Response;
                try {
                  res = await fetch(`${params.baseUrl}/v1/responses`, {
                    method: "POST",
                    headers: {
                      "content-type": "application/json",
                      authorization: `Bearer ${params.apiKey}`
                    },
                    signal: controller.signal,
                    body: JSON.stringify({
                      model: params.model,
                      input: [
                        { role: "system", content: [{ type: "text", text: params.system }] },
                        { role: "user", content: [{ type: "text", text: params.user }] }
                      ],
                      temperature: params.temperature,
                      text: {
                        format: {
                          type: "json_schema",
                          name: params.schemaName,
                          strict: true,
                          schema: params.jsonSchema
                        }
                      }
                    })
                  });
                } catch (err: any) {
                  if (err?.name === "AbortError") {
                    const timeoutErr = new Error("OPENAI_TIMEOUT") as Error & {
                      status?: number;
                      code?: string;
                    };
                    timeoutErr.status = 408;
                    timeoutErr.code = "ETIMEDOUT";
                    throw timeoutErr;
                  }
                  throw err;
                } finally {
                  clearTimeout(timeoutHandle);
                }
                if (!res.ok) {
                  const retryAfterMs = parseRetryAfterMs(res.headers);
                  const requestId =
                    res.headers.get("x-request-id") ?? res.headers.get("request-id") ?? undefined;
                  const error = new Error(`OPENAI_${res.status}`) as Error & {
                    status?: number;
                    code?: string;
                    requestId?: string;
                    retryAfterMs?: number;
                  };
                  error.status = res.status;
                  error.code =
                    res.status === 429
                      ? "OPENAI_429"
                      : res.status >= 500
                      ? "OPENAI_5XX"
                      : "OPENAI_4XX";
                  if (requestId) error.requestId = requestId;
                  if (typeof retryAfterMs === "number") error.retryAfterMs = retryAfterMs;
                  throw error;
                }
                return res.json();
              }
            )
        });
      } catch (err: any) {
        lastError = err;
        const status = err?.status;
        const retryable =
          status === 429 ||
          status === 500 ||
          status === 502 ||
          status === 503 ||
          status === 504 ||
          err?.code === "ETIMEDOUT" ||
          err?.code === "ECONNRESET" ||
          err?.code === "ECONNREFUSED" ||
          err?.code === "EAI_AGAIN" ||
          /timeout/i.test(String(err?.message ?? ""));
        if (!retryable || attempt >= maxAttempts - 1) {
          throw err;
        }
        const retryAfterMs = err?.retryAfterMs;
        const waitMs =
          status === 429 && typeof retryAfterMs === "number"
            ? retryAfterMs
            : computeBackoffMs(
                attempt,
                status === 429 ? 1500 : 1000,
                status === 429 ? 20000 : 15000
              );
        await sleep(waitMs);
      }
    }
    throw lastError ?? new Error("OpenAI responses failed");
  })();
  const refusal = findRefusal(json);
  if (refusal) {
    const err = new Error("LLM_REFUSAL") as Error & { code?: string };
    err.code = "LLM_REFUSAL";
    throw err;
  }
  const raw = extractJson(json);
  if (!raw) throw new Error("Structured output missing JSON");
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw.trim());
    } catch {
      throw new Error("Structured output missing JSON");
    }
  }
  return raw;
}
