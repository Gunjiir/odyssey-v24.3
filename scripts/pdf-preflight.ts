import { writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { generateBookPdf, generateActivityPdf, generateCorrectionsPdf } from "../src/pdf/pdfGenerator.js";

function nowStamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function run() {
  const outDir = path.join(os.tmpdir(), "odyssey-preflight");
  await mkdir(outDir, { recursive: true });
  const stamp = nowStamp();

  const bookPdf = await generateBookPdf({
    title: "Preflight",
    storyPages: [{ page: 1, text: "Page test" }],
    imageResults: [],
    totalPages: 24
  });
  const workbookPdf = await generateActivityPdf({
    title: "Preflight",
    activityPages: [{ page: 1, instructions: "Test" }],
    imageResults: []
  });
  const correctionsPdf = await generateCorrectionsPdf({
    title: "Preflight",
    corrections: [{ page: 1, solution: "OK" }]
  });

  const bookPath = path.join(outDir, `book-preflight-${stamp}.pdf`);
  const workbookPath = path.join(outDir, `workbook-preflight-${stamp}.pdf`);
  const correctionsPath = path.join(outDir, `corrections-preflight-${stamp}.pdf`);

  await Promise.all([
    writeFile(bookPath, bookPdf),
    writeFile(workbookPath, workbookPdf),
    writeFile(correctionsPath, correctionsPdf)
  ]);

  console.log(
    JSON.stringify({
      ok: true,
      files: { book: bookPath, workbook: workbookPath, corrections: correctionsPath }
    })
  );
}

run().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
