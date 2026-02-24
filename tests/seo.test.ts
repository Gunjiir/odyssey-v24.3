import { describe, expect, it } from "vitest";
import { getSeo } from "../web/src/i18n/seo";
import { LOCALES } from "../web/src/i18n/locale";

describe("seo metadata", () => {
  it("returns non-empty fields for all locales", async () => {
    for (const locale of LOCALES) {
      const seo = await getSeo(locale);
      expect(seo.title.length).toBeGreaterThan(0);
      expect(seo.description.length).toBeGreaterThan(0);
      expect(seo.ogTitle.length).toBeGreaterThan(0);
      expect(seo.ogDescription.length).toBeGreaterThan(0);
    }
  });
});
