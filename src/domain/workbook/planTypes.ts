import { z } from "zod";

export const ActivityTypeEnum = z.enum([
  "Coloring page",
  "Maze",
  "Dot-to-dot",
  "Difference game",
  "Tracing letters",
  "COLORING_PAGE",
  "MAZE",
  "DOT_TO_DOT",
  "DIFFERENCE_GAME",
  "TRACING_LETTERS",
  "MATH_COUNTING",
  "MATH_ADDITION",
  "MATH_SUBTRACTION",
  "MATH_PATTERN",
  "MATH_SHAPES",
  "MATH_TIME_READING",
  "MATH_MONEY",
  "CORRECTIONS_GROUP",
  "CORRECTIONS_PAGE"
]);

export type TypeActivite = z.infer<typeof ActivityTypeEnum>;

export const AgingModeEnum = z.enum(["COCON", "ACTION", "HEROIQUE"]);
export type AgingMode = z.infer<typeof AgingModeEnum>;

export const workbookPagePlanSchema = z
  .object({
    index: z.number().int().min(1),
    typeActivite: ActivityTypeEnum,
    themePage: z.string().min(1),
    passionsToIntegrate: z.array(z.string()),
    includeAvatar: z.boolean(),
    includeDoudouGuide: z.boolean(),
    includePet: z.boolean(),
    includeWritingBoxes: z.boolean(),
    isFinalVictoryPage: z.boolean()
  })
  .strict();

export const workbookPlanSchema = z
  .object({
    totalPages: z.number().int().min(1),
    agingMode: AgingModeEnum,
    answerSheetMode: z.enum(["grouped10", "perPage50"]),
    pages: z.array(workbookPagePlanSchema),
    solutions: z
      .array(
        z
          .object({
            index: z.number().int().min(1),
            coversPages: z.array(z.number().int().min(1))
          })
          .strict()
      )
      .default([])
  })
  .strict();

export type WorkbookPagePlan = z.infer<typeof workbookPagePlanSchema>;
export type WorkbookPlan = z.infer<typeof workbookPlanSchema>;
