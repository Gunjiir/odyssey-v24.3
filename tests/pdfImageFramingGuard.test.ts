import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../src/infra/observability.js", () => ({
  incCounter: vi.fn()
}));

const { sanitizeImageResultsForPdf, __test__IMAGE_RATIO_LIMITS } = await import(
  "../src/pdf/imageFramingGuard.js"
);
const { incCounter } = await import("../src/infra/observability.js");

describe("pdf image framing guard", () => {
  beforeEach(() => {
    (incCounter as any).mockClear();
  });

  it("drops missing or mismatched images", () => {
    const okRatio = (__test__IMAGE_RATIO_LIMITS.MIN_RATIO + __test__IMAGE_RATIO_LIMITS.MAX_RATIO) / 2;
    const results = sanitizeImageResultsForPdf(
      [
        { page: 1, url: null },
        { page: 2, url: "http://img/2.png", meta: { width: 2000, height: 500 } },
        {
          page: 3,
          url: "http://img/3.png",
          meta: { width: 1000, height: Math.round(1000 / okRatio) }
        }
      ],
      "book"
    );
    expect(results.map((r) => r.page)).toEqual([3]);
    expect(incCounter).toHaveBeenCalledWith(
      "pdf_image_framing_warning",
      expect.objectContaining({ kind: "book", reason: "missing" })
    );
    expect(incCounter).toHaveBeenCalledWith(
      "pdf_image_framing_warning",
      expect.objectContaining({ kind: "book", reason: "ratio" })
    );
  });
});
