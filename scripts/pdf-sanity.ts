import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { generateBookPdf } from "../src/pdf/pdfGenerator.js";

async function main() {
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (message?: any, ...rest: any[]) => {
    warnings.push(String(message ?? ""));
    originalWarn(message, ...rest);
  };

  const storyPages = Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text: idx === 0 ? "Ce livre appartient à : Éléonore." : "Une scène douce pour D’Angelo."
  }));
  const imageResults = storyPages.map((p) => ({ page: p.page, url: null }));
  const buffer = await generateBookPdf({
    title: "Éléonore",
    storyPages,
    imageResults,
    childAge: 7
  });
  if (!buffer || buffer.length === 0) {
    throw new Error("PDF buffer is empty");
  }

  const outDir = resolve(process.cwd(), ".tmp");
  mkdirSync(outDir, { recursive: true });
  const outPath = resolve(outDir, "pdf-sanity.pdf");
  writeFileSync(outPath, buffer);

  const sizeKb = Math.round(buffer.length / 1024);
  if (sizeKb < 10) {
    throw new Error(`PDF too small (${sizeKb} KB)`);
  }

  if (warnings.some((msg) => msg.toLowerCase().includes("glyph"))) {
    throw new Error("Missing glyph warning detected");
  }

  console.log(`pdf:sanity ok (${sizeKb} KB)`);
}

main().catch((err) => {
  console.error(err?.message ?? err);
  process.exit(1);
});
