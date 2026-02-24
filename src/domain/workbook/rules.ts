import type { WorkbookFormV1 } from "../contracts/workbookForm.schema.js";
import { workbookFormSchema } from "../contracts/workbookForm.schema.js";
import type {
  WorkbookAgingMode,
  WorkbookActivityType,
  WorkbookCorrectionPolicy,
  WorkbookAnswerSheetMode,
  WorkbookComplexityLevel,
  WorkbookLineArtStyle,
  WorkbookZoneEcritureLangue
} from "../catalogs/workbookEnums.js";

export function computeComplexityLevel(agingMode: WorkbookAgingMode): WorkbookComplexityLevel {
  if (agingMode === "COCON") return "SIMPLE";
  if (agingMode === "HEROIQUE") return "COMPLEX";
  return "MEDIUM";
}

export function computeDefaultLineArtStyle(agingMode: WorkbookAgingMode): WorkbookLineArtStyle {
  if (agingMode === "COCON") return "LINE_ART_BOLD";
  if (agingMode === "HEROIQUE") return "LINE_ART_FINE";
  return "LINE_ART_MEDIUM";
}

export function computeAnswerSheetMode(
  agingMode: WorkbookAgingMode,
  policy: WorkbookCorrectionPolicy
): WorkbookAnswerSheetMode {
  if (policy === "force_grouped10") return "grouped10";
  if (policy === "force_perPage50") return "perPage50";
  if (agingMode === "HEROIQUE") return "perPage50";
  return "grouped10";
}

export function validateActivityTypeAllowed(
  agingMode: WorkbookAgingMode,
  activityType: WorkbookActivityType
) {
  if (agingMode === "COCON" && (activityType === "MATH_TIME_READING" || activityType === "MATH_MONEY")) {
    throw new Error(`Activity ${activityType} not allowed for COCON`);
  }
  if (agingMode === "ACTION" && activityType === "MATH_MONEY") {
    throw new Error(`Activity ${activityType} not allowed for ACTION`);
  }
}

export function validateZoneEcritureLangue(
  languagePrimary: WorkbookFormV1["languagePrimary"],
  zoneEcritureLangue: WorkbookZoneEcritureLangue,
  activities: WorkbookActivityType[]
) {
  const hasTracing = activities.includes("TRACING_LETTERS");
  if (!hasTracing) return;
  if (languagePrimary === "ar" && zoneEcritureLangue !== "ar") {
    throw new Error("zoneEcritureLangue must be 'ar' when languagePrimary=ar and tracing is present");
  }
  if (languagePrimary === "zh" && zoneEcritureLangue !== "zh") {
    throw new Error("zoneEcritureLangue must be 'zh' when languagePrimary=zh and tracing is present");
  }
}

export function validateWorkbookFormOrThrow(raw: unknown): WorkbookFormV1 {
  const parsed = workbookFormSchema.parse(raw);
  if (parsed.totalPages !== 50) {
    throw new Error("totalPages must be 50");
  }
  return parsed;
}



