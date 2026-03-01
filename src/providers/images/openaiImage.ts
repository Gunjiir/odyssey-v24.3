import { env } from "../../infra/env.js";
import { computeBackoffMs, parseRetryAfterMs, sleep } from "../../infra/retryHttp.js";
import { withGlobalLimit } from "../../infra/globalLimiter.js";
import { deterministicSeed } from "../mocks/simSeed.js";
import type { ImageGenerateParams, ImageGenerateResult, ImageProvider } from "./types.js";

type OpenAIImageConfig = {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  model?: string;
  quality?: string;
};

function sanitizeOpenAIImagePrompt(rawPrompt: string): { prompt: string; replacements: string[] } {
  let prompt = String(rawPrompt ?? "");
  const replacements: string[] = [];
  const rules: Array<{ pattern: RegExp; replacement: string; label: string }> = [
    {
      pattern: /\bpikachu\b/gi,
      replacement: "doudou jaune",
      label: "pikachu"
    },
    {
      pattern: /\bpokemon\b/gi,
      replacement: "creature imaginaire",
      label: "pokemon"
    }
  ];
  for (const rule of rules) {
    if (rule.pattern.test(prompt)) {
      prompt = prompt.replace(rule.pattern, rule.replacement);
      replacements.push(rule.label);
    }
  }
  return { prompt, replacements };
}

export class OpenAIImageProvider implements ImageProvider {
  private apiKey: string;
  private baseUrl: string;
  private timeoutMs: number;
  private model: string;
  private quality?: string;

  constructor(config: OpenAIImageConfig) {
    this.apiKey = config.apiKey ?? "";
    this.baseUrl = config.baseUrl ?? "https://api.openai.com";
    this.timeoutMs = config.timeoutMs ?? 60000;
    this.model = config.model ?? "gpt-image-1";
    this.quality = config.quality;
  }

  async generateImage(params: ImageGenerateParams): Promise<ImageGenerateResult> {
    if (env.ODYSSEY_SIM_MODE || env.AI_SIM_MODE) {
      const seed = params.seed ?? deterministicSeed(env.ODYSSEY_SIM_SEED, "openai_image", 0);
      return {
        url: `mock://image/openai/${seed}`,
        provider: "openai_image",
        meta: params.meta ?? {}
      };
    }
    const width = params.width ?? 1024;
    const height = params.height ?? 1024;
    if (params.seed !== undefined) {
      const spreadRaw =
        params.meta && typeof params.meta === "object" ? (params.meta as Record<string, unknown>).pageIndex : undefined;
      const spread =
        typeof spreadRaw === "number" && Number.isFinite(spreadRaw) ? Math.max(1, Math.trunc(spreadRaw) + 1) : undefined;
      console.warn(
        JSON.stringify({
          event: "IMAGE_SEED_UNSUPPORTED",
          provider: "openai",
          model: this.model,
          ...(typeof spread === "number" ? { spread } : {})
        })
      );
    }
    const sanitized = sanitizeOpenAIImagePrompt(params.prompt);
    if (sanitized.replacements.length) {
      console.warn(
        JSON.stringify({
          event: "openai_image_prompt_sanitized",
          replacements: sanitized.replacements,
          replacementCount: sanitized.replacements.length
        })
      );
    }
    const body = {
      model: this.model,
      prompt: sanitized.prompt,
      size: `${width}x${height}`,
      ...(this.quality ? { quality: this.quality } : {})
    };

    const maxAttempts = 3;
    let lastError: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const result = await withGlobalLimit(
          {
            key: "lim:openai:image",
            maxInFlight: env.PROVIDER_MAX_INFLIGHT,
            ttlMs: env.PROVIDER_INFLIGHT_TTL_MS
          },
          async () => {
            const res = await fetch(`${this.baseUrl}/v1/images/generations`, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                authorization: `Bearer ${this.apiKey}`
              },
              body: JSON.stringify(body),
              signal: controller.signal
            });
            if (!res.ok) {
              let apiMessage: string | undefined;
              let apiType: string | undefined;
              let apiCode: string | undefined;
              let apiParam: string | undefined;
              let responseText: string | undefined;
              try {
                responseText = await res.text();
                if (responseText) {
                  const parsed = JSON.parse(responseText) as any;
                  apiMessage =
                    typeof parsed?.error?.message === "string" ? parsed.error.message : undefined;
                  apiType = typeof parsed?.error?.type === "string" ? parsed.error.type : undefined;
                  apiCode = typeof parsed?.error?.code === "string" ? parsed.error.code : undefined;
                  apiParam = typeof parsed?.error?.param === "string" ? parsed.error.param : undefined;
                }
              } catch {
                // Ignore parse errors; we still expose status/request id.
              }
              const retryAfterMs = parseRetryAfterMs(res.headers);
              const requestId =
                res.headers.get("x-request-id") ?? res.headers.get("request-id") ?? undefined;
              const error = new Error(`OPENAI_${res.status}`) as Error & {
                status?: number;
                code?: string;
                requestId?: string;
                retryAfterMs?: number;
                openaiType?: string;
                openaiCode?: string;
                openaiParam?: string;
                responseText?: string;
              };
              if (apiMessage) {
                error.message = `OPENAI_${res.status}: ${apiMessage}`;
              }
              error.status = res.status;
              error.code =
                res.status === 429
                  ? "OPENAI_429"
                  : res.status >= 500
                  ? "OPENAI_5XX"
                  : "OPENAI_4XX";
              if (requestId) error.requestId = requestId;
              if (typeof retryAfterMs === "number") error.retryAfterMs = retryAfterMs;
              if (apiType) error.openaiType = apiType;
              if (apiCode) error.openaiCode = apiCode;
              if (apiParam) error.openaiParam = apiParam;
              if (responseText) error.responseText = responseText.slice(0, 1000);
              console.error(
                JSON.stringify({
                  event: "openai_image_http_error",
                  status: res.status,
                  requestId,
                  retryAfterMs,
                  openaiType: apiType,
                  openaiCode: apiCode,
                  openaiParam: apiParam,
                  message: apiMessage
                })
              );
              throw error;
            }
            const json = (await res.json()) as any;
            const url = json?.data?.[0]?.url;
            if (url && typeof url === "string") {
              return { url, provider: "openai_image", meta: params.meta ?? {} };
            }
            const b64 = json?.data?.[0]?.b64_json;
            if (b64 && typeof b64 === "string") {
              return {
                url: `data:image/png;base64,${b64}`,
                provider: "openai_image",
                meta: params.meta ?? {}
              };
            }
            throw new Error("Image response missing url/b64_json");
          }
        );
        return result;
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
          err?.name === "AbortError" ||
          /timeout/i.test(String(err?.message ?? ""));
        if (err?.name === "AbortError") {
          const timeoutError = new Error("IMG_PROVIDER_TIMEOUT") as Error & { code?: string };
          timeoutError.code = "ETIMEDOUT";
          lastError = timeoutError;
        }
        if (!retryable || attempt >= maxAttempts - 1) {
          throw lastError;
        }
        const retryAfterMs = (err as any)?.retryAfterMs;
        const waitMs =
          status === 429 && typeof retryAfterMs === "number"
            ? retryAfterMs
            : computeBackoffMs(
                attempt,
                status === 429 ? 1500 : 1000,
                status === 429 ? 20000 : 15000
              );
        await sleep(waitMs);
      } finally {
        clearTimeout(timeout);
      }
    }
    throw lastError ?? new Error("Image request failed");
  }
}
