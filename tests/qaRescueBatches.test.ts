import { describe, expect, it } from "vitest";
import { buildExactQaRescueBatches, buildQaRescueBatches } from "../src/domain/story/qa/loop.js";

describe("qa rescue batches", () => {
  it("dispatches blocking issues into at most four narrative rescue calls", () => {
    const batches = buildQaRescueBatches(
      [
        { code: "MISSING_DECISION", page: 10 },
        { code: "FEAR_TRIGGER_MISSING", page: 7 },
        { code: "WORD_UNDER_MIN", page: 12 },
        { code: "SYMBOL_MISSING_EARLY", page: 1 }
      ] as any,
      12
    );

    expect(batches).toEqual([
      expect.objectContaining({ label: "decision", pages: [9, 10] }),
      expect.objectContaining({ label: "ending", pages: [11, 12] }),
      expect.objectContaining({ label: "middle", pages: [5, 6, 7, 8] }),
      expect.objectContaining({ label: "opening", pages: [1, 2, 3, 4] })
    ]);
  });

  it("does not create empty rescue batches", () => {
    const batches = buildQaRescueBatches([{ code: "WORD_UNDER_MIN", page: 12 }] as any, 12);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toEqual(expect.objectContaining({ label: "ending", pages: [11, 12] }));
  });

  it("builds exact targeted rescue batches for priority narrative pages", () => {
    const batches = buildExactQaRescueBatches(
      [
        { code: "SYMBOL_MISSING_EARLY", page: 1 },
        { code: "FEAR_TRIGGER_MISSING", page: 7 },
        { code: "MISSING_DECISION", page: 10 },
        { code: "PASSION_MOTIF_MISSING", page: 12 }
      ] as any,
      12
    );

    expect(batches).toEqual([
      expect.objectContaining({ label: "opening", pages: [1] }),
      expect.objectContaining({ label: "middle", pages: [7] }),
      expect.objectContaining({ label: "decision", pages: [10] }),
      expect.objectContaining({ label: "ending", pages: [12] })
    ]);
  });
});
