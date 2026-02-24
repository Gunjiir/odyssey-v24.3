import { describe, expect, it, vi } from "vitest";
import { computeBackoffMs, parseRetryAfterMs } from "../src/infra/retryHttp.js";

describe("retryHttp", () => {
  it("computes backoff with cap", () => {
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0);
    expect(computeBackoffMs(0, 1000, 15000)).toBe(1000);
    expect(computeBackoffMs(3, 1000, 15000)).toBe(8000);
    expect(computeBackoffMs(10, 1000, 15000)).toBe(15000);
    randomSpy.mockRestore();
  });

  it("parses retry-after seconds and date", () => {
    const headers = new Headers({ "retry-after": "2" });
    expect(parseRetryAfterMs(headers)).toBe(2000);

    const future = new Date(Date.now() + 2000).toUTCString();
    const headersDate = new Headers({ "retry-after": future });
    const parsed = parseRetryAfterMs(headersDate);
    expect(parsed).not.toBeNull();
    if (parsed !== null) {
      expect(parsed).toBeGreaterThanOrEqual(0);
      expect(parsed).toBeLessThanOrEqual(2000);
    }
  });
});
