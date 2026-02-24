import { createStorageProvider } from "../providers/storage.js";
import { env } from "../infra/env.js";

let storage:
  | ReturnType<typeof createStorageProvider>
  | null = null;

function getStorage() {
  if (storage) return storage;
  const localBase =
    env.STORAGE_PUBLIC_BASE_URL || env.APP_BASE_URL || `http://localhost:${env.PORT}`;
  const storageBase = env.STORAGE_PROVIDER === "s3" ? env.S3_PUBLIC_BASE_URL : localBase;
  storage = createStorageProvider({
    provider: env.STORAGE_PROVIDER,
    localDir: env.STORAGE_LOCAL_DIR,
    publicBaseUrl: storageBase ?? localBase,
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
  return storage;
}

export async function uploadImage(params: {
  orderId: string;
  pageNumber: number;
  buffer: Buffer;
  storageKey?: string;
}): Promise<{ url: string; key: string }> {
  const key =
    typeof params.storageKey === "string" && params.storageKey.trim()
      ? params.storageKey.trim()
      : `orders/${params.orderId}/images/page-${params.pageNumber}.png`;
  const stored = await getStorage().saveBuffer({
    buffer: params.buffer,
    key,
    contentType: "image/png"
  });
  return { url: stored.url, key: stored.path };
}
