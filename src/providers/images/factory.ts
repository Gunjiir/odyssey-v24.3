import { ImageGenerateParams, ImageGenerateResult, ImageProvider } from "./types.js";
import { ReplicateImageProvider } from "./replicate.js";
import { HFImageProvider } from "./hf.js";
import { DEFAULT_REPLICATE_IPADAPTER_MAPPING } from "./replicateMapping.js";
import { OpenAIImageProvider } from "./openaiImage.js";

type ImageProviderConfig = {
  provider: "mock" | "dalle" | "openai_image" | "sd_replicate" | "sd_hf";
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  mappingJson?: string;
  replicateModel?: string;
  hfEndpoint?: string;
  hfToken?: string;
  openaiImageModel?: string;
  openaiImageQuality?: string;
};

class MockImageProvider implements ImageProvider {
  async generateImage(params: ImageGenerateParams): Promise<ImageGenerateResult> {
    const seed = params.seed ?? Date.now();
    return {
      url: `mock://image/${seed}`,
      provider: "mock",
      meta: params.meta ?? {}
    };
  }
}

export function createImageProvider(config: ImageProviderConfig): ImageProvider {
  if (config.provider === "dalle" || config.provider === "openai_image") {
    if (!config.apiKey) {
      throw new Error("OPENAI_API_KEY is required when IMAGE_PROVIDER=openai_image");
    }
    return new OpenAIImageProvider({
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      timeoutMs: config.timeoutMs,
      model: config.openaiImageModel,
      quality: config.openaiImageQuality
    });
  }
  if (config.provider === "sd_replicate" || config.provider === "sd_hf") {
    if (config.provider === "sd_replicate") {
      const apiToken = config.apiKey ?? "";
      if (!apiToken) {
        throw new Error("REPLICATE_API_TOKEN is required when IMAGE_PROVIDER=sd_replicate");
      }
      if (!config.replicateModel) {
        throw new Error("REPLICATE_MODEL is required when IMAGE_PROVIDER=sd_replicate");
      }
      let mapping = DEFAULT_REPLICATE_IPADAPTER_MAPPING;
      if (config.mappingJson) {
        try {
          const override = JSON.parse(config.mappingJson) as Partial<typeof mapping>;
          mapping = { ...mapping, ...override };
        } catch {
          throw new Error("IMAGE_PROVIDER_MAPPING_JSON must be valid JSON");
        }
      }
      return new ReplicateImageProvider({
        apiToken,
        model: config.replicateModel,
        mapping,
        timeoutMs: config.timeoutMs
      });
    }
    if (config.provider === "sd_hf") {
      const endpoint = config.hfEndpoint ?? "";
      const token = config.hfToken ?? "";
      if (!endpoint || !token) {
        throw new Error("HF_ENDPOINT and HF_API_TOKEN are required when IMAGE_PROVIDER=sd_hf");
      }
      return new HFImageProvider({
        endpoint,
        apiToken: token,
        timeoutMs: config.timeoutMs
      });
    }
  }
  return new MockImageProvider();
}
