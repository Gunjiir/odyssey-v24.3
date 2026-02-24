import { env } from "../../infra/env.js";
import { deterministicSeed } from "../mocks/simSeed.js";
import { createImageProvider } from "../images/factory.js";
import type { ReplicateMapping } from "../images/replicateMapping.js";
import { ReplicateImageGenerator } from "./replicateImageGenerator.js";
import { withProviderGovernor } from "../../services/providerGovernor.js";

export type ImageReferenceGroups = {
  childFaceUrls?: string[];
  comfortObjectUrls?: string[];
  parentFaceUrls?: string[];
};

export type ImageGenInput = {
  prompt: string;
  negativePrompt?: string;
  references?: ImageReferenceGroups;
  seed?: string | number;
  width: number;
  height: number;
  steps?: number;
  guidanceScale?: number;
  referenceStrength?: number;
  outputCount?: number;
  pageIndex: number;
  orderId: string;
};

export type ImageGenResult = {
  imageUrl: string;
  provider: string;
  providerMeta?: Record<string, unknown>;
};

export interface ImageGenerator {
  name: string;
  generate(input: ImageGenInput): Promise<ImageGenResult>;
}

function withGovernor(generator: ImageGenerator): ImageGenerator {
  return {
    name: generator.name,
    generate: (input: ImageGenInput) =>
      withProviderGovernor({
        provider: `image:${generator.name}`,
        fn: () => generator.generate(input),
        context: { orderId: input.orderId }
      })
  };
}

function toNumberSeed(seed?: string | number): number | undefined {
  if (seed === undefined) return undefined;
  if (typeof seed === "number") return Number.isFinite(seed) ? seed : undefined;
  const parsed = Number(seed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function flattenReferences(refs?: ImageReferenceGroups): Array<{ url: string; type: string }> {
  if (!refs) return [];
  const output: Array<{ url: string; type: string }> = [];
  for (const url of refs.childFaceUrls ?? []) output.push({ url, type: "child_ref" });
  for (const url of refs.comfortObjectUrls ?? []) output.push({ url, type: "comfort_object_ref" });
  for (const url of refs.parentFaceUrls ?? []) output.push({ url, type: "parent_ref" });
  return output;
}

class MockImageGenerator implements ImageGenerator {
  name = "mock";

  async generate(input: ImageGenInput): Promise<ImageGenResult> {
    const seed = env.ODYSSEY_SIM_MODE
      ? deterministicSeed(env.ODYSSEY_SIM_SEED, input.orderId, input.pageIndex)
      : toNumberSeed(input.seed) ?? Date.now();
    return {
      imageUrl: `mock://image/${input.orderId}/${input.pageIndex}/${seed}`,
      provider: this.name,
      providerMeta: {
        width: input.width,
        height: input.height
      }
    };
  }
}

class LegacyAdapterImageGenerator implements ImageGenerator {
  name: string;
  private provider: ReturnType<typeof createImageProvider>;

  constructor(
    providerName: "dalle" | "openai_image" | "sd_hf",
    opts: { apiKey?: string; baseUrl?: string; openaiImageModel?: string; openaiImageQuality?: string }
  ) {
    this.name = providerName;
    this.provider = createImageProvider({
      provider: providerName,
      apiKey: opts.apiKey,
      baseUrl: opts.baseUrl,
      hfEndpoint: env.HF_ENDPOINT,
      hfToken: env.HF_API_TOKEN,
      openaiImageModel: opts.openaiImageModel,
      openaiImageQuality: opts.openaiImageQuality
    });
  }

  async generate(input: ImageGenInput): Promise<ImageGenResult> {
    const result = await this.provider.generateImage({
      prompt: input.prompt,
      negativePrompt: input.negativePrompt,
      references: flattenReferences(input.references),
      seed: toNumberSeed(input.seed),
      width: input.width,
      height: input.height,
      steps: input.steps,
      guidanceScale: input.guidanceScale,
      referenceStrength: input.referenceStrength,
      meta: { orderId: input.orderId, pageIndex: input.pageIndex }
    });
    return {
      imageUrl: result.url,
      provider: result.provider,
      providerMeta: (result.meta as Record<string, unknown> | undefined) ?? {}
    };
  }
}

export function createImageGenerator(): ImageGenerator {
  const provider = env.IMAGE_PROVIDER;
  if (provider === "sd_replicate" || provider === "replicate") {
    let mapping: Partial<ReplicateMapping> | undefined;
    if (env.IMAGE_PROVIDER_MAPPING_JSON) {
      try {
        mapping = JSON.parse(env.IMAGE_PROVIDER_MAPPING_JSON) as Partial<ReplicateMapping>;
      } catch {
        throw new Error("IMAGE_PROVIDER_MAPPING_JSON must be valid JSON");
      }
    }
    return withGovernor(
      new ReplicateImageGenerator({
      apiToken: env.REPLICATE_API_TOKEN ?? "",
      baseModel: env.REPLICATE_MODEL_IMAGE_BASE ?? env.REPLICATE_MODEL ?? "",
      referenceModel: env.REPLICATE_MODEL_IMAGE_REF ?? env.REPLICATE_MODEL ?? "",
      timeoutMs: 120000,
      mapping
      })
    );
  }
  if (provider === "dalle" || provider === "openai_image") {
    return withGovernor(
      new LegacyAdapterImageGenerator(provider === "openai_image" ? "openai_image" : "dalle", {
      apiKey: env.OPENAI_API_KEY,
      baseUrl: env.OPENAI_BASE_URL,
      openaiImageModel: env.OPENAI_IMAGE_MODEL,
      openaiImageQuality: env.OPENAI_IMAGE_QUALITY
      })
    );
  }
  if (provider === "sd_hf" || provider === "hf") {
    return withGovernor(
      new LegacyAdapterImageGenerator("sd_hf", {
        apiKey: env.HF_API_TOKEN
      })
    );
  }
  return withGovernor(new MockImageGenerator());
}



