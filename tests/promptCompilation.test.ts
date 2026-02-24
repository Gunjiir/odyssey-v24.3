import { describe, expect, it } from "vitest";
import { buildLockedPromptV1 } from "../src/domain/generation/promptBuilder.js";
import { buildPrompt } from "../src/domain/prompts/promptBuilder.js";
import { getImageModeForPage } from "../src/config/imagePlan.js";
import { IMAGE_IDENTITY_PROMPT_VERSION } from "../src/domain/prompts/image.identity.v1.js";
import { IMAGE_SCENERY_PROMPT_VERSION } from "../src/domain/prompts/image.scenery.v1.js";
import { planPagesFromStory } from "../src/domain/planning/pagePlanner.js";
import { toPromptVars } from "../src/domain/planning/pageVars.js";
import { buildWorkbookPagePrompt } from "../src/domain/workbook/prompts.js";
import { workbookFormSchema } from "../src/domain/contracts/workbookForm.schema.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";
import { buildStoryFixture } from "./fixtures/story.fixture.js";
import type { GenerationContext } from "../src/domain/types/generationContext.js";

function buildGenerationContext(input = sampleGenerationInput): GenerationContext {
  return {
    CHILD_NAME: input.child.name ?? "",
    CHILD_AGE: input.child.age ?? 0,
    AGING_MODE: input.aging.mode,
    UNIVERSE_CATEGORY: input.narrative.universeCategory ?? "",
    NARRATIVE_ARCHETYPE: input.narrative.archetype ?? "",
    COMFORT_OBJECT_NAME: input.anchors.comfortObject.name ?? "",
    PET_NAME: input.anchors.pet.name ?? "",
    PARENT_NAME: input.anchors.parent.name ?? "",
    PARENT_PHRASE_REFUGE: input.anchors.parent.phraseRefuge ?? "",
    INCLUSIVE_COMPANION_NAME: input.inclusion.companionName ?? "",
    INCLUSION_THEME: input.inclusion.theme ?? "",
    INCLUSION_POWER: input.inclusion.power ?? "",
    MAGICAL_TOOL: input.inclusion.magicalTool ?? "",
    PASSION_1: input.passions.p1 ?? "",
    PASSION_2: input.passions.p2 ?? "",
    FEAR_TO_SOLVE: input.fear.toSolve ?? "",
    AURA_COLOR: input.symbolism.auraColor ?? "",
    MAGIC_SYMBOL: input.symbolism.magicSymbol ?? "",
    FINAL_BADGE: input.symbolism.finalBadge ?? "",
    LANGUAGE_PRIMARY: input.languages.primary ?? "",
    TOTAL_PAGES: input.book.totalPages
  };
}

function buildImageVars(input = sampleGenerationInput, orderId = "order-test") {
  return {
    VISUAL_STYLE: input.visual.style ?? "storybook",
    UNIVERSE_CATEGORY: input.narrative.universeCategory ?? "FOREST",
    AVATAR_DESCRIPTION: input.child.avatarDescription ?? "child hero",
    COMFORT_OBJECT_NAME: input.anchors.comfortObject.name ?? "comfort",
    COMFORT_OBJECT_TYPE: input.anchors.comfortObject.type ?? "object",
    PET_NAME: input.anchors.pet.name ?? "pet",
    PET_TYPE: input.anchors.pet.type ?? "pet",
    CONSISTENCY_REF: input.visual.consistencyRef ?? "",
    COLOR_PALETTE: input.visual.colorPalette ?? "soft",
    AURA_COLOR: input.symbolism.auraColor ?? "blue",
    MAGIC_SYMBOL: input.symbolism.magicSymbol ?? "spiral_star",
    BORDER_MOTIF_ID: input.symbolism.magicSymbol ?? input.symbolism.finalBadge ?? "border",
    SEASON_ADDON: "none",
    IDENTITY_HINT: "standard"
  };
}

describe("prompt compilation", () => {
  it("story prompt compiles and includes PEGI3", () => {
    const prompt = buildLockedPromptV1(sampleGenerationInput);
    expect(prompt.user).toContain("PEGI_LEVEL");
    expect(prompt.user).toContain("\"PEGI_LEVEL\": 3");
  });

  it("image prompt compiles for each page and includes no-text constraint", () => {
    const story = buildStoryFixture(sampleGenerationInput.book.totalPages, sampleGenerationInput.book.climaxPagesCount);
    const ctx = buildGenerationContext(sampleGenerationInput);
    const plans = planPagesFromStory(story, ctx);
    for (let i = 0; i < sampleGenerationInput.book.totalPages; i += 1) {
      const mode = getImageModeForPage(i, sampleGenerationInput.book.totalPages);
      const pagePlan = plans[i];
      const pageVars = toPromptVars(pagePlan, ctx);
      const templateId = mode === "IDENTITY" ? "image_identity" : "image_scenery";
      const promptVersion =
        mode === "IDENTITY" ? IMAGE_IDENTITY_PROMPT_VERSION : IMAGE_SCENERY_PROMPT_VERSION;
      const compiled = buildPrompt({
        templateId,
        version: promptVersion,
        context: {
          variables: {
            ...buildImageVars(sampleGenerationInput),
            ...pageVars
          }
        }
      });
      expect(compiled).toContain("NO TEXT, NO LETTERS, NO NUMBERS");
    }
  });

  it("workbook prompt compiles and includes print-safe constraints", () => {
    const form = workbookFormSchema.parse({
      totalPages: 50,
      agingMode: "ACTION",
      languagePrimary: "fr",
      universe: "FOREST",
      themePage: "FOREST",
      lineArtStyle: "LINE_ART_BOLD",
      zoneEcritureLangue: "latin",
      correctionPolicy: "auto_by_aging",
      answerSheetMode: "grouped10",
      dashboard: { enabled: true, qrPlacement: "end" }
    });
    const promptOut = buildWorkbookPagePrompt({
      pageIndex: 1,
      pageNumber: 1,
      activityType: "COLORING_PAGE"
    } as any, form);
    expect(promptOut.prompt).toContain("printable worksheet");
  });
});
