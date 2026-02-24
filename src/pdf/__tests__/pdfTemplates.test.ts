import { describe, expect, it } from "vitest";
import { renderBookA5Html } from "../templates/bookA5.js";
import { renderActivityA4Html } from "../templates/activityA4.js";

describe("PDF templates", () => {
  it("book template uses contain and renders 24 pages", () => {
    const pages = Array.from({ length: 24 }, (_, i) => ({ page: i + 1, text: "Test" }));
    const html = renderBookA5Html({ title: "Book", pages, imageByPage: new Map() });
    expect(html).toContain("object-fit: contain");
    const count = (html.match(/class=\"page\"/g) ?? []).length;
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
    const count = (html.match(/class=\"page\"/g) ?? []).length;
    expect(count).toBe(50);
  });
});
