import { describe, expect, it } from "vitest";
import { renderBookA5Html } from "../src/pdf/templates/bookA5.js";

describe("book pdf title rendering", () => {
  it("renders a centered global title on page 1 without changing page count", () => {
    const html = renderBookA5Html({
      title: "Cap vers la lisiere",
      locale: "fr",
      pages: [{ page: 1, text: "Il avance doucement.\n\nUn pas, puis un autre." }],
      imageByPage: new Map([[1, "https://example.test/img.png"]])
    });

    expect(html).toContain('<section class="page text-page first-page">');
    expect(html).toContain('<h1 class="story-title">Cap vers la lisiere</h1>');
    expect(html).toContain("text-align: center");
    expect(html).toContain("Il avance doucement.");
    expect(html).toContain("Un pas, puis un autre.");
    expect((html.match(/<section class=\"page /g) ?? []).length).toBe(2);
  });
});
