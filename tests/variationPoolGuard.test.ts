import { describe, expect, it } from "vitest";
import { getVariationPoolIssues } from "../src/domain/variation/pools/index.js";

describe("variation pool guards", () => {
  it("meets minimum pool sizes", () => {
    const issues = getVariationPoolIssues();
    expect(issues).toEqual([]);
  });

  it("reports issues when pools are too small", () => {
    const issues = getVariationPoolIssues({
      external: ["a"],
      internal: ["b"],
      secondary: [],
      setPieces: [],
      closing: []
    });
    expect(issues).toContain("EXTERNAL_CHALLENGE_POOL<60");
    expect(issues).toContain("INTERNAL_CHALLENGE_POOL<40");
    expect(issues).toContain("SECONDARY_CHARACTER_POOL<80");
    expect(issues).toContain("SET_PIECE_POOL<40");
    expect(issues).toContain("CLOSING_TAKEAWAY_POOL<30");
  });
});
