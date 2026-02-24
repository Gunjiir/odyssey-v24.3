import { buildWorkbookPlan } from "../src/domain/workbook/planBuilder.js";
import { computeAnswerSheetMode } from "../src/domain/workbook/corrections.js";

const agingMode: "COCON" | "ACTION" | "HEROIQUE" = "ACTION";
const answerSheetMode = computeAnswerSheetMode(agingMode, "auto_by_aging");

const plan = buildWorkbookPlan({
  childAge: 7,
  agingMode,
  universeCategory: "space",
  passions: ["music", "sports"],
  languagePrimary: "fr",
  includeTracing: true,
  totalPages: 50,
  answerSheetMode
});

const coverPages = 1;
const correctionsStartPage = coverPages + plan.pages.length + 1;
const totalPages =
  coverPages + plan.pages.length + 1 + plan.solutions.length;

console.log("answerSheetMode:", plan.answerSheetMode);
console.log("activities:", plan.pages.length);
console.log("solutions:", plan.solutions.length);
console.log("correctionsStartPage:", correctionsStartPage);
console.log("totalPagesExpected:", totalPages);

