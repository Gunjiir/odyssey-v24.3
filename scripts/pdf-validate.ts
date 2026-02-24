import { generateBookPdf, generateActivityPdf, generateCorrectionsPdf } from "../src/pdf/pdfGenerator.js";
import { renderBookA5Html } from "../src/pdf/templates/bookA5.js";
import { renderActivityA4Html } from "../src/pdf/templates/activityA4.js";
import { renderCorrectionsA4Html } from "../src/pdf/templates/correctionsA4.js";
import {
  BOOK_INTERIOR_SPEC,
  WORKBOOK_INTERIOR_SPEC,
  mmToPt,
  pageSizeWithBleedMm
} from "../src/domain/pdf/spec.js";

function extractMediaBox(buffer: Buffer): { width: number; height: number } | null {
  const text = buffer.toString("latin1");
  const match = text.match(/\/MediaBox\\s*\\[\\s*(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s+(\\d+(?:\\.\\d+)?)\\s*\\]/);
  if (!match) return null;
  const x0 = Number(match[1]);
  const y0 = Number(match[2]);
  const x1 = Number(match[3]);
  const y1 = Number(match[4]);
  return { width: x1 - x0, height: y1 - y0 };
}

function assertWithin(actual: number, expected: number, tolerance = 2) {
  const delta = Math.abs(actual - expected);
  if (delta > tolerance) {
    throw new Error(`Expected ${expected}±${tolerance}, got ${actual}`);
  }
}

async function run() {
  const bookPages = [{ page: 1, text: "Page test" }];
  const activityPages = [{ page: 1, instructions: "Test" }];
  const corrections = [{ page: 1, solution: "OK" }];

  const bookPdf = await generateBookPdf({
    title: "Test",
    storyPages: bookPages,
    imageResults: [],
    totalPages: 24
  });
  const workbookPdf = await generateActivityPdf({
    title: "Test",
    activityPages,
    imageResults: []
  });
  const correctionsPdf = await generateCorrectionsPdf({
    title: "Corrections",
    corrections
  });

  const bookSize = pageSizeWithBleedMm(BOOK_INTERIOR_SPEC.trimMm, BOOK_INTERIOR_SPEC.bleedMm);
  const workbookSize = pageSizeWithBleedMm(
    WORKBOOK_INTERIOR_SPEC.trimMm,
    WORKBOOK_INTERIOR_SPEC.bleedMm
  );

  const bookBox = extractMediaBox(bookPdf);
  const workbookBox = extractMediaBox(workbookPdf);
  const correctionsBox = extractMediaBox(correctionsPdf);

  if (!bookBox || !workbookBox || !correctionsBox) {
    throw new Error("Unable to parse PDF MediaBox");
  }

  assertWithin(bookBox.width, mmToPt(bookSize.width));
  assertWithin(bookBox.height, mmToPt(bookSize.height));
  assertWithin(workbookBox.width, mmToPt(workbookSize.width));
  assertWithin(workbookBox.height, mmToPt(workbookSize.height));
  assertWithin(correctionsBox.width, mmToPt(workbookSize.width));
  assertWithin(correctionsBox.height, mmToPt(workbookSize.height));

  const bookHtml = renderBookA5Html({
    pages: bookPages,
    imageByPage: new Map(),
    padToTotalPages: 24
  });
  const activityHtml = renderActivityA4Html({
    pages: activityPages,
    imageByPage: new Map()
  });
  const correctionsHtml = renderCorrectionsA4Html({
    corrections
  });

  const bookMargin = BOOK_INTERIOR_SPEC.safeMarginMm + BOOK_INTERIOR_SPEC.bleedMm;
  const workbookMargin = WORKBOOK_INTERIOR_SPEC.safeMarginMm + WORKBOOK_INTERIOR_SPEC.bleedMm;
  if (!bookHtml.includes(`margin: ${bookMargin}mm`)) {
    throw new Error("Book safe margin not found in template");
  }
  if (!activityHtml.includes(`margin: ${workbookMargin}mm`)) {
    throw new Error("Workbook safe margin not found in template");
  }
  if (!correctionsHtml.includes(`margin: ${workbookMargin}mm`)) {
    throw new Error("Corrections safe margin not found in template");
  }

  console.log(
    JSON.stringify({
      ok: true,
      book: { widthPt: bookBox.width, heightPt: bookBox.height },
      workbook: { widthPt: workbookBox.width, heightPt: workbookBox.height }
    })
  );
}

run().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
