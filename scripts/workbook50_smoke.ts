import { buildWorkbookPlan } from "../src/domain/workbook/planBuilder.js";

const plan = buildWorkbookPlan({
  childAge: 7,
  agingMode: "ACTION",
  universeCategory: "space",
  passions: ["music", "sports"],
  languagePrimary: "fr",
  includeTracing: true,
  totalPages: 50,
  answerSheetMode: "grouped10"
});

console.log("totalPages:", plan.totalPages);
console.log("solutions:", plan.solutions.length);
console.log("lastPage:", plan.pages[plan.pages.length - 1]?.index);
console.log("answerSheetMode:", plan.answerSheetMode);

