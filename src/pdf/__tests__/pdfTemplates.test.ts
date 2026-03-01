import { describe, expect, it } from "vitest";
import { renderBookA5Html } from "../templates/bookA5.js";
import { renderActivityA4Html } from "../templates/activityA4.js";

describe("PDF templates", () => {
  it("book template uses cover and renders 24 pages", () => {
    const spreads = Array.from({ length: 12 }, (_, i) => ({
      index: i + 1,
      imageUrl: `data:image/png;base64,spread-${i + 1}`,
      heading: `Heading ${i + 1}`,
      paragraphs: ["Premier paragraphe.", "Deuxieme paragraphe."]
    }));
    const html = renderBookA5Html({ title: "Book", spreads });
    expect(html).toContain("object-fit: cover");
    const count = (html.match(/class=\"page(?:\s|\")/g) ?? []).length;
    expect(count).toBe(24);
  });

  it("activity template uses contain and renders 50 pages", () => {
    const pages = Array.from({ length: 50 }, (_, i) => ({
      page: i + 1,
      activity_type: "DRAWING",
      instruction: "Do it",
      expected_output: "Done"
    }));
    const html = renderActivityA4Html({ title: "Workbook", pages, imageByPage: new Map() });
    expect(html).toContain("object-fit: contain");
    const count = (html.match(/class=\"page(?:\s|\")/g) ?? []).length;
    expect(count).toBe(50);
  });
});
