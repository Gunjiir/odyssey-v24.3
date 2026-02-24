import { describe, expect, it, vi } from "vitest";

process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";

describe("imageProvider", () => {
  it("returns fake buffer in DEV_SIM", async () => {
    vi.resetModules();
    process.env.ODYSSEY_SIM_MODE = "true";
    const { generateImage } = await import("../src/services/imageProvider.js");
    const result = await generateImage("prompt");
    expect(result.buffer.toString()).toBe("fake-image");
    expect(result.provider).toBe("mock");
  });
});
