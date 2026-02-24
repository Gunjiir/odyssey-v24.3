import { VISUAL_STYLES } from "../src/domain/styles/visualStyles.js";
import { styleToBookPrompt } from "../src/domain/styles/styleFragments.js";
import { styleToWorkbookPrompt } from "../src/domain/styles/workbookStyleFragments.js";

const rows = VISUAL_STYLES.map((style) => ({
  id: style.id,
  book: styleToBookPrompt(style.id),
  workbook: styleToWorkbookPrompt(style.id)
}));

console.log(JSON.stringify(rows, null, 2));

