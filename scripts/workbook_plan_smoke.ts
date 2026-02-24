import { workbookFormSchema } from "../src/domain/contracts/workbookForm.schema.js";
import { generateWorkbookPlan } from "../src/domain/workbook/plan.js";
import { computeAnswerSheetMode, validateActivityTypeAllowed } from "../src/domain/workbook/rules.js";
import { getUniversePaletteHint } from "../src/domain/catalogs/universePalettes.js";
import { PRINT } from "../src/domain/catalogs/printRules.js";

const samples = [
  { agingMode: "COCON", universe: "FOREST" },
  { agingMode: "ACTION", universe: "SPACE" },
  { agingMode: "HEROIQUE", universe: "OCEAN" }
];

for (const sample of samples) {
  const form = workbookFormSchema.parse({
    totalPages: 50,
    agingMode: sample.agingMode,
    languagePrimary: "fr",
    universe: sample.universe,
    lineArtStyle: sample.agingMode === "COCON" ? "LINE_ART_BOLD" : sample.agingMode === "HEROIQUE" ? "LINE_ART_FINE" : "LINE_ART_MEDIUM",
    zoneEcritureLangue: "latin",
    correctionPolicy: "auto_by_aging",
    dashboard: { enabled: true, qrPlacement: "end" }
  });

  const plan = generateWorkbookPlan(form, `order-${sample.agingMode.toLowerCase()}`);
  const mathCount = plan.pages.filter((p) => p.activityType.startsWith("MATH_")).length;
  const forbidden = plan.pages.filter((p) => {
    try {
      validateActivityTypeAllowed(form.agingMode, p.activityType);
      return false;
    } catch {
      return true;
    }
  });

  console.log(`\nSample ${sample.agingMode}`);
  console.log("total pages:", plan.pages.length);
  console.log("math pages:", mathCount);
  console.log("answerSheetMode:", plan.answerSheetMode);
  console.log("expected auto:", computeAnswerSheetMode(form.agingMode, "auto_by_aging"));
  console.log("forbidden activities:", forbidden.length);
  console.log("palette hint:", getUniversePaletteHint(form.universe));
  console.log("print spec:", PRINT.workbook);
  if (plan.pages.length !== 50) {
    console.error("ERROR: plan must have 50 pages");
  }
  if (mathCount < 8 || mathCount > 12) {
    console.error("WARNING: math pages count outside expected range ~10");
  }
  if (forbidden.length) {
    console.error("ERROR: forbidden activities detected", forbidden.map((p) => p.activityType));
  }
}

