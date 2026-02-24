import { describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

const saveBuffer = vi.fn(async ({ key }: { key: string }) => ({
  url: "http://example",
  path: key
}));

vi.mock("../src/providers/storage.js", () => ({
  createStorageProvider: vi.fn(() => ({
    saveBuffer
  }))
}));

describe("imageStorage", () => {
  it("uploads to expected key and content type", async () => {
    const { uploadImage } = await import("../src/services/imageStorage.js");
    const res = await uploadImage({ orderId: "o1", pageNumber: 3, buffer: Buffer.from("x") });
    expect(res.key).toBe("orders/o1/images/page-3.png");
    expect(saveBuffer).toHaveBeenCalledWith(
      expect.objectContaining({ contentType: "image/png", key: "orders/o1/images/page-3.png" })
    );
  });
});
