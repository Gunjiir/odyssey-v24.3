import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../infra/env.js";

let cachedClient: S3Client | null = null;

function getClient(): S3Client {
  if (cachedClient) return cachedClient;
  if (!env.S3_ENDPOINT || !env.S3_REGION || !env.S3_BUCKET) {
    throw new Error("S3 config missing for presign");
  }
  cachedClient = new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT,
    forcePathStyle: Boolean(env.S3_FORCE_PATH_STYLE),
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
      secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? ""
    }
  });
  return cachedClient;
}

export async function getSignedDownloadUrl(params: {
  key: string;
  expiresSeconds: number;
  filename: string;
  contentType: string;
}): Promise<string | null> {
  if (env.STORAGE_PROVIDER !== "s3") return null;
  if (!env.S3_BUCKET) return null;
  const command = new GetObjectCommand({
    Bucket: env.S3_BUCKET,
    Key: params.key,
    ResponseContentDisposition: `attachment; filename="${params.filename}"`,
    ResponseContentType: params.contentType
  });
  return getSignedUrl(getClient(), command, { expiresIn: params.expiresSeconds });
}
