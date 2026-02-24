import { z } from "zod";
import { workbookPlanSchema, type WorkbookPlan } from "./planTypes.js";
import { visualStyleIdSchema } from "../styles/visualStyles.js";
import { buildWorkbookPrompt, workbookPromptOutputSchema, type WorkbookPromptOutput } from "./generator.js";
import { buildCorrectionsPrompts } from "./correctionsPrompts.js";
import { workbookLineArtStyleSchema } from "../catalogs/workbook.js";

export const workbookPromptContextSchema = z
  .object({
    childAge: z.number().int().min(3).max(12),
    agingMode: z.enum(["COCON", "ACTION", "HEROIQUE"]),
    universeCategory: z.string().min(1),
    passions: z.array(z.string()),
    languagePrimary: z.string().min(1),
    visualStyle: visualStyleIdSchema,
    lineArtStyle: workbookLineArtStyleSchema,
    seasonId: z.string().optional()
  })
  .strict();

export type WorkbookPromptContext = z.infer<typeof workbookPromptContextSchema>;

export function buildWorkbookPromptsFromPlan(
  input: WorkbookPromptContext,
  plan: WorkbookPlan
): { plan: WorkbookPlan; prompts: WorkbookPromptOutput[]; solutions: WorkbookPromptOutput[] } {
  const context = workbookPromptContextSchema.parse(input);
  const parsedPlan = workbookPlanSchema.parse(plan);

  const prompts = parsedPlan.pages.map((page) => {
    const prompt = buildWorkbookPrompt({
      index: page.index,
      typeActivite: page.typeActivite,
      themePage: page.themePage,
      passionsToIntegrate: page.passionsToIntegrate,
      includeAvatar: page.includeAvatar,
      includeDoudouGuide: page.includeDoudouGuide,
      includePet: page.includePet,
      includeWritingBoxes: page.includeWritingBoxes,
      isFinalVictoryPage: page.isFinalVictoryPage,
      universeCategory: context.universeCategory,
      agingMode: context.agingMode,
      languagePrimary: context.languagePrimary,
      visualStyle: context.visualStyle,
      seasonId: context.seasonId
    });

    const extraHints: string[] = [];
    if (page.typeActivite === "Maze") {
      extraHints.push("Ensure maze is solvable", "Exactly one start and one finish");
    }
    if (page.typeActivite === "Difference game") {
      extraHints.push("Exactly 7 differences", "Differences are clear");
    }
    if (page.typeActivite === "Dot-to-dot") {
      extraHints.push("No numbering", "Dots are spaced", "Start dot larger");
    }
    if (page.typeActivite === "Coloring page") {
      extraHints.push("Thick outlines", "Large shapes", "No shading");
    }
    if (page.typeActivite === "Tracing letters") {
      extraHints.push("Boxes only", "No letters", "Enough spacing");
    }

    return workbookPromptOutputSchema.parse({
      ...prompt,
      qaHints: Array.from(new Set([...prompt.qaHints, ...extraHints]))
    });
  });

  const rawCorrections = buildCorrectionsPrompts({
    mode: parsedPlan.answerSheetMode,
    activities: parsedPlan.pages,
    universeCategory: context.universeCategory,
    agingMode: context.agingMode,
    lineArtStyle: context.lineArtStyle
  });

  const solutions = rawCorrections.map((corr) =>
    workbookPromptOutputSchema.parse({
      index: corr.index,
      typeActivite: "Coloring page",
      prompt: corr.prompt,
      negativePrompt: corr.negativePrompt,
      qaHints: corr.qaHints,
      solutionFor: corr.solutionFor
    })
  );

  return { plan: parsedPlan, prompts, solutions };
}


