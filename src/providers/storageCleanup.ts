import { createStorageProvider } from "./storage.js";
import { env } from "../infra/env.js";

let storageProvider: ReturnType<typeof createStorageProvider> | null = null;

function getStorageProvider() {
  if (storageProvider) return storageProvider;
  const localBase =
    env.STORAGE_PUBLIC_BASE_URL || env.APP_BASE_URL || `http://localhost:${env.PORT}`;
  const storageBase = env.STORAGE_PROVIDER === "s3" ? env.S3_PUBLIC_BASE_URL : localBase;
  storageProvider = createStorageProvider({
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
  return storageProvider;
}

export async function deleteStorageKey(key: string | null | undefined): Promise<void> {
  if (!key) return;
  try {
    await getStorageProvider().deleteObject(key);
  } catch (err: any) {
    const message = String(err?.message ?? "");
    if (/ENOENT|NoSuchKey|NotFound/i.test(message)) return;
    throw err;
  }
}
