import { env } from "../infra/env.js";
import { createImageGenerator } from "../providers/image/imageGenerator.js";
import { createIdentityProvider, createSceneryProvider } from "../providers/image/imageProvider.js";
import type { ImageReferenceGroups } from "../providers/image/imageGenerator.js";

type GenerateImageOptions = {
  mode?: "IDENTITY" | "SCENERY";
  pageIndex?: number;
  orderId?: string;
  width?: number;
  height?: number;
  seed?: string | number;
  negativePrompt?: string;
  referenceStrength?: number;
  references?: ImageReferenceGroups;
};

function bufferFromDataUrl(dataUrl: string): Buffer | null {
  const match = dataUrl.match(/^data:(.+);base64,(.+)$/);
  if (!match) return null;
  return Buffer.from(match[2], "base64");
}

export async function generateImage(
  prompt: string,
  options?: GenerateImageOptions
): Promise<{ buffer: Buffer; provider: string }> {
  if (env.ODYSSEY_SIM_MODE || env.AI_SIM_MODE || env.IMAGE_PROVIDER === "mock") {
    return { buffer: Buffer.from("fake-image"), provider: "mock" };
  }

  const input = {
    prompt,
    negativePrompt: options?.negativePrompt,
    width: options?.width ?? 1024,
    height: options?.height ?? 1024,
    pageIndex: options?.pageIndex ?? 0,
    orderId: options?.orderId ?? "image-pipeline",
    seed: options?.seed,
    referenceStrength: options?.referenceStrength,
    references: options?.references
  };

  let result: { imageUrl: string; provider: string };
  let provider = "unknown";

  if (options?.mode) {
    const routedProvider = options.mode === "IDENTITY" ? createIdentityProvider() : createSceneryProvider();
    provider = routedProvider.name;
    result = await routedProvider.generate(input);
  } else {
    const generator = createImageGenerator();
    if (generator.name === "mock") {
      return { buffer: Buffer.from("fake-image"), provider: generator.name };
    }
    provider = generator.name;
    try {
      result = await generator.generate(input);
      provider = result.provider || generator.name;
    } catch (err: any) {
      err.provider = provider;
      throw err;
    }
  }

  const url = result.imageUrl;
  if (url.startsWith("mock://")) {
    return { buffer: Buffer.from("fake-image"), provider };
  }
  if (url.startsWith("data:")) {
    const buffer = bufferFromDataUrl(url);
    if (buffer) return { buffer, provider };
  }

  try {
    const res = await fetch(url);
    if (!res.ok) {
      const text = await res.text();
      const error = new Error(`Image download failed: ${res.status} ${text}`) as Error & {
        status?: number;
      };
      error.status = res.status;
      throw error;
    }
    const arrayBuf = await res.arrayBuffer();
    return { buffer: Buffer.from(arrayBuf), provider };
  } catch (err: any) {
    err.provider = provider;
    throw err;
  }
}
