import { ACTIVITY_ILLUSTRATED_PAGES, IMAGE_SAFE_FRAME_RATIO } from "../../config/pdfSpec.js";
import { WORKBOOK_INTERIOR_SPEC } from "../../domain/pdf/spec.js";
import { getEmbeddedFontCss } from "./font.js";

type ActivityPage = {
  page?: number;
  index?: number;
  instructions?: string;
  instruction?: string;
  type?: string;
  activity_type?: string;
  content?: any;
  expected_output?: string;
};

function escapeHtml(input: string) {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function isIllustrated(pageIndex: number) {
  return (ACTIVITY_ILLUSTRATED_PAGES as readonly number[]).includes(pageIndex);
}

export function renderActivityA4Html(params: {
  title?: string | null;
  pages: ActivityPage[];
  imageByPage: Map<number, string>;
  qrUrl?: string | null;
}): string {
  const pageWidth = WORKBOOK_INTERIOR_SPEC.trimMm.width + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
  const pageHeight = WORKBOOK_INTERIOR_SPEC.trimMm.height + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
  const safe = WORKBOOK_INTERIOR_SPEC.safeMarginMm;
  const bleed = WORKBOOK_INTERIOR_SPEC.bleedMm;
  const safeTitle = params.title ? escapeHtml(params.title) : "Cahier d'activités";
  const fontCss = getEmbeddedFontCss();
  const pageHtml = params.pages
    .map((page, idx) => {
      const pageNumber = (page as any).page ?? (page as any).index ?? idx + 1;
      const pageIndex = pageNumber - 1;
      const img = params.imageByPage.get(pageNumber) ?? "";
      const isLastPage = pageNumber === params.pages.length;
      const qr = params.qrUrl && isLastPage ? params.qrUrl : null;
      const instructions =
        typeof (page as any).instructions === "string"
          ? (page as any).instructions
          : typeof (page as any).instruction === "string"
          ? (page as any).instruction
          : "";
      const type =
        typeof (page as any).type === "string"
          ? (page as any).type
          : typeof (page as any).activity_type === "string"
          ? (page as any).activity_type
          : "";
      const content =
        (page as any).content !== undefined
          ? escapeHtml(JSON.stringify((page as any).content))
          : typeof (page as any).expected_output === "string"
          ? escapeHtml((page as any).expected_output)
          : "";
      const showImage = isIllustrated(pageIndex) && img;
      return `
        <section class="page">
          <div class="header">
            <div class="title">${safeTitle}</div>
            <div class="meta">Page ${pageNumber}${type ? ` · ${escapeHtml(type)}` : ""}</div>
          </div>
          ${showImage ? `<div class="image-frame"><img class="image" src="${img}" alt="" /></div>` : ""}
          <div class="instructions">${escapeHtml(instructions)}</div>
          <div class="content">${content}</div>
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
      .page {
        width: 100%;
        height: 100%;
        page-break-after: always;
        display: flex;
        flex-direction: column;
        gap: 6mm;
      }
      .header { display: flex; flex-direction: column; gap: 2mm; }
      .title { font-size: 16pt; }
      .meta { font-size: 10pt; opacity: 0.7; }
      .image-frame {
        width: ${Math.round(IMAGE_SAFE_FRAME_RATIO * 100)}%;
        align-self: center;
        padding: ${safe}mm;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .image {
        max-width: 100%;
        max-height: 260px;
        width: auto;
        height: auto;
        object-fit: contain;
        object-position: center;
      }
      .instructions { font-size: 12pt; line-height: 1.4; }
      .content { font-size: 11pt; line-height: 1.4; white-space: pre-wrap; }
      .qr {
        margin-top: auto;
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
    ${pageHtml}
  </body>
</html>`;
}

