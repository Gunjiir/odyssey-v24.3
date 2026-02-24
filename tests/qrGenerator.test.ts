import { describe, expect, it } from "vitest";
import { generateQrPng } from "../src/qr/qr.js";

function readPngSize(buffer: Buffer): { width: number; height: number } {
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  return { width, height };
}

describe("QR generator", () => {
  it("produces a printable PNG with enough resolution", async () => {
    const png = await generateQrPng("https://odyssey.example/r/test-token", {
      margin: 4,
      scale: 10,
      darkColor: "#000000",
      lightColor: "#FFFFFF"
    });
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    const size = readPngSize(png);
    expect(size.width).toBeGreaterThanOrEqual(280);
    expect(size.height).toBeGreaterThanOrEqual(280);
  });
});

