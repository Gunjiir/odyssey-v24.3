import { describe, expect, it } from "vitest";
import { renderBookA5Html } from "../src/pdf/templates/bookA5.js";

describe("book renderer meta safety", () => {
  it("does not render scene meta fields or leaked instruction text", () => {
    const html = renderBookA5Html({
      title: "Test",
      locale: "fr",
      pages: [
        {
          page: 1,
          text:
            "ORDINARY_WORLD: intro.\nThe rhythm softens.\nIl avance dans la rue, puis respire.",
          sceneIntent: "CALL_TO_ADVENTURE",
          title: ""
        }
      ],
      imageByPage: new Map()
    });

    expect(html).toContain("Il avance dans la rue, puis respire.");
    expect(html).not.toContain("ORDINARY_WORLD");
    expect(html).not.toContain("CALL_TO_ADVENTURE");
    expect(html).not.toContain("The rhythm softens");
    expect(html).not.toContain("sceneIntent");
    expect(html).not.toContain("externalChallenge");
    expect(html).not.toContain("internalChallenge");
  });

  it("renders inline italic spans from page text", () => {
    const html = renderBookA5Html({
      title: "Test",
      locale: "fr",
      pages: [{ page: 1, text: "Il avance. *Un pas suffit.*" }],
      imageByPage: new Map()
    });

    expect(html).toContain("<em>Un pas suffit.</em>");
    expect(html).not.toContain("*Un pas suffit.*");
  });
});
