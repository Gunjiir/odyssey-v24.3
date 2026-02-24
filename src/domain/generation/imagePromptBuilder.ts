import { getUniversePaletteHint } from "../catalogs/universePalettes.js";
import { normalizeUniverseId } from "../rules/universe.js";
import { BOOK_SAFETY_SUFFIX, HARD_NO_TEXT } from "../styles/hardRules.js";
import { styleToBookPrompt } from "../styles/styleFragments.js";
import { VisualStyleId, toPromptArtStyle } from "../styles/visualStyles.js";
import { IMAGE_MASTER_PROMPT_VERSION } from "../prompts/image.master.js";
import { buildPrompt } from "../prompts/promptBuilder.js";
import { GenerationInputV1 } from "./generationInput.js";

type PageSummary = {
  page: number;
  beat_tag: "intro" | "explore" | "challenge" | "bond" | "climax" | "resolution";
  short_summary: string;
  must_include: string[];
};

export function buildImagePromptLockedV1(params: {
  input: GenerationInputV1;
  pageSummaries: PageSummary[];
  identityHint?: { promptHint: string } | null;
  totalPagesOverride?: number;
}): {
  schemaVersion: 1;
  promptVersion: typeof IMAGE_MASTER_PROMPT_VERSION;
  system: string;
  user: string;
} {
  const { input, pageSummaries, identityHint } = params;
  const styleId = (input.visual.style ?? "watercolor_soft") as VisualStyleId;
  const styleFragment = `${styleToBookPrompt(styleId)}. ${HARD_NO_TEXT}. ${BOOK_SAFETY_SUFFIX}.`;
  const universeId = normalizeUniverseId(input.narrative.universeCategory) ?? "FOREST";
  const paletteHint = getUniversePaletteHint(universeId) || "neutral soft palette";
  const totalPagesBook = params.totalPagesOverride ?? input.book.totalPages;

  const inputVars = {
    AVATAR_DESCRIPTION: input.child.avatarDescription,
    COMFORT_OBJECT_NAME: input.anchors.comfortObject.name,
    COMFORT_OBJECT_TYPE: input.anchors.comfortObject.type,
    PET_NAME: input.anchors.pet.name,
    PET_TYPE: input.anchors.pet.type,
    INCLUSIVE_COMPANION_NAME: input.inclusion.companionName,
    INCLUSION_THEME: input.inclusion.theme,
    MAGICAL_TOOL: input.inclusion.magicalTool,
    INCLUSION_POWER: input.inclusion.power,
    AURA_COLOR: input.symbolism.auraColor,
    MAGIC_SYMBOL: input.symbolism.magicSymbol,
    FINAL_BADGE: input.symbolism.finalBadge,
    UNIVERSE_CATEGORY: input.narrative.universeCategory,
    PASSION_1: input.passions.p1,
    PASSION_2: input.passions.p2,
    FEAR_TO_SOLVE: input.fear.toSolve,
    VISUAL_STYLE: toPromptArtStyle(input.visual.style),
    COLOR_PALETTE: input.visual.colorPalette,
    CONSISTENCY_REF: input.visual.consistencyRef,
    TOTAL_PAGES_BOOK: totalPagesBook,
    CLIMAX_PAGES_COUNT: input.book.climaxPagesCount,
    PEGI_LEVEL: input.safety.pegiLevel,
    CONTENT_FILTER_STRICT: input.safety.contentFilterStrict,
    HALLUCINATION_GUARD: input.safety.hallucinationGuard
  };

  const outputSchema = `{
  "type": "IMAGE_PROMPTS_JSON",
  "visual_style": "string",
  "color_palette": "string",
  "consistency_ref_used": boolean,
  "pages": [
    {
      "page": number,
      "beat_tag": "intro|explore|challenge|bond|climax|resolution",
      "short_summary": "string",
      "must_include": ["HERO", "..."],
      "illustration_prompt": "string"
    }
  ],
  "climax_pages": [number],
  "safety": {
    "pegi_level": 3|7,
    "notes": "string"
  }
}`;

  const user = buildPrompt({
    templateId: "image",
    version: IMAGE_MASTER_PROMPT_VERSION,
    context: {
      variables: {
        INPUT_VARS_JSON: JSON.stringify(inputVars, null, 2),
        STYLE_FRAGMENT: styleFragment,
        PALETTE_HINT: paletteHint,
        IDENTITY_HINT: identityHint?.promptHint ?? "No identity override.",
        PAGE_SUMMARIES_JSON: JSON.stringify(pageSummaries, null, 2),
        OUTPUT_SCHEMA_JSON: outputSchema
      }
    }
  });

  return {
    schemaVersion: 1,
    promptVersion: IMAGE_MASTER_PROMPT_VERSION,
    system: "You are ODYSSEY_ENGINE.",
    user
  };
}
