import { describe, expect, it, vi } from "vitest";
import { assertSpreadAssetBarrier } from "../src/domain/ops/assetBarrier.js";

describe("asset barrier", () => {
  it("fails when a spread URL is missing", async () => {
    await expect(
      assertSpreadAssetBarrier({
        expected: 3,
        spreads: [
          { i: 1, url: "https://cdn.example/1.png" },
          { i: 2, url: "" },
          { i: 3, url: "https://cdn.example/3.png" }
        ],
        fetchImpl: vi.fn(async () => ({ ok: true, status: 200 } as any))
      })
    ).rejects.toThrow(/FAIL_ASSET_NOT_READY/);
  });

  it("fails when a spread URL is unavailable", async () => {
    const fetchMock = vi.fn(async () => ({ ok: false, status: 503 } as any));
    await expect(
      assertSpreadAssetBarrier({
        expected: 2,
        spreads: [
          { i: 1, url: "https://cdn.example/1.png" },
          { i: 2, url: "https://cdn.example/2.png" }
        ],
        fetchImpl: fetchMock,
        retryDelaysMs: [0, 0, 0],
        timeoutMs: 100
      })
    ).rejects.toThrow(/FAIL_ASSET_NOT_READY/);
    expect(fetchMock).toHaveBeenCalled();
  });

  it("passes when all spread URLs are available", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200 } as any));
    await expect(
      assertSpreadAssetBarrier({
        expected: 2,
        spreads: [
          { i: 1, url: "https://cdn.example/1.png" },
          { i: 2, url: "https://cdn.example/2.png" }
        ],
        fetchImpl: fetchMock
      })
    ).resolves.toBeUndefined();
  });
});
