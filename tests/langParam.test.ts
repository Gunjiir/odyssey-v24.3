import { describe, expect, it } from "vitest";
import { parseLangParam } from "../web/src/i18n/langParam";

describe("lang param parser", () => {
  it("extracts locale and removes lang param", () => {
    const result = parseLangParam("http://example.com/path?lang=de&foo=bar");
    expect(result.locale).toBe("de");
    expect(result.cleanedUrl).toBe("http://example.com/path?foo=bar");
  });
});
