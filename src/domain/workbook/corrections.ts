import type { AgingMode } from "./planTypes.js";
import type { WorkbookCorrectionPolicyId, AnswerSheetModeId } from "../catalogs/workbook.js";

export function computeAnswerSheetMode(
  agingMode: AgingMode,
  policy: WorkbookCorrectionPolicyId = "auto_by_aging"
): AnswerSheetModeId {
  if (policy === "force_grouped10") return "grouped10";
  if (policy === "force_perPage50") return "perPage50";

  if (agingMode === "COCON") return "grouped10";
  if (agingMode === "HEROIQUE") return "perPage50";
  return "grouped10";
}


