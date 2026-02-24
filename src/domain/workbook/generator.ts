import { z } from "zod";
import { ActivityTypeEnum, AgingModeEnum } from "./planTypes.js";
import { styleToWorkbookPrompt } from "../styles/workbookStyleFragments.js";
import { HARD_NO_TEXT, WORKBOOK_PRINT_SUFFIX } from "../styles/hardRules.js";
import { visualStyleIdSchema } from "../styles/visualStyles.js";
import { seasonWorkbookAddon } from "../prompts/season.js";
import { outputLanguageBlock } from "../prompts/blocks/outputLanguageBlock.js";

export const workbookPromptInputSchema = z
  .object({
    index: z.number().int().min(1),
    typeActivite: ActivityTypeEnum,
    themePage: z.string().min(1),
    passionsToIntegrate: z.array(z.string()),
    includeAvatar: z.boolean(),
    includeDoudouGuide: z.boolean(),
    includePet: z.boolean(),
    includeWritingBoxes: z.boolean(),
    isFinalVictoryPage: z.boolean(),
    isSolutionPage: z.boolean().optional(),
    solutionFor: z.array(z.number().int().min(1)).optional(),
    universeCategory: z.string().min(1),
    agingMode: AgingModeEnum,
    languagePrimary: z.string().min(1),
    visualStyle: visualStyleIdSchema,
    seasonId: z.string().optional()
  })
  .strict();

export const workbookPromptOutputSchema = z
  .object({
    index: z.number().int().min(1),
    typeActivite: ActivityTypeEnum,
    prompt: z.string().min(1),
    negativePrompt: z.string().min(1),
    qaHints: z.array(z.string()),
    isSolutionPage: z.boolean().optional(),
    solutionFor: z.array(z.number().int().min(1)).optional()
  })
  .strict();

export type WorkbookPromptInput = z.infer<typeof workbookPromptInputSchema>;
export type WorkbookPromptOutput = z.infer<typeof workbookPromptOutputSchema>;

const baseNegative = [
  "text",
  "letters",
  "numbers",
  "captions",
  "logos",
  "watermark",
  "signature",
  "shading",
  "color fills",
  "gradients",
  "gore",
  "violence",
  "scary",
  "weapons"
].join(", ");

const passionsLine = (passions: string[]) =>
  passions.length ? `Include subtle visual cues for: ${passions.join(", ")}.` : "";

export function buildWorkbookPrompt(input: WorkbookPromptInput): WorkbookPromptOutput {
  const data = workbookPromptInputSchema.parse(input);

  const common = [
    HARD_NO_TEXT,
    WORKBOOK_PRINT_SUFFIX,
    "Thick outlines, large shapes, kid-friendly.",
    "No shading, no color fills, no gradients."
  ];
  const styleFragment = styleToWorkbookPrompt(data.visualStyle);

  const visuals: string[] = [];
  if (data.includeAvatar) visuals.push("Include the child hero character.");
  if (data.includeDoudouGuide) visuals.push("Include the comfort object as a guide.");
  if (data.includePet) visuals.push("Include the pet companion.");
  if (data.includeWritingBoxes) visuals.push("Add empty writing boxes only, no letters.");
  if (data.isFinalVictoryPage) {
    visuals.push("Include a large victory badge outline (blason) centered.");
  }

  const qaHints: string[] = [];
  let activityLine = "";

  switch (data.typeActivite) {
    case "Coloring page":
      activityLine = data.isSolutionPage
        ? `Solution sheet showing clear solution paths for activities ${data.solutionFor?.join(", ") ?? ""}.`
        : `Coloring page showing ${data.themePage}.`;
      qaHints.push("Thick outlines", "Large simple shapes", "No tiny details");
      break;
    case "Maze":
      activityLine = data.isSolutionPage
        ? `Maze solution overlay for ${data.themePage}.`
        : `Maze puzzle based on ${data.themePage}. Single solvable path with one start and one finish marked by simple icons (circle and star).`;
      qaHints.push("Single start and finish", "Solvable path", "No dead ends blocking");
      break;
    case "Dot-to-dot":
      activityLine = data.isSolutionPage
        ? `Dot-to-dot solution outline revealing ${data.themePage}.`
        : `Dot-to-dot puzzle that reveals ${data.themePage}. Use large spaced dots, with a larger start dot. No numbering.`;
      qaHints.push("Large spaced dots", "Start dot larger", "No numbering");
      break;
    case "Difference game":
      activityLine = data.isSolutionPage
        ? `Spot-the-difference solution highlights for ${data.themePage}.`
        : `Spot-the-difference game with two side-by-side scenes of ${data.themePage}. Exactly 7 differences, clear and visible.`;
      qaHints.push("Exactly 7 differences", "Two panels side-by-side", "Differences easy to spot");
      break;
    case "Tracing letters":
      activityLine = data.isSolutionPage
        ? `Tracing worksheet solution lines for ${data.themePage}.`
        : `Tracing worksheet with empty writing boxes beside ${data.themePage}.`;
      qaHints.push("Boxes only", "No letters", "Enough space to trace");
      break;
    default:
      activityLine = `Worksheet scene about ${data.themePage}.`;
  }

  const promptParts = [
    activityLine,
    `Universe: ${data.universeCategory}.`,
    styleFragment,
    seasonWorkbookAddon(data.seasonId as any),
    ...visuals,
    passionsLine(data.passionsToIntegrate),
    ...common,
    outputLanguageBlock(data.languagePrimary ?? "fr")
  ].filter(Boolean);

  return workbookPromptOutputSchema.parse({
    index: data.index,
    typeActivite: data.typeActivite,
    prompt: promptParts.join(" "),
    negativePrompt: baseNegative,
    qaHints,
    isSolutionPage: data.isSolutionPage ?? false,
    solutionFor: data.solutionFor
  });
}

