import { UNIVERSE_IDS, type UniverseId } from "./universe.js";

export const WORKBOOK_AGING_MODE_IDS = ["COCON", "ACTION", "HEROIQUE"] as const;
export type WorkbookAgingMode = (typeof WORKBOOK_AGING_MODE_IDS)[number];

export const WORKBOOK_LANGUAGE_PRIMARY_IDS = ["fr", "en", "es", "ar", "zh"] as const;
export type WorkbookLanguagePrimary = (typeof WORKBOOK_LANGUAGE_PRIMARY_IDS)[number];

export const WORKBOOK_ANSWER_SHEET_MODE_IDS = ["grouped10", "perPage50"] as const;
export type WorkbookAnswerSheetMode = (typeof WORKBOOK_ANSWER_SHEET_MODE_IDS)[number];

export const WORKBOOK_CORRECTION_POLICY_IDS = [
  "auto_by_aging",
  "force_grouped10",
  "force_perPage50"
] as const;
export type WorkbookCorrectionPolicy = (typeof WORKBOOK_CORRECTION_POLICY_IDS)[number];

export const WORKBOOK_COMPLEXITY_LEVEL_IDS = ["SIMPLE", "MEDIUM", "COMPLEX"] as const;
export type WorkbookComplexityLevel = (typeof WORKBOOK_COMPLEXITY_LEVEL_IDS)[number];

export const WORKBOOK_LINE_ART_STYLE_IDS = ["LINE_ART_BOLD", "LINE_ART_MEDIUM", "LINE_ART_FINE"] as const;
export type WorkbookLineArtStyle = (typeof WORKBOOK_LINE_ART_STYLE_IDS)[number];

export const WORKBOOK_THEME_PAGE_IDS = UNIVERSE_IDS;
export type WorkbookThemePage = UniverseId;
export type WorkbookUniverseId = UniverseId;

export const WORKBOOK_DASHBOARD_QR_PLACEMENT_IDS = ["end", "inside_cover", "both"] as const;
export type WorkbookDashboardQrPlacement = (typeof WORKBOOK_DASHBOARD_QR_PLACEMENT_IDS)[number];

export const WORKBOOK_ZONE_ECRITURE_LANGUE_IDS = ["none", "latin", "ar", "zh"] as const;
export type WorkbookZoneEcritureLangue = (typeof WORKBOOK_ZONE_ECRITURE_LANGUE_IDS)[number];

export const WORKBOOK_ACTIVITY_TYPE_IDS = [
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
  "MATH_MONEY"
] as const;
export type WorkbookActivityType = (typeof WORKBOOK_ACTIVITY_TYPE_IDS)[number];
