import { PDFDocument } from "pdf-lib";

export async function mergePdfBuffers(parts: readonly Uint8Array[]): Promise<Buffer> {
  if (!Array.isArray(parts) || parts.length === 0) {
    throw new Error("PDF_MERGE_INPUT_EMPTY");
  }
  const merged = await PDFDocument.create();
  for (const part of parts) {
    const src = await PDFDocument.load(part);
    const pages = await merged.copyPages(src, src.getPageIndices());
    for (const page of pages) {
      merged.addPage(page);
    }
  }
  const bytes = await merged.save();
  return Buffer.from(bytes);
}
