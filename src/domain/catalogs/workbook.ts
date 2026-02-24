import { z } from "zod";

export const WORKBOOK_ACTIVITY_IDS = [
  "Coloring page",
  "Maze",
  "Dot-to-dot",
  "Difference game",
  "Tracing letters"
] as const;
export type WorkbookActivityId = (typeof WORKBOOK_ACTIVITY_IDS)[number];
export const workbookActivitySchema = z.enum(WORKBOOK_ACTIVITY_IDS);
export const WORKBOOK_ACTIVITIES = [
  { id: "Coloring page", labelFr: "Coloriage" },
  { id: "Maze", labelFr: "Labyrinthe" },
  { id: "Dot-to-dot", labelFr: "Points a relier" },
  { id: "Difference game", labelFr: "Jeu des differences" },
  { id: "Tracing letters", labelFr: "Ecriture tracee" }
] as const;

export const WORKBOOK_COMPLEXITY_IDS = ["easy_bold", "medium_detail", "hard_fine"] as const;
export type WorkbookComplexityId = (typeof WORKBOOK_COMPLEXITY_IDS)[number];
export const workbookComplexitySchema = z.enum(WORKBOOK_COMPLEXITY_IDS);
export const WORKBOOK_COMPLEXITIES = [
  { id: "easy_bold", labelFr: "Facile gras" },
  { id: "medium_detail", labelFr: "Moyen detail" },
  { id: "hard_fine", labelFr: "Difficile fin" }
] as const;

export const WORKBOOK_LINE_ART_STYLE_IDS = ["worksheet_bw", "worksheet_clean_comic", "worksheet_doodle_clean"] as const;
export type WorkbookLineArtStyleId = (typeof WORKBOOK_LINE_ART_STYLE_IDS)[number];
export const workbookLineArtStyleSchema = z.enum(WORKBOOK_LINE_ART_STYLE_IDS);
export const WORKBOOK_LINE_ART_STYLES = [
  { id: "worksheet_bw", labelFr: "Noir et blanc" },
  { id: "worksheet_clean_comic", labelFr: "Comic propre" },
  { id: "worksheet_doodle_clean", labelFr: "Doodle propre" }
] as const;

export const workbookZoneEcritureLangueSchema = z.boolean();

export const WORKBOOK_PAGE_COUNT_IDS = [50] as const;
export type WorkbookPageCountId = (typeof WORKBOOK_PAGE_COUNT_IDS)[number];
export const workbookPageCountSchema = z.enum(
  WORKBOOK_PAGE_COUNT_IDS.map(String) as [string, ...string[]]
).transform((v) => Number(v) as WorkbookPageCountId);
export const WORKBOOK_PAGE_COUNTS = [{ id: 50, labelFr: "50 pages" }] as const;

export const ANSWER_SHEET_MODE_IDS = ["grouped10", "perPage50"] as const;
export type AnswerSheetModeId = (typeof ANSWER_SHEET_MODE_IDS)[number];
export const answerSheetModeSchema = z.enum(ANSWER_SHEET_MODE_IDS);
export const ANSWER_SHEET_MODES = [
  { id: "grouped10", labelFr: "10 pages corrigees" },
  { id: "perPage50", labelFr: "1 corrige par page" }
] as const;

export const WORKBOOK_CORRECTION_POLICY_IDS = [
  "auto_by_aging",
  "force_grouped10",
  "force_perPage50"
] as const;
export type WorkbookCorrectionPolicyId = (typeof WORKBOOK_CORRECTION_POLICY_IDS)[number];
export const workbookCorrectionPolicySchema = z.enum(WORKBOOK_CORRECTION_POLICY_IDS);
export const WORKBOOK_CORRECTION_POLICIES = [
  { id: "auto_by_aging", labelFr: "Auto selon age" },
  { id: "force_grouped10", labelFr: "Forcer 10 pages corrigees" },
  { id: "force_perPage50", labelFr: "Forcer 50 pages corrigees" }
] as const;
