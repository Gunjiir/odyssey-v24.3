import { ImageGenerateParams, ImageGenerateResult, ImageProvider } from "./types.js";
import {
  DEFAULT_REPLICATE_IPADAPTER_MAPPING,
  ReplicateMapping
} from "./replicateMapping.js";

type ReplicateConfig = {
  apiToken: string;
  model: string;
  mapping?: Partial<ReplicateMapping>;
  timeoutMs?: number;
};

type ReplicatePrediction = {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled";
  output?: string | string[];
  error?: string;
  urls?: { get?: string };
};

function pickFirstUrl(output?: string | string[]): string | null {
  if (!output) return null;
  if (typeof output === "string") return output;
  if (Array.isArray(output) && output.length > 0 && typeof output[0] === "string") {
    return output[0];
  }
  return null;
}

function resolveMapping(mapping?: Partial<ReplicateMapping>): ReplicateMapping {
  return { ...DEFAULT_REPLICATE_IPADAPTER_MAPPING, ...(mapping ?? {}) };
}

function isModelSlug(model: string): boolean {
  return model.includes("/");
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ReplicateImageProvider implements ImageProvider {
  private apiToken: string;
  private model: string;
  private mapping: ReplicateMapping;
  private timeoutMs: number;

  constructor(config: ReplicateConfig) {
    this.apiToken = config.apiToken;
    this.model = config.model;
    this.mapping = resolveMapping(config.mapping);
    this.timeoutMs = config.timeoutMs ?? 120000;
  }

  async generateImage(params: ImageGenerateParams): Promise<ImageGenerateResult> {
    const input: Record<string, unknown> = {
      [this.mapping.promptKey]: params.prompt
    };

    if (params.negativePrompt) input[this.mapping.negativeKey] = params.negativePrompt;
    if (params.seed !== undefined) input[this.mapping.seedKey] = params.seed;
    if (params.width !== undefined) input[this.mapping.widthKey] = params.width;
    if (params.height !== undefined) input[this.mapping.heightKey] = params.height;
    if (params.steps !== undefined) input[this.mapping.stepsKey] = params.steps;
    if (params.guidanceScale !== undefined) input[this.mapping.guidanceKey] = params.guidanceScale;
    if (params.references?.length) {
      const preferred =
        params.references.find((ref) => ref.type === "child_ref" || ref.type === "hero_master") ??
        params.references[0];
      const refUrl = preferred?.url;
      if (refUrl) input[this.mapping.referenceImageKey] = refUrl;
      if (params.referenceStrength !== undefined) {
        input[this.mapping.referenceStrengthKey] = params.referenceStrength;
      }
    }

    const body: Record<string, unknown> = { input };
    if (isModelSlug(this.model)) {
      body.model = this.model;
    } else {
      body.version = this.model;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch("https://api.replicate.com/v1/predictions", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Token ${this.apiToken}`
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Replicate request failed: ${res.status} ${text}`);
      }
      const prediction = (await res.json()) as ReplicatePrediction;
      let current = prediction;
      const startedAt = Date.now();
      while (current.status === "starting" || current.status === "processing") {
        if (Date.now() - startedAt > this.timeoutMs) {
          throw new Error("Replicate prediction timeout");
        }
        const pollUrl = current.urls?.get;
        if (!pollUrl) {
          break;
        }
        await sleep(1500);
        const pollRes = await fetch(pollUrl, {
          headers: { authorization: `Token ${this.apiToken}` }
        });
        if (!pollRes.ok) {
          const text = await pollRes.text();
          throw new Error(`Replicate poll failed: ${pollRes.status} ${text}`);
        }
        current = (await pollRes.json()) as ReplicatePrediction;
      }
      if (current.status !== "succeeded") {
        throw new Error(current.error ?? `Replicate status ${current.status}`);
      }
      const url = pickFirstUrl(current.output);
      if (!url) {
        throw new Error("Replicate output missing image url");
      }
      return {
        url,
        provider: "sd_replicate",
        meta: params.meta ?? {}
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
