import { z } from "zod";
import {
  WORKBOOK_AGING_MODE_IDS,
  WORKBOOK_LANGUAGE_PRIMARY_IDS,
  WORKBOOK_ANSWER_SHEET_MODE_IDS,
  WORKBOOK_CORRECTION_POLICY_IDS,
  WORKBOOK_LINE_ART_STYLE_IDS,
  WORKBOOK_DASHBOARD_QR_PLACEMENT_IDS,
  WORKBOOK_ZONE_ECRITURE_LANGUE_IDS
} from "../catalogs/workbookEnums.js";
import { universeSchema } from "../catalogs/universe.js";

export const agingModeSchema = z.enum(WORKBOOK_AGING_MODE_IDS);
export const languagePrimarySchema = z.enum(WORKBOOK_LANGUAGE_PRIMARY_IDS);
export const answerSheetModeSchema = z.enum(WORKBOOK_ANSWER_SHEET_MODE_IDS);
export const correctionPolicySchema = z.enum(WORKBOOK_CORRECTION_POLICY_IDS);
export const lineArtStyleSchema = z.enum(WORKBOOK_LINE_ART_STYLE_IDS);
export const universeSchemaLocal = universeSchema;
export const dashboardQrPlacementSchema = z.enum(WORKBOOK_DASHBOARD_QR_PLACEMENT_IDS);
export const zoneEcritureLangueSchema = z.enum(WORKBOOK_ZONE_ECRITURE_LANGUE_IDS);

export const workbookDashboardSchema = z
  .object({
    enabled: z.boolean().default(true),
    qrPlacement: dashboardQrPlacementSchema.default("end")
  })
  .strict();

export const workbookFormSchema = z
  .object({
    totalPages: z.literal(50),
    agingMode: agingModeSchema,
    languagePrimary: languagePrimarySchema,
    universe: universeSchemaLocal.optional(),
    themePage: universeSchemaLocal.optional(),
    lineArtStyle: lineArtStyleSchema,
    zoneEcritureLangue: zoneEcritureLangueSchema,
    correctionPolicy: correctionPolicySchema.default("auto_by_aging"),
    answerSheetMode: answerSheetModeSchema.optional(),
    activitiesPlan: z.array(z.unknown()).optional(),
    dashboard: workbookDashboardSchema.default({ enabled: true, qrPlacement: "end" })
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.universe && !data.themePage) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["universe"],
        message: "universe or themePage is required"
      });
    }
  });

export type WorkbookFormV1 = z.infer<typeof workbookFormSchema>;


