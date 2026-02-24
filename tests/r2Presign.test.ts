import { describe, expect, it, vi } from "vitest";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.STORAGE_PROVIDER = "s3";
process.env.S3_ENDPOINT = "https://r2.example";
process.env.S3_REGION = "auto";
process.env.S3_BUCKET = "bucket";
process.env.S3_ACCESS_KEY_ID = "key";
process.env.S3_SECRET_ACCESS_KEY = "secret";
process.env.S3_PUBLIC_BASE_URL = "https://public.example";

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn(async () => "https://signed.example")
}));

describe("r2 presign", () => {
  it("returns a signed URL", async () => {
    const { getSignedDownloadUrl } = await import("../src/services/r2Presign.js");
    const url = await getSignedDownloadUrl({
      key: "orders/o1/pdf/book.pdf",
      expiresSeconds: 900,
      filename: "book.pdf",
      contentType: "application/pdf"
    });
    expect(url).toBe("https://signed.example");
  });
});
