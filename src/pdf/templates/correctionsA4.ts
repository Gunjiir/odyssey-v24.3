import { WORKBOOK_INTERIOR_SPEC } from "../../domain/pdf/spec.js";
import { getEmbeddedFontCss } from "./font.js";

type Correction = { page?: number; solution?: string };

function escapeHtml(input: string) {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function renderCorrectionsA4Html(params: {
  title?: string | null;
  corrections: Correction[];
  qrUrl?: string | null;
}) {
  const pageWidth = WORKBOOK_INTERIOR_SPEC.trimMm.width + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
  const pageHeight = WORKBOOK_INTERIOR_SPEC.trimMm.height + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
  const safe = WORKBOOK_INTERIOR_SPEC.safeMarginMm;
  const bleed = WORKBOOK_INTERIOR_SPEC.bleedMm;
  const safeTitle = params.title ? escapeHtml(params.title) : "Corrections";
  const fontCss = getEmbeddedFontCss();
  const chunks: Array<Correction[]> = [];
  for (let i = 0; i < params.corrections.length; i += 10) {
    chunks.push(params.corrections.slice(i, i + 10));
  }
  const lastPageIndex = chunks.length - 1;
  const pagesHtml = chunks
    .map((group, idx) => {
      const items = group
        .map((c, jdx) => {
          const pageNumber = c.page ?? idx * 10 + jdx + 46;
          const solution = typeof c.solution === "string" ? c.solution : "";
          return `<div class="item"><div class="item-title">Page ${pageNumber}</div><div class="item-body">${escapeHtml(solution)}</div></div>`;
        })
        .join("\n");
      const qr = params.qrUrl && idx === lastPageIndex ? params.qrUrl : null;
      return `
        <section class="page">
          <div class="title">${safeTitle}</div>
          ${items}
          ${qr ? `<div class="qr"><img src="${qr}" alt="" /></div>` : ""}
        </section>
      `;
    })
    .join("\n");

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      ${fontCss}
      @page { size: ${pageWidth}mm ${pageHeight}mm; margin: ${safe + bleed}mm; }
      html, body { margin: 0; padding: 0; }
      body { font-family: "Nunito", "Arial", sans-serif; color: #111; }
      .page { page-break-after: always; }
      .title { font-size: 18pt; margin-bottom: 6mm; }
      .item { margin-bottom: 6mm; page-break-inside: avoid; }
      .item-title { font-size: 12pt; font-weight: bold; margin-bottom: 2mm; }
      .item-body { font-size: 11pt; line-height: 1.4; }
      .qr {
        margin-top: 4mm;
        width: 22mm;
        height: 22mm;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .qr img { width: 100%; height: 100%; object-fit: contain; }
    </style>
  </head>
  <body>
    ${pagesHtml}
  </body>
</html>`;
}
