import {
  DEFAULT_REPLICATE_IPADAPTER_MAPPING,
  type ReplicateMapping
} from "../images/replicateMapping.js";
import type { ImageGenInput, ImageGenResult, ImageGenerator } from "./imageGenerator.js";
import { withGlobalLimit } from "../../infra/globalLimiter.js";
import { env } from "../../infra/env.js";

type ReplicatePrediction = {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output?: string | string[];
  error?: string;
  urls?: { get?: string };
};

type ReplicateModelInfo = {
  latest_version?: { id?: string | null } | null;
};

type ReplicateImageGeneratorConfig = {
  apiToken: string;
  baseModel: string;
  referenceModel: string;
  referenceDeployment?: string;
  timeoutMs?: number;
  mapping?: Partial<ReplicateMapping>;
};

function nowMs() {
  return Date.now();
}

function pickFirstUrl(output?: string | string[]): string | null {
  if (!output) return null;
  if (typeof output === "string") return output;
  if (Array.isArray(output) && typeof output[0] === "string") return output[0];
  return null;
}

function normalizeModel(model: string) {
  const value = model.trim();
  if (!value) return null;
  if (value.includes("/")) return { model: value };
  return { version: value };
}

function isTransientHttpStatus(status?: number): boolean {
  if (!status) return false;
  return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isLocalhostUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1";
  } catch {
    return false;
  }
}

function stableSeed(seed: string | number | undefined, fallbackInput: string): number {
  if (seed !== undefined) {
    if (typeof seed === "number") return Number.isFinite(seed) ? seed : 1;
    const parsed = Number(seed);
    if (Number.isFinite(parsed)) return parsed;
  }
  let hash = 0;
  for (let i = 0; i < fallbackInput.length; i += 1) {
    hash = (hash * 31 + fallbackInput.charCodeAt(i)) >>> 0;
  }
  return hash % 1000000000;
}

function parseDeploymentSlug(value: string | undefined | null):
  | { owner: string; name: string; slug: string }
  | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const normalized = raw.replace(/^deployment:/i, "").trim();
  const [owner, name, ...rest] = normalized.split("/").map((part) => part.trim()).filter(Boolean);
  if (!owner || !name || rest.length) return null;
  return { owner, name, slug: `${owner}/${name}` };
}

function clampReplicateReferenceDimensions(width: number, height: number): { width: number; height: number } {
  const safeWidth = Math.max(256, Math.trunc(width || 1024));
  const safeHeight = Math.max(256, Math.trunc(height || 1024));
  const maxSide = 896;
  const maxPixels = 896 * 896;
  let w = safeWidth;
  let h = safeHeight;
  const sideScale = Math.min(1, maxSide / Math.max(w, h));
  w = Math.max(256, Math.round(w * sideScale));
  h = Math.max(256, Math.round(h * sideScale));
  const pixelScale = Math.min(1, Math.sqrt(maxPixels / Math.max(1, w * h)));
  w = Math.max(256, Math.round(w * pixelScale));
  h = Math.max(256, Math.round(h * pixelScale));
  // keep dimensions friendly to SDXL runtimes
  w = Math.max(256, Math.round(w / 64) * 64);
  h = Math.max(256, Math.round(h / 64) * 64);
  return { width: w, height: h };
}

export class ReplicateImageGenerator implements ImageGenerator {
  name = "replicate";
  private readonly apiToken: string;
  private readonly baseModel: string;
  private readonly referenceModel: string;
  private readonly referenceDeployment: { owner: string; name: string; slug: string } | null;
  private readonly timeoutMs: number;
  private readonly mapping: ReplicateMapping;
  private readonly modelVersionCache = new Map<string, string>();

  constructor(config: ReplicateImageGeneratorConfig) {
    this.apiToken = config.apiToken;
    this.baseModel = config.baseModel;
    this.referenceModel = config.referenceModel;
    this.referenceDeployment = parseDeploymentSlug(config.referenceDeployment);
    this.timeoutMs = config.timeoutMs ?? 120000;
    this.mapping = { ...DEFAULT_REPLICATE_IPADAPTER_MAPPING, ...(config.mapping ?? {}) };
  }

  async generate(input: ImageGenInput): Promise<ImageGenResult> {
    if (!this.apiToken) {
      throw new Error("IMG_PROVIDER_BAD_INPUT: missing REPLICATE_API_TOKEN");
    }
    const childRef = input.references?.childFaceUrls?.[0];
    const useReferenceMode = Boolean(childRef);
    const targetModel = useReferenceMode ? this.referenceModel : this.baseModel;
    const normalizedModel = normalizeModel(targetModel);
    if (!normalizedModel) {
      throw new Error("IMG_PROVIDER_BAD_INPUT: missing replicate model");
    }

    const modelLabel = useReferenceMode ? "reference" : "base";
    const startedAt = nowMs();
    const maxAttempts = 3;
    let attempt = 0;
    let lastError: unknown;

    while (attempt < maxAttempts) {
      attempt += 1;
      try {
        const output = await withGlobalLimit(
          {
            key: "lim:replicate:image",
            maxInFlight: env.PROVIDER_MAX_INFLIGHT,
            ttlMs: env.PROVIDER_INFLIGHT_TTL_MS
          },
          () =>
            this.runPrediction({
              input,
              normalizedModel,
              childRef,
              useReferenceMode
            })
        );
        const durationMs = nowMs() - startedAt;
        console.log(
          JSON.stringify({
            event: "image_provider_done",
            provider: this.name,
            orderId: input.orderId,
            pageIndex: input.pageIndex,
            model: modelLabel,
            durationMs,
            attempt
          })
        );
        return output;
      } catch (err: any) {
        lastError = err;
        const status = typeof err?.status === "number" ? err.status : undefined;
        const transient = isTransientHttpStatus(status) || /timeout|rate limit/i.test(String(err?.message ?? ""));
        if (!transient || attempt >= maxAttempts) break;
        const delayMs = 500 * 2 ** (attempt - 1);
        await sleep(delayMs);
      }
    }

    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  }

  private async runPrediction(params: {
    input: ImageGenInput;
    normalizedModel: { model?: string; version?: string };
    childRef?: string;
    useReferenceMode: boolean;
  }): Promise<ImageGenResult> {
    const { input, normalizedModel, childRef, useReferenceMode } = params;

    const promptInput: Record<string, unknown> = {};
    const setIfMapped = (key: string | undefined, value: unknown) => {
      const safe = typeof key === "string" ? key.trim() : "";
      if (!safe) return;
      if (value === undefined || value === null) return;
      promptInput[safe] = value;
    };

    const useDeploymentReference = Boolean(useReferenceMode && this.referenceDeployment);
    const replicateDims = useReferenceMode
      ? clampReplicateReferenceDimensions(input.width, input.height)
      : { width: input.width, height: input.height };
    const replicateSteps = useReferenceMode
      ? Math.max(12, Math.min(28, Math.trunc(input.steps ?? 28)))
      : input.steps;
    const replicateSeed = stableSeed(input.seed, `${input.orderId}:${input.pageIndex}`);

    if (useReferenceMode && childRef) {
      const referenceInput = await this.resolveReferenceInput(childRef);
      if (useDeploymentReference) {
        // Match the custom deployment contract exactly.
        promptInput.image = referenceInput;
        if (typeof input.prompt === "string") promptInput.prompt = input.prompt;
        if (typeof input.negativePrompt === "string" && input.negativePrompt.trim()) {
          promptInput.negative_prompt = input.negativePrompt;
        }
        promptInput.scale = Math.max(0, Math.min(1, Number(input.referenceStrength ?? 0.6)));
        promptInput.num_outputs = Math.max(1, Math.min(4, Math.trunc(input.outputCount ?? 1)));
        promptInput.num_inference_steps = Math.max(12, Math.min(28, Math.trunc(replicateSteps ?? 24)));
        promptInput.seed = replicateSeed;
      } else {
        setIfMapped(this.mapping.promptKey, input.prompt);
        setIfMapped(this.mapping.seedKey, replicateSeed);
        setIfMapped(this.mapping.widthKey, replicateDims.width);
        setIfMapped(this.mapping.heightKey, replicateDims.height);
        setIfMapped(this.mapping.negativeKey, input.negativePrompt);
        setIfMapped(this.mapping.stepsKey, replicateSteps);
        setIfMapped(this.mapping.guidanceKey, input.guidanceScale);
        setIfMapped(this.mapping.referenceImageKey, referenceInput);
        setIfMapped(this.mapping.referenceStrengthKey, input.referenceStrength ?? 0.7);
      }
    } else {
      setIfMapped(this.mapping.promptKey, input.prompt);
      setIfMapped(this.mapping.seedKey, replicateSeed);
      setIfMapped(this.mapping.widthKey, replicateDims.width);
      setIfMapped(this.mapping.heightKey, replicateDims.height);
      setIfMapped(this.mapping.negativeKey, input.negativePrompt);
      setIfMapped(this.mapping.stepsKey, replicateSteps);
      setIfMapped(this.mapping.guidanceKey, input.guidanceScale);
    }

    let requestUrl = "https://api.replicate.com/v1/predictions";
    let body: Record<string, unknown>;
    if (useDeploymentReference && this.referenceDeployment) {
      requestUrl = `https://api.replicate.com/v1/deployments/${encodeURIComponent(
        this.referenceDeployment.owner
      )}/${encodeURIComponent(this.referenceDeployment.name)}/predictions`;
      body = { input: promptInput };
    } else {
      // `/v1/models/{owner}/{name}/predictions` returns 404 for some legacy/public models
      // (e.g. `stability-ai/sdxl`). We call `/v1/predictions` and normalize slugs to
      // `latest_version.id` for compatibility with runtimes that only accept `version`.
      const predictionTarget = await this.resolvePredictionTarget(normalizedModel);
      body = { ...predictionTarget, input: promptInput };
    }
    console.log("CALLING_REPLICATE_IDENTITY order=", input.orderId);
    if (useReferenceMode) {
      console.log(
        JSON.stringify({
          event: "replicate_identity_safe_mode",
          orderId: input.orderId,
          pageIndex: input.pageIndex,
          width: replicateDims.width,
          height: replicateDims.height,
          steps: replicateSteps,
          deployment: useDeploymentReference ? this.referenceDeployment?.slug ?? null : null
        })
      );
    }
    const prediction = await this.fetchJson<ReplicatePrediction>(requestUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Token ${this.apiToken}`
      },
      body: JSON.stringify(body),
      timeoutMs: this.timeoutMs
    });

    let current = prediction;
    const pollStartedAt = nowMs();
    while (current.status === "starting" || current.status === "processing") {
      if (nowMs() - pollStartedAt > this.timeoutMs) {
        throw new Error("IMG_PROVIDER_TIMEOUT: replicate prediction timeout");
      }
      const pollUrl = current.urls?.get;
      if (!pollUrl) {
        throw new Error("IMG_PROVIDER_BAD_INPUT: replicate missing poll URL");
      }
      await sleep(1200);
      current = await this.fetchJson<ReplicatePrediction>(pollUrl, {
        method: "GET",
        headers: { authorization: `Token ${this.apiToken}` },
        timeoutMs: this.timeoutMs
      });
    }

    if (current.status !== "succeeded") {
      const message = current.error ?? `replicate status ${current.status}`;
      if (/rate/i.test(message)) throw new Error(`IMG_PROVIDER_RATE_LIMIT: ${message}`);
      throw new Error(`IMG_PROVIDER_BAD_INPUT: ${message}`);
    }
    const imageUrl = pickFirstUrl(current.output);
    if (!imageUrl) {
      throw new Error("IMG_PROVIDER_BAD_INPUT: replicate output missing URL");
    }
    console.log("REPLICATE_IDENTITY_OK order=", input.orderId);

    return {
      imageUrl,
      provider: this.name,
      providerMeta: {
        predictionId: current.id,
        mode: useReferenceMode ? "reference" : "no_reference"
      }
    };
  }

  private async fetchJson<T>(
    url: string,
    params: {
      method: "GET" | "POST";
      headers: Record<string, string>;
      body?: string;
      timeoutMs: number;
    }
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), params.timeoutMs);
    try {
      const response = await fetch(url, {
        method: params.method,
        headers: params.headers,
        body: params.body,
        signal: controller.signal
      });
      if (!response.ok) {
        const text = await response.text();
        const error = new Error(`Replicate HTTP ${response.status}: ${text}`) as Error & {
          status?: number;
        };
        error.status = response.status;
        throw error;
      }
      return (await response.json()) as T;
    } catch (err: any) {
      if (err?.name === "AbortError") {
        throw new Error("IMG_PROVIDER_TIMEOUT: request aborted by timeout");
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async resolvePredictionTarget(normalizedModel: {
    model?: string;
    version?: string;
  }): Promise<{ version: string }> {
    if (normalizedModel.version) {
      return { version: normalizedModel.version };
    }
    const slug = normalizedModel.model?.trim();
    if (!slug) {
      throw new Error("IMG_PROVIDER_BAD_INPUT: missing replicate model");
    }
    const cached = this.modelVersionCache.get(slug);
    if (cached) return { version: cached };
    const url = `https://api.replicate.com/v1/models/${slug
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/")}`;
    const info = await this.fetchJson<ReplicateModelInfo>(url, {
      method: "GET",
      headers: { authorization: `Token ${this.apiToken}` },
      timeoutMs: this.timeoutMs
    });
    const versionId = info?.latest_version?.id?.trim();
    if (!versionId) {
      throw new Error(`IMG_PROVIDER_BAD_INPUT: replicate model has no latest_version (${slug})`);
    }
    this.modelVersionCache.set(slug, versionId);
    return { version: versionId };
  }

  private async resolveReferenceInput(referenceUrl: string): Promise<string> {
    if (!isLocalhostUrl(referenceUrl)) return referenceUrl;
    const response = await fetch(referenceUrl);
    if (!response.ok) {
      throw new Error(`IMG_PROVIDER_BAD_INPUT: cannot fetch local reference (${response.status})`);
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    const contentType =
      response.headers.get("content-type")?.trim() || "application/octet-stream";
    return `data:${contentType};base64,${bytes.toString("base64")}`;
  }
}
