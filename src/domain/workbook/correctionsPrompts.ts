import type { WorkbookPagePlan, TypeActivite, AgingMode } from "./planTypes.js";
import type { AnswerSheetModeId, WorkbookLineArtStyleId } from "../catalogs/workbook.js";
import { HARD_NO_TEXT, WORKBOOK_PRINT_SUFFIX } from "../styles/hardRules.js";

type CorrectionBase = {
  universeCategory: string;
  agingMode: AgingMode;
  lineArtStyle: WorkbookLineArtStyleId;
};

type GroupedArgs = CorrectionBase & {
  index: number;
  activitiesSlice: WorkbookPagePlan[];
};

type PerPageArgs = CorrectionBase & {
  activity: WorkbookPagePlan;
};

const lineWeightByAge: Record<AgingMode, string> = {
  COCON: "Very thick bold outlines, large simple strokes.",
  ACTION: "Medium bold outlines, clear readable strokes.",
  HEROIQUE: "Fine but crisp outlines, detailed yet clean."
};

const baseConstraints = [
  "Black and white line art only",
  "Pure white background",
  "No shading, no gray fills, no colors",
  HARD_NO_TEXT,
  WORKBOOK_PRINT_SUFFIX
].join(", ");

const activitySolutionLine = (activity: WorkbookPagePlan) => {
  switch (activity.typeActivite) {
    case "Maze":
      return "Show the maze with the correct path traced clearly as a bold line. Single start and finish icons only.";
    case "Difference game":
      return "Two side-by-side scenes with exactly 7 differences circled using small clean circles. No numbers.";
    case "Dot-to-dot":
      return "Completed dot-to-dot outline; dots remain visible and connected. No numbering.";
    case "Tracing letters":
      return "Tracing boxes with perfect guide strokes inside the boxes only; no letters.";
    case "Coloring page":
      return "Solution outlines highlighting the correct shapes in a clear bold contour.";
    default:
      return "Clear solution overlay in line art.";
  }
};

const lineArtAccent = (style: WorkbookLineArtStyleId) => {
  switch (style) {
    case "worksheet_clean_comic":
      return "Clean comic-style outline, rounded corners.";
    case "worksheet_doodle_clean":
      return "Playful doodle-style lines but still clean and printable.";
    case "worksheet_bw":
    default:
      return "Simple worksheet line art, very clean.";
  }
};

export function buildGroupedCorrectionPagePrompt(args: GroupedArgs) {
  const pageThemes = args.activitiesSlice.map((a) => a.themePage).join("; ");
  const activityHints = args.activitiesSlice.map(activitySolutionLine).join(" ");
  const solutionFor = args.activitiesSlice.map((activity) => activity.index);
  return {
    index: args.index,
    solutionFor,
    prompt: [
      "Grouped corrections page covering five activities.",
      `Themes: ${pageThemes}.`,
      activityHints,
      `Universe: ${args.universeCategory}.`,
      lineWeightByAge[args.agingMode],
      lineArtAccent(args.lineArtStyle),
      baseConstraints
    ].join(" "),
    negativePrompt: "text, letters, numbers, watermark, logo, signature, color, shading",
    qaHints: ["Grouped corrections", "No text", "High contrast line art"]
  };
}

export function buildPerPageCorrectionPrompt(args: PerPageArgs) {
  return {
    index: args.activity.index,
    solutionFor: [args.activity.index],
    prompt: [
      "Corrections page for a single activity.",
      `Activity: ${args.activity.typeActivite}.`,
      `Theme: ${args.activity.themePage}.`,
      activitySolutionLine(args.activity),
      `Universe: ${args.universeCategory}.`,
      lineWeightByAge[args.agingMode],
      lineArtAccent(args.lineArtStyle),
      baseConstraints
    ].join(" "),
    negativePrompt: "text, letters, numbers, watermark, logo, signature, color, shading",
    qaHints: ["Per-page correction", "No text", "Line art only"]
  };
}

export function buildCorrectionsPrompts(params: {
  mode: AnswerSheetModeId;
  activities: WorkbookPagePlan[];
  universeCategory: string;
  agingMode: AgingMode;
  lineArtStyle: WorkbookLineArtStyleId;
}) {
  if (params.mode === "perPage50") {
    return params.activities.map((activity) =>
      buildPerPageCorrectionPrompt({
        activity,
        universeCategory: params.universeCategory,
        agingMode: params.agingMode,
        lineArtStyle: params.lineArtStyle
      })
    );
  }

  const grouped: ReturnType<typeof buildGroupedCorrectionPagePrompt>[] = [];
  for (let i = 0; i < 10; i += 1) {
    const slice = params.activities.slice(i * 5, i * 5 + 5);
    grouped.push(
      buildGroupedCorrectionPagePrompt({
        index: i + 1,
        activitiesSlice: slice,
        universeCategory: params.universeCategory,
        agingMode: params.agingMode,
        lineArtStyle: params.lineArtStyle
      })
    );
  }
  return grouped;
}


