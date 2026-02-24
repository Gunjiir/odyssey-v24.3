import type { WorkbookFormV1 } from "../contracts/workbookForm.schema.js";
import type { WorkbookPageSpec, WorkbookPlanV1 } from "./plan.js";
import type { WorkbookActivityType } from "../catalogs/workbookEnums.js";
import type { WorkbookPromptOutput } from "./generator.js";
import type { TypeActivite } from "./planTypes.js";
import { HARD_NO_TEXT, WORKBOOK_PRINT_SUFFIX } from "../styles/hardRules.js";
import { getUniversePaletteHint } from "../catalogs/universePalettes.js";
import { PRINT } from "../catalogs/printRules.js";
import { seasonWorkbookAddon } from "../prompts/season.js";
import { buildPrompt } from "../prompts/promptBuilder.js";
import { WORKBOOK_MASTER_PROMPT_VERSION } from "../prompts/workbook.master.js";
import { SeasonId } from "../catalogs/season.js";
import { outputLanguageBlock } from "../prompts/blocks/outputLanguageBlock.js";

const baseNegative = [
  "text",
  "letters",
  "numbers",
  "watermark",
  "logo",
  "signature",
  "color",
  "shading",
  "gradients",
  "gore",
  "violence",
  "horror"
].join(", ");

const lineArtHint = (style: WorkbookFormV1["lineArtStyle"], agingMode: WorkbookFormV1["agingMode"]) => {
  const rule = PRINT.workbook.lineArt[agingMode];
  const resolved = rule === "BOLD" ? "LINE_ART_BOLD" : rule === "FINE" ? "LINE_ART_FINE" : style;
  if (resolved === "LINE_ART_BOLD") return "Very thick bold outlines, large simple shapes.";
  if (resolved === "LINE_ART_FINE") return "Fine clean outlines, detailed but readable.";
  return "Medium clean outlines, clear readable shapes.";
};

const resolveSeasonAddon = (form: WorkbookFormV1) => {
  const seasonId = (
    form as unknown as {
      season?: { seasonId?: SeasonId };
    }
  ).season?.seasonId;
  return seasonWorkbookAddon(seasonId ?? "NONE");
};

const activityPrompt = (activityType: WorkbookActivityType, theme: string, form: WorkbookFormV1) => {
  switch (activityType) {
    case "COLORING_PAGE":
      return `Coloring page featuring ${theme}, large simple shapes, kid-friendly.`;
    case "MAZE":
      return `Maze puzzle themed around ${theme}, single solvable path, one start and one finish.`;
    case "DOT_TO_DOT":
      return `Dot-to-dot puzzle revealing ${theme}, large spaced dots, start dot larger, no numbering.`;
    case "DIFFERENCE_GAME":
      return `Spot-the-difference game with two scenes about ${theme}, exactly 7 clear differences.`;
    case "TRACING_LETTERS":
      return `Tracing worksheet with empty writing boxes only, no letters, sized for ${form.zoneEcritureLangue}.`;
    case "MATH_COUNTING":
      return `Counting activity using groups of ${theme} objects, no numbers.`;
    case "MATH_ADDITION":
      return `Addition with grouped ${theme} objects, visual only, no numbers.`;
    case "MATH_SUBTRACTION":
      return `Subtraction with grouped ${theme} objects, visual only, no numbers.`;
    case "MATH_PATTERN":
      return `Pattern completion using ${theme} shapes, visual sequence, no numbers.`;
    case "MATH_SHAPES":
      return `Shape recognition using ${theme} objects, visual only, no numbers.`;
    case "MATH_TIME_READING":
      return `Time-reading activity using simple analog clocks without numbers, themed with ${theme}.`;
    case "MATH_MONEY":
      return `Money recognition using simple coins and items themed with ${theme}, no numbers.`;
    default:
      return `Worksheet activity themed around ${theme}.`;
  }
};

export function buildWorkbookPagePrompt(
  page: WorkbookPageSpec,
  form: WorkbookFormV1
): WorkbookPromptOutput {
  const universe = (form.universe ?? form.themePage ?? "FOREST");
  const paletteHint = getUniversePaletteHint(universe);
  const prompt = buildPrompt({
    templateId: "workbook",
    version: WORKBOOK_MASTER_PROMPT_VERSION,
    context: {
      variables: {
        ACTIVITY_LINE: activityPrompt(page.activityType, universe, form),
        UNIVERSE_LINE: `Universe: ${universe}.`,
        STYLE_FRAGMENT: "Black and white line art only.",
        SEASON_ADDON: resolveSeasonAddon(form),
        VISUAL_FLAGS: "",
        PASSIONS_LINE: "",
        LINE_ART_HINT: lineArtHint(form.lineArtStyle, form.agingMode),
        COMMON_RULES: `${paletteHint ? `Palette hint: ${paletteHint}.` : "Palette hint: neutral soft palette."} ${HARD_NO_TEXT} ${WORKBOOK_PRINT_SUFFIX}`
      }
    }
  });
  const languageBlock = outputLanguageBlock(form.languagePrimary ?? "fr");

  const qaHints: string[] = [];
  if (page.activityType === "MAZE") qaHints.push("Solvable path", "Single start and finish");
  if (page.activityType === "DIFFERENCE_GAME") qaHints.push("Exactly 7 differences");
  if (page.activityType === "DOT_TO_DOT") qaHints.push("No numbering", "Start dot larger");
  if (page.activityType === "TRACING_LETTERS")
    qaHints.push("Boxes only", "No letters", `Zone ${form.zoneEcritureLangue}`);

  return {
    index: page.pageIndex,
    typeActivite: page.activityType as TypeActivite,
    prompt: `${prompt}\n\n${languageBlock}`,
    negativePrompt: baseNegative,
    qaHints,
    isSolutionPage: false
  };
}

export function buildCorrectionPromptGrouped10(
  groupIndex: number,
  activities: WorkbookPageSpec[],
  form: WorkbookFormV1
): WorkbookPromptOutput {
  const universe = (form.universe ?? form.themePage ?? "FOREST");
  const paletteHint = getUniversePaletteHint(universe);
  const activityLines = activities
    .map((activity) => activityPrompt(activity.activityType, universe, form))
    .join(" ");
  const covers = activities.map((activity) => activity.pageIndex);
  const prompt = buildPrompt({
    templateId: "workbook",
    version: WORKBOOK_MASTER_PROMPT_VERSION,
    context: {
      variables: {
        ACTIVITY_LINE: "Grouped corrections page covering five activities.",
        UNIVERSE_LINE: `Universe: ${universe}.`,
        STYLE_FRAGMENT: "Black and white line art only.",
        SEASON_ADDON: resolveSeasonAddon(form),
        VISUAL_FLAGS:
          "Show solution paths clearly (maze path bold, differences circled, dot-to-dot completed).",
        PASSIONS_LINE: activityLines,
        LINE_ART_HINT: lineArtHint(form.lineArtStyle, form.agingMode),
        COMMON_RULES: `${paletteHint ? `Palette hint: ${paletteHint}.` : "Palette hint: neutral soft palette."} ${HARD_NO_TEXT} ${WORKBOOK_PRINT_SUFFIX}`
      }
    }
  });
  const languageBlock = outputLanguageBlock(form.languagePrimary ?? "fr");
  return {
    index: groupIndex,
    typeActivite: "CORRECTIONS_GROUP",
    prompt: `${prompt}\n\n${languageBlock}`,
    negativePrompt: baseNegative,
    qaHints: ["Grouped corrections", "No text", "Line art only"],
    isSolutionPage: true,
    solutionFor: covers
  };
}

export function buildCorrectionPromptPerPage(
  activity: WorkbookPageSpec,
  form: WorkbookFormV1
): WorkbookPromptOutput {
  const universe = (form.universe ?? form.themePage ?? "FOREST");
  const paletteHint = getUniversePaletteHint(universe);
  const prompt = buildPrompt({
    templateId: "workbook",
    version: WORKBOOK_MASTER_PROMPT_VERSION,
    context: {
      variables: {
        ACTIVITY_LINE: "Corrections page for a single activity.",
        UNIVERSE_LINE: activityPrompt(activity.activityType, universe, form),
        STYLE_FRAGMENT: "Black and white line art only.",
        SEASON_ADDON: resolveSeasonAddon(form),
        VISUAL_FLAGS: "Show the correct solution clearly.",
        PASSIONS_LINE: "",
        LINE_ART_HINT: lineArtHint(form.lineArtStyle, form.agingMode),
        COMMON_RULES: `${paletteHint ? `Palette hint: ${paletteHint}.` : "Palette hint: neutral soft palette."} ${HARD_NO_TEXT} ${WORKBOOK_PRINT_SUFFIX}`
      }
    }
  });
  const languageBlock = outputLanguageBlock(form.languagePrimary ?? "fr");
  return {
    index: activity.pageIndex,
    typeActivite: "CORRECTIONS_PAGE",
    prompt: `${prompt}\n\n${languageBlock}`,
    negativePrompt: baseNegative,
    qaHints: ["Per-page correction", "No text", "Line art only"],
    isSolutionPage: true,
    solutionFor: [activity.pageIndex]
  };
}

export function buildWorkbookPrompts(plan: WorkbookPlanV1, form: WorkbookFormV1) {
  const activities = plan.pages.map((page) => buildWorkbookPagePrompt(page, form));
  const solutions =
    plan.answerSheetMode === "perPage50"
      ? plan.pages.map((page) => buildCorrectionPromptPerPage(page, form))
      : plan.corrections.map((group) => {
          const slice = plan.pages.filter((p) => group.coversPages.includes(p.pageIndex));
          return buildCorrectionPromptGrouped10(group.index, slice, form);
        });
  return {
    activities,
    solutions,
    promptTemplate: "workbook",
    promptVersion: WORKBOOK_MASTER_PROMPT_VERSION
  };
}

