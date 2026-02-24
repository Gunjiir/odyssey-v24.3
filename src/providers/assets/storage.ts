import { randomUUID } from "node:crypto";
import { extname } from "node:path";
import { Prisma } from "@prisma/client";
import { createStorageProvider } from "../storage.js";
import { env } from "../../infra/env.js";
import { prisma } from "../../infra/prisma.js";
import { assetKindSchema, type AssetKind } from "./assetTypes.js";

type SaveAssetParams = {
  buffer: Buffer;
  kind: AssetKind;
  sessionId: string;
  filename?: string;
  storageKey?: string;
  mimeType?: string;
  pageIndex?: number;
  version?: string;
};

type SaveGeneratedImageFromUrlParams = {
  url: string;
  sessionId: string;
  filenamePrefix: string;
  storageKey?: string;
  pageIndex?: number;
  version?: string;
};

type SavedAsset = {
  assetId: string;
  url: string;
  storageKey: string;
};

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

function extFromMime(mimeType?: string): string {
  const mime = (mimeType ?? "").toLowerCase();
  if (mime.includes("png")) return ".png";
  if (mime.includes("jpeg") || mime.includes("jpg")) return ".jpg";
  if (mime.includes("webp")) return ".webp";
  if (mime.includes("gif")) return ".gif";
  if (mime.includes("svg")) return ".svg";
  return ".bin";
}

function cleanFilePart(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function extFromFilename(filename?: string): string | null {
  if (!filename) return null;
  const ext = extname(filename).toLowerCase();
  if (!ext || ext.length > 10) return null;
  return ext;
}

function extFromUrl(input: string): string | null {
  try {
    const path = new URL(input).pathname;
    return extFromFilename(path);
  } catch {
    return extFromFilename(input);
  }
}

function buildAssetKey(params: {
  sessionId: string;
  kind: AssetKind;
  filename?: string;
  storageKey?: string;
  mimeType?: string;
  pageIndex?: number;
}) {
  if (typeof params.storageKey === "string" && params.storageKey.trim()) {
    return params.storageKey.trim();
  }
  const ext = extFromFilename(params.filename) ?? extFromMime(params.mimeType);
  const pageSuffix =
    typeof params.pageIndex === "number" && Number.isFinite(params.pageIndex)
      ? `-p${params.pageIndex}`
      : "";
  const stamp = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  const safeName = cleanFilePart(stamp + pageSuffix) || randomUUID();
  return `assets/${params.sessionId}/${params.kind}/${safeName}${ext}`;
}

async function persistAssetRecord(params: {
  sessionId: string;
  kind: AssetKind;
  url: string;
  storageKey: string;
  pageIndex?: number;
  version?: string;
}) {
  const createData = {
    sessionId: params.sessionId,
    kind: params.kind,
    url: params.url,
    storageKey: params.storageKey,
    pageIndex: params.pageIndex,
    version: params.version
  };
  try {
    return await prisma.asset.create({ data: createData });
  } catch (err) {
    const isUniqueError =
      err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
    if (!isUniqueError || params.pageIndex === undefined || params.version === undefined) {
      throw err;
    }
    return await prisma.asset.upsert({
      where: {
        sessionId_kind_pageIndex_version: {
          sessionId: params.sessionId,
          kind: params.kind,
          pageIndex: params.pageIndex,
          version: params.version
        }
      },
      update: {
        url: params.url,
        storageKey: params.storageKey
      },
      create: createData
    });
  }
}

export async function saveAsset(params: SaveAssetParams): Promise<SavedAsset> {
  const parsedKind = assetKindSchema.parse(params.kind);
  const key = buildAssetKey({
    sessionId: params.sessionId,
    kind: parsedKind,
    filename: params.filename,
    storageKey: params.storageKey,
    mimeType: params.mimeType,
    pageIndex: params.pageIndex
  });
  const contentType = params.mimeType || "application/octet-stream";
  const saved = await getStorageProvider().saveBuffer({
    buffer: params.buffer,
    key,
    contentType
  });
  const asset = await persistAssetRecord({
    sessionId: params.sessionId,
    kind: parsedKind,
    url: saved.url,
    storageKey: saved.path,
    pageIndex: params.pageIndex,
    version: params.version
  });
  return {
    assetId: asset.id,
    url: saved.url,
    storageKey: saved.path
  };
}

export async function getAssetPublicUrl(assetId: string): Promise<string | null> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: { url: true, storageKey: true }
  });
  if (!asset) return null;
  if (asset.url) return asset.url;
  if (asset.storageKey) {
    return getStorageProvider().getPublicUrl(asset.storageKey);
  }
  return null;
}

export async function saveGeneratedImageFromUrl(
  params: SaveGeneratedImageFromUrlParams
): Promise<SavedAsset> {
  const res = await fetch(params.url);
  if (!res.ok) {
    throw new Error(`Unable to fetch generated image (${res.status})`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  const headerMime = res.headers.get("content-type") ?? undefined;
  const urlExt = extFromUrl(params.url);
  const filename = `${cleanFilePart(params.filenamePrefix) || "generated"}${urlExt ?? extFromMime(headerMime)}`;
  return saveAsset({
    buffer,
    kind: "generated_image",
    sessionId: params.sessionId,
    filename,
    storageKey: params.storageKey,
    mimeType: headerMime,
    pageIndex: params.pageIndex,
    version: params.version
  });
}
