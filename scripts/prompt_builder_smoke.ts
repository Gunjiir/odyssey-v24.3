import assert from "node:assert/strict";
import { buildPrompt, PromptBuildError } from "../src/domain/prompts/promptBuilder.js";

function testReplaceAllVariables() {
  const prompt = buildPrompt({
    templateId: "workbook",
    version: "v1.1",
    context: {
      variables: {
        ACTIVITY_LINE: "Coloring page showing a calm forest.",
        UNIVERSE_LINE: "Universe: FOREST.",
        STYLE_FRAGMENT: "Black and white line art only.",
        SEASON_ADDON: "No seasonal override.",
        VISUAL_FLAGS: "Include avatar and pet.",
        PASSIONS_LINE: "Include subtle visual cues for: music.",
        LINE_ART_HINT: "Very thick bold outlines, large simple shapes.",
        COMMON_RULES:
          "Palette hint: lush greens. NO TEXT, NO LETTERS, NO NUMBERS. printable worksheet."
      }
    }
  });

  assert.ok(prompt.includes("Coloring page"));
  assert.ok(!prompt.includes("{{"));
}

function testMissingVariableThrows() {
  let threw = false;
  try {
    buildPrompt({
      templateId: "workbook",
      version: "v1.1",
      context: {
        variables: {
          ACTIVITY_LINE: "Coloring page showing a calm forest.",
          UNIVERSE_LINE: "Universe: FOREST.",
          STYLE_FRAGMENT: "Black and white line art only.",
          SEASON_ADDON: "No seasonal override.",
          VISUAL_FLAGS: "Include avatar and pet.",
          PASSIONS_LINE: "Include subtle visual cues for: music.",
          LINE_ART_HINT: "Very thick bold outlines, large simple shapes."
        }
      }
    });
  } catch (error) {
    threw = true;
    assert.ok(error instanceof PromptBuildError);
    assert.ok(error.details?.missing?.includes("COMMON_RULES"));
  }
  assert.equal(threw, true);
}

function testImageRenderTemplate() {
  const prompt = buildPrompt({
    templateId: "image_render",
    version: "v1",
    context: {
      variables: {
        STYLE_ARTISTIQUE: "watercolor soft",
        UNIVERS_CHOISI: "FOREST",
        AVATAR_DESCRIPTION: "child with short hair",
        COHERENCE_PERSONNAGE_ID: "hero-1",
        COHERENCE_DOUDOU_ID: "comfort-1",
        AURA_COLOR: "blue",
        SYMBOLE_MAGIQUE: "star",
        DESCRIPTION_SCENE_PAGE: "hero crossing a calm bridge",
        SEASON_ADDON: "none",
        IDENTITY_HINT: "maintain likeness"
      }
    }
  });
  assert.ok(prompt.includes("watercolor soft"));
  assert.ok(prompt.includes("NO TEXT, NO LETTERS, NO NUMBERS"));
}

function main() {
  testReplaceAllVariables();
  testMissingVariableThrows();
  testImageRenderTemplate();
  console.log("prompt_builder_smoke ok");
}

main();

