import { promises as fs } from "fs";
import { dirname, resolve } from "path";
import { randomUUID } from "crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface StorageProvider {
  savePdf(buffer: Buffer, filename?: string): Promise<{ url: string; path: string }>;
  saveBuffer(params: {
    buffer: Buffer;
    key?: string;
    contentType?: string;
  }): Promise<{ url: string; path: string }>;
  getObjectBuffer(key: string): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
  getPublicUrl(key: string): string;
  getSignedUrl?(key: string, expiresSeconds: number): Promise<string | null>;
  getSignedDownloadUrl?(
    key: string,
    expiresSeconds: number,
    options: { filename: string; contentType: string }
  ): Promise<string | null>;
  healthCheck(): Promise<void>;
}

type S3Config = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
};

type StorageConfig = {
  provider: "local" | "s3";
  localDir?: string;
  publicBaseUrl: string;
  s3?: S3Config;
};

class LocalStorageProvider implements StorageProvider {
  private dir: string;
  private publicBaseUrl: string;

  constructor(dir: string, publicBaseUrl: string) {
    this.dir = dir;
    this.publicBaseUrl = publicBaseUrl.replace(/\/$/, "");
  }

  async savePdf(buffer: Buffer, filename?: string) {
    const safeName = filename ?? `${randomUUID()}.pdf`;
    return this.saveBuffer({ buffer, key: safeName, contentType: "application/pdf" });
  }

  async saveBuffer(params: {
    buffer: Buffer;
    key?: string;
    contentType?: string;
  }): Promise<{ url: string; path: string }> {
    const safeName = params.key ?? `${randomUUID()}`;
    const fullPath = resolve(this.dir, safeName);
    await fs.mkdir(dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, params.buffer);
    return { url: this.getPublicUrl(safeName), path: safeName };
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const safeKey = key.replace(/^\/+/, "");
    const fullPath = resolve(this.dir, safeKey);
    return fs.readFile(fullPath);
  }

  async deleteObject(key: string): Promise<void> {
    const safeKey = key.replace(/^\/+/, "");
    const fullPath = resolve(this.dir, safeKey);
    await fs.unlink(fullPath);
  }

  getPublicUrl(key: string): string {
    const safeKey = key.replace(/^\/+/, "");
    return `${this.publicBaseUrl}/storage/${safeKey}`;
  }

  async healthCheck() {
    await fs.mkdir(this.dir, { recursive: true });
  }
}

class S3StorageProvider implements StorageProvider {
  private client: S3Client;
  private bucket: string;
  private publicBaseUrl: string;

  constructor(config: S3Config, publicBaseUrl: string) {
    this.client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      forcePathStyle: Boolean(config.forcePathStyle),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey
      }
    });
    this.bucket = config.bucket;
    this.publicBaseUrl = publicBaseUrl.replace(/\/$/, "");
  }

  async savePdf(buffer: Buffer, filename?: string) {
    const key = filename ?? `${randomUUID()}.pdf`;
    return this.saveBuffer({ buffer, key, contentType: "application/pdf" });
  }

  async saveBuffer(params: {
    buffer: Buffer;
    key?: string;
    contentType?: string;
  }): Promise<{ url: string; path: string }> {
    const key = params.key ?? `${randomUUID()}`;
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: params.buffer,
        ContentType: params.contentType ?? "application/octet-stream"
      })
    );
    return { url: this.getPublicUrl(key), path: key };
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key
    });
    const res = await this.client.send(command);
    const body = res.Body;
    if (!body) return Buffer.from("");
    const chunks: Buffer[] = [];
    for await (const chunk of body as any) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key
      })
    );
  }

  getPublicUrl(key: string): string {
    const safeKey = key.replace(/^\/+/, "");
    return `${this.publicBaseUrl}/${safeKey}`;
  }

  async getSignedUrl(key: string, expiresSeconds: number): Promise<string | null> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresSeconds });
  }

  async getSignedDownloadUrl(
    key: string,
    expiresSeconds: number,
    options: { filename: string; contentType: string }
  ): Promise<string | null> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${options.filename}"`,
      ResponseContentType: options.contentType
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresSeconds });
  }

  async healthCheck() {
    await this.client.send(
      new HeadBucketCommand({
        Bucket: this.bucket
      })
    );
  }
}

export function createStorageProvider(config: StorageConfig): StorageProvider {
  if (config.provider === "s3") {
    if (!config.s3) {
      throw new Error("S3 config is required when STORAGE_PROVIDER=s3");
    }
    return new S3StorageProvider(config.s3, config.publicBaseUrl);
  }
  return new LocalStorageProvider(config.localDir ?? "./storage", config.publicBaseUrl);
}
