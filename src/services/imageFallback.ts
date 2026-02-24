import { createStorageProvider } from "../providers/storage.js";
import { env } from "../infra/env.js";
import { IMAGE_MAX_RETRIES } from "../config/reliability.js";
import type { ImageGenResult } from "../providers/image/imageGenerator.js";
import type { GenerationInputV1 } from "../domain/generation/generationInput.js";

type RetryResult = {
  result: ImageGenResult;
  usedFallback: boolean;
  usedPlaceholder: boolean;
};

const PLACEHOLDER_KEY = "placeholders/neutral.png";

function tinyPngBuffer(): Buffer {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAQCAYAAABAfUpYAAAAG0lEQVR4nO3BMQEAAADCoPVP7WcIoAAAAAAAAI4wAAGQ1f9KAAAAAElFTkSuQmCC",
    "base64"
  );
}

export function buildNeutralFallbackPrompt(input: GenerationInputV1) {
  const style = input.visual.style ?? "gentle storybook style";
  const palette = input.visual.colorPalette ?? "soft warm palette";
  return [
    "A calm, child-friendly environment scene.",
    "No characters, no close-ups, no text, no logos.",
    "Wide framing, clear negative space.",
    `Style: ${style}.`,
    `Palette: ${palette}.`,
    "Soft light, safe composition."
  ].join(" ");
}

export async function getOrCreatePlaceholderUrl(): Promise<string> {
  const base = env.STORAGE_PUBLIC_BASE_URL || env.APP_BASE_URL || `http://localhost:${env.PORT}`;
  const storage = createStorageProvider({
    provider: env.STORAGE_PROVIDER,
    localDir: env.STORAGE_LOCAL_DIR,
    publicBaseUrl: env.STORAGE_PROVIDER === "s3" ? env.S3_PUBLIC_BASE_URL ?? base : base,
    s3:
      env.STORAGE_PROVIDER === "s3"
        ? {
            endpoint: env.S3_ENDPOINT ?? "",
            region: env.S3_REGION ?? "",
            bucket: env.S3_BUCKET ?? "",
            accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
            secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
            forcePathStyle: env.S3_FORCE_PATH_STYLE
          }
        : undefined
  });

  // getPublicUrl is deterministic and does not confirm the file exists.
  // Ensure the placeholder object is present before returning its URL.
  let exists = false;
  try {
    await storage.getObjectBuffer(PLACEHOLDER_KEY);
    exists = true;
  } catch {
    exists = false;
  }
  if (!exists) {
    await storage.saveBuffer({
      key: PLACEHOLDER_KEY,
      buffer: tinyPngBuffer(),
      contentType: "image/png"
    });
  }

  return storage.getPublicUrl(PLACEHOLDER_KEY) ?? `${base}/storage/${PLACEHOLDER_KEY}`;
}

export async function generateImageWithFallback(params: {
  input: GenerationInputV1;
  generate: (prompt: string) => Promise<ImageGenResult>;
  primaryPrompt: string;
  fallbackGenerate?: (prompt: string) => Promise<ImageGenResult>;
}): Promise<RetryResult> {
  let lastError: unknown = null;
  const baseDelay = 1000;
  for (let attempt = 0; attempt <= IMAGE_MAX_RETRIES; attempt += 1) {
    const useFallback = attempt > 0;
    const prompt = useFallback ? buildNeutralFallbackPrompt(params.input) : params.primaryPrompt;
    try {
      const result = await params.generate(prompt);
      return { result, usedFallback: useFallback, usedPlaceholder: false };
    } catch (err) {
      lastError = err;
      if (attempt < IMAGE_MAX_RETRIES) {
        const jitter = Math.floor(Math.random() * 250);
        const wait = Math.round(baseDelay * Math.pow(2, attempt)) + jitter;
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
  }
  if (params.fallbackGenerate) {
    try {
      const result = await params.fallbackGenerate(params.primaryPrompt);
      return { result, usedFallback: true, usedPlaceholder: false };
    } catch (err) {
      lastError = err;
    }
  }
  const placeholderUrl = await getOrCreatePlaceholderUrl();
  return {
    result: { imageUrl: placeholderUrl, provider: "placeholder" },
    usedFallback: true,
    usedPlaceholder: true
  };
}
