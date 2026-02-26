import { env } from "../../infra/env.js";
import { deterministicSeed } from "../mocks/simSeed.js";
import type { ImageGenInput, ImageGenResult } from "./imageGenerator.js";
import { ReplicateImageGenerator } from "./replicateImageGenerator.js";
import { withProviderGovernor } from "../../services/providerGovernor.js";
import { OpenAIImageProvider } from "../images/openaiImage.js";
import type { ReplicateMapping } from "../images/replicateMapping.js";

export interface ImageProvider {
  name: string;
  generate(input: ImageGenInput): Promise<ImageGenResult>;
}

function parseOptionalBool(raw?: string): boolean | null {
  if (!raw || !raw.trim()) return null;
  const value = raw.trim().toLowerCase();
  if (value === "true" || value === "1" || value === "yes") return true;
  if (value === "false" || value === "0" || value === "no") return false;
  return null;
}

export function isReplicateIdentityEnabled(): boolean {
  const explicit = parseOptionalBool(process.env.IMAGE_IDENTITY_REPLICATE_ENABLED);
  if (explicit !== null) return explicit;
  if (env.NODE_ENV === "production") return true;
  return Boolean(env.REPLICATE_API_TOKEN && env.REPLICATE_API_TOKEN.trim());
}

function withGovernor(provider: ImageProvider): ImageProvider {
  return {
    name: provider.name,
    generate: (input: ImageGenInput) =>
      withProviderGovernor({
        provider: `image:${provider.name}`,
        fn: () => provider.generate(input),
        context: { orderId: input.orderId }
      })
  };
}

class MockImageProvider implements ImageProvider {
  name: string;

  constructor(name: string) {
    this.name = name;
  }

  async generate(input: ImageGenInput): Promise<ImageGenResult> {
    const seed = env.ODYSSEY_SIM_MODE
      ? deterministicSeed(env.ODYSSEY_SIM_SEED, input.orderId, input.pageIndex)
      : typeof input.seed === "number"
      ? input.seed
      : Date.now();
    return {
      imageUrl: `mock://image/${this.name}/${input.orderId}/${input.pageIndex}/${seed}`,
      provider: this.name,
      providerMeta: { width: input.width, height: input.height }
    };
  }
}

class OpenAIImageAdapter implements ImageProvider {
  name = "openai_image";
  private readonly provider: OpenAIImageProvider;

  constructor(apiKey: string, baseUrl?: string) {
    this.provider = new OpenAIImageProvider({
      apiKey,
      baseUrl,
      model: env.OPENAI_IMAGE_MODEL,
      quality: env.OPENAI_IMAGE_QUALITY,
      timeoutMs: env.LLM_TIMEOUT_MS
    });
  }

  async generate(input: ImageGenInput): Promise<ImageGenResult> {
    const result = await this.provider.generateImage({
      prompt: input.prompt,
      negativePrompt: input.negativePrompt,
      references: [],
      seed: typeof input.seed === "number" ? input.seed : undefined,
      width: input.width,
      height: input.height,
      meta: { orderId: input.orderId, pageIndex: input.pageIndex }
    });
    return {
      imageUrl: result.url,
      provider: result.provider,
      providerMeta: (result.meta as Record<string, unknown> | undefined) ?? {}
    };
  }
}

class SdxlIpAdapterProvider implements ImageProvider {
  // Canonical id expected by image pipeline guards and usage counters.
  name = "replicate";
  private readonly generator: ReplicateImageGenerator;

  constructor(
    apiToken: string,
    model: string,
    mapping?: Partial<ReplicateMapping>,
    referenceDeployment?: string
  ) {
    this.generator = new ReplicateImageGenerator({
      apiToken,
      baseModel: model,
      referenceModel: model,
      referenceDeployment,
      timeoutMs: 120000,
      mapping
    });
  }

  async generate(input: ImageGenInput): Promise<ImageGenResult> {
    return this.generator.generate(input);
  }
}

function parseReplicateMapping(): Partial<ReplicateMapping> | undefined {
  const raw = env.IMAGE_PROVIDER_MAPPING_JSON;
  if (!raw || !raw.trim()) return undefined;
  try {
    return JSON.parse(raw) as Partial<ReplicateMapping>;
  } catch {
    throw new Error("IMAGE_PROVIDER_MAPPING_JSON must be valid JSON");
  }
}

export function createSceneryProvider(): ImageProvider {
  if (env.ODYSSEY_SIM_MODE || env.AI_SIM_MODE) {
    return withGovernor(new MockImageProvider(env.IMAGE_PROVIDER ?? "openai_image"));
  }
  const provider = env.IMAGE_SCENERY_PROVIDER ?? env.IMAGE_PROVIDER;
  if (provider === "replicate" || provider === "sd_replicate") {
    if (!env.REPLICATE_API_TOKEN || !env.REPLICATE_API_TOKEN.trim()) {
      throw new Error("REPLICATE_API_TOKEN missing (scenery provider cannot run)");
    }
    const model =
      env.REPLICATE_MODEL_IMAGE_BASE ??
      env.REPLICATE_MODEL ??
      "";
    if (!model) {
      throw new Error("REPLICATE_MODEL missing (scenery provider cannot run)");
    }
    return withGovernor(
      new SdxlIpAdapterProvider(
        env.REPLICATE_API_TOKEN ?? "",
        model,
        parseReplicateMapping(),
        undefined
      )
    );
  }
  if (provider === "mock") {
    return withGovernor(new MockImageProvider("openai_image"));
  }
  if (env.NODE_ENV === "production" && !env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is required for SCENERY images in production");
  }
  if (!env.OPENAI_API_KEY) {
    return withGovernor(new MockImageProvider("openai_image"));
  }
  return withGovernor(new OpenAIImageAdapter(env.OPENAI_API_KEY, env.OPENAI_BASE_URL));
}

export function createIdentityProvider(): ImageProvider {
  if (!isReplicateIdentityEnabled()) {
    return createSceneryProvider();
  }
  const model =
    env.REPLICATE_MODEL_IMAGE_IDENTITY ??
    env.REPLICATE_MODEL_IMAGE_REF ??
    env.REPLICATE_MODEL ??
    "";
  if (env.ODYSSEY_SIM_MODE || env.AI_SIM_MODE) {
    return withGovernor(new MockImageProvider("replicate"));
  }
  if (!env.REPLICATE_API_TOKEN || !env.REPLICATE_API_TOKEN.trim()) {
    throw new Error("REPLICATE_API_TOKEN missing (identity provider cannot run)");
  }
  if (!model) {
    throw new Error("REPLICATE_MODEL missing (identity provider cannot run)");
  }
  const referenceDeployment = process.env.REPLICATE_IDENTITY_DEPLOYMENT;
  return withGovernor(
    new SdxlIpAdapterProvider(
      env.REPLICATE_API_TOKEN ?? "",
      model,
      parseReplicateMapping(),
      referenceDeployment
    )
  );
}
