import { describe, expect, it } from "vitest";
import { buildImagePromptV2 } from "../src/domain/prompts/image.master.v2.js";

describe("image master prompt v2", () => {
  const base = {
    styleToken: "Aquarelle",
    universe: "forêt magique",
    season: "NOEL",
    childAvatarRef: "enfant aux cheveux bouclés",
    pageData: {
      sceneIntent: "sécurité",
      externalChallenge: "un pont glissant",
      internalChallenge: "hésitation à avancer",
      secondaryCharacters: ["Lumi", "Pax"]
    },
    artFormat: "portrait"
  };

  it("includes key fragments and is deterministic", () => {
    const a = buildImagePromptV2(base);
    const b = buildImagePromptV2(base);
    expect(a).toBe(b);
    expect(a).toContain("style Aquarelle");
    expect(a).toContain("enfant aux cheveux bouclés");
    expect(a).toContain("no text, no letters, no watermark");
    expect(a).toContain("atmosphère rassurante et calme");
  });
});
