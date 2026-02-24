import { describe, expect, it } from "vitest";
import { renderCoverA5Html } from "../templates/coverA5.js";

describe("coverA5 template", () => {
  it("renders logo only when provided", () => {
    const html = renderCoverA5Html({
      spineMm: 6,
      frontImageUrl: null,
      backImageUrl: null,
      siteUrl: "https://example.com",
      summary: "Résumé",
      ageLine: "Pensé pour les jeunes lecteurs de 6 à 9 ans.",
      logoDataUrl: "data:image/svg+xml;base64,AAA"
    });
    expect(html).toContain('class="logo"');
    expect(html).toContain("data:image/svg+xml;base64,AAA");
  });
});
