import { z } from "zod";
import {
  WORKBOOK_ACTIVITY_TYPE_IDS,
  WORKBOOK_ANSWER_SHEET_MODE_IDS,
  WORKBOOK_AGING_MODE_IDS,
  WORKBOOK_THEME_PAGE_IDS
} from "../catalogs/workbookEnums.js";

const pageSpecSchema = z
  .object({
    pageIndex: z.number().int().min(1).max(50),
    activityType: z.enum(WORKBOOK_ACTIVITY_TYPE_IDS),
    difficultyHints: z.array(z.string()),
    seed: z.number().int().nonnegative(),
    themePage: z.enum(WORKBOOK_THEME_PAGE_IDS),
    category: z.string().min(1),
    promptData: z
      .object({
        themePage: z.enum(WORKBOOK_THEME_PAGE_IDS),
        category: z.string().min(1)
      })
      .strict()
  })
  .strict();

const correctionSchema = z
  .object({
    index: z.number().int().min(1),
    coversPages: z.array(z.number().int().min(1).max(50)).min(1)
  })
  .strict();

export const workbookPlanSchema = z
  .object({
    totalPages: z.literal(50),
    agingMode: z.enum(WORKBOOK_AGING_MODE_IDS),
    answerSheetMode: z.enum(WORKBOOK_ANSWER_SHEET_MODE_IDS),
    pages: z.array(pageSpecSchema).length(50),
    corrections: z.array(correctionSchema).min(1)
  })
  .strict();


