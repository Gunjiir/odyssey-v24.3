import { describe, expect, it } from "vitest";
import { renderHtmlToPdf } from "../pdfRenderer.js";

describe("PDF renderer", () => {
  it("renders a non-empty PDF buffer (if playwright installed)", async () => {
    try {
      const buffer = await renderHtmlToPdf({
        html: "<html><body><div>Test</div></body></html>",
        format: "A5",
        printBackground: false
      });
      expect(buffer.byteLength).toBeGreaterThan(100);
    } catch (err: any) {
      if (String(err?.message ?? "").includes("Playwright is required")) {
        expect(true).toBe(true);
        return;
      }
      throw err;
    }
  });
});
