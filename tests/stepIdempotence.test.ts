import { describe, expect, it } from "vitest";
import {
  getPendingSpreadIndexes,
  markCoverPdfDone,
  markSpreadDone,
  shouldSkipCoverPdf
} from "../src/orchestration/worker/stepIdempotence.js";
import { buildTextJobId } from "../src/orchestration/queues/textJobs.js";

describe("step idempotence checkpoints", () => {
  it("uses order-scoped BullMQ jobId for generation enqueue", () => {
    expect(buildTextJobId({ orderId: "o1", runId: "r2", suffix: "x" })).toBe("order:o1:x");
  });

  it("skips cover PDF regeneration on retry when coverPdfUrl checkpoint exists", () => {
    const withCoverPdf = markCoverPdfDone(
      {},
      {
        coverPdfUrl: "https://cdn.example.test/orders/o1/pdf/book-cover-wrap.pdf",
        nowIso: "2026-02-18T10:00:00.000Z"
      }
    );

    const skip = shouldSkipCoverPdf({
      metadata: withCoverPdf,
      coverPdfUrl: null
    });

    expect(skip).toBe(true);
  });

  it("resumes spreads from first missing index after checkpointed pages", () => {
    let metadata: Record<string, unknown> = {};
    metadata = markSpreadDone(metadata, {
      index: 1,
      url: "https://cdn.example.test/orders/o1/spreads/01.png",
      provider: "openai_image",
      nowIso: "2026-02-18T10:00:00.000Z"
    });
    metadata = markSpreadDone(metadata, {
      index: 2,
      url: "https://cdn.example.test/orders/o1/spreads/02.png",
      provider: "openai_image",
      nowIso: "2026-02-18T10:00:05.000Z"
    });
    metadata = markSpreadDone(metadata, {
      index: 3,
      url: "https://cdn.example.test/orders/o1/spreads/03.png",
      provider: "openai_image",
      nowIso: "2026-02-18T10:00:10.000Z"
    });

    const pending = getPendingSpreadIndexes({
      allIndexes: [1, 2, 3, 4, 5, 6],
      doneFromResults: new Set<number>(),
      metadata
    });

    expect(pending).toEqual([4, 5, 6]);
  });
});
