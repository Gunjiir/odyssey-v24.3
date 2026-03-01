import { BOOK_INTERIOR_SPEC } from "../../domain/pdf/spec.js";
import { getEmbeddedFontCss } from "./font.js";
import { sanitizeStoryTitle } from "../../domain/story/title.js";

type Spread = {
  index: number;
  imageUrl: string;
  heading?: string;
  paragraphs: string[];
};

function escapeHtml(input: string) {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function renderBookA5Html(params: {
  title?: string | null;
  spreads: Spread[];
  locale?: string | null;
  childAge?: number | null;
}): string {
  const pageWidth = BOOK_INTERIOR_SPEC.trimMm.width + BOOK_INTERIOR_SPEC.bleedMm * 2;
  const pageHeight = BOOK_INTERIOR_SPEC.trimMm.height + BOOK_INTERIOR_SPEC.bleedMm * 2;
  const safe = BOOK_INTERIOR_SPEC.safeMarginMm;
  const bleed = BOOK_INTERIOR_SPEC.bleedMm;
  const safeStoryTitle = sanitizeStoryTitle(params.title ?? "");
  const childAge = Number.isFinite(Number(params.childAge)) ? Number(params.childAge) : 7;
  const bodyFontPt = childAge <= 6 ? 13.2 : childAge <= 9 ? 12.4 : 11.8;
  const headingFontPt = childAge <= 6 ? 12 : childAge <= 9 ? 11.4 : 10.8;
  const titleFontPt = childAge <= 6 ? 26 : childAge <= 9 ? 24 : 22;
  const lineHeight = childAge <= 6 ? 1.55 : childAge <= 9 ? 1.5 : 1.46;
  const paraGapMm = childAge <= 6 ? 4.2 : childAge <= 9 ? 3.7 : 3.2;
  const columnMaxMm = childAge <= 6 ? 128 : 134;
  const spreadsHtml = params.spreads
    .map((spread, index) => {
      const showStoryTitle = index === 0 && safeStoryTitle;
      const paragraphs = spread.paragraphs
        .slice(0, 6)
        .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
        .join("");
      return `
        <section class="spread">
          <article class="page image-page">
            <img class="bleed-image" src="${escapeHtml(spread.imageUrl)}" alt="" />
          </article>
          <article class="page text-page ${showStoryTitle ? "first-text-page" : ""}">
            <div class="text-shell">
              ${showStoryTitle ? `<h1 class="story-title">${escapeHtml(safeStoryTitle)}</h1>` : ""}
              ${spread.heading ? `<h2 class="spread-heading">${escapeHtml(spread.heading)}</h2>` : ""}
              <div class="text-body">${paragraphs}</div>
            </div>
            <div class="folio">${spread.index}</div>
          </article>
        </section>
      `;
    })
    .join("\n");

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      ${getEmbeddedFontCss()}
      @page { size: ${pageWidth}mm ${pageHeight}mm; margin: 0; }
      html, body { margin: 0; padding: 0; }
      body {
        margin: 0;
        padding: 0;
        color: #111;
        background: #fff;
        font-family: "EB Garamond", "Times New Roman", serif;
      }
      .spread {
        break-after: page;
        page-break-after: always;
      }
      .page {
        width: ${pageWidth}mm;
        height: ${pageHeight}mm;
        box-sizing: border-box;
        overflow: hidden;
        position: relative;
        break-after: page;
        page-break-after: always;
      }
      .image-page {
        background: #000;
      }
      .bleed-image {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center;
      }
      .text-page {
        background: #fffdf9;
      }
      .text-shell {
        box-sizing: border-box;
        width: 100%;
        height: 100%;
        padding: ${safe + bleed + 2}mm ${safe + bleed + 4}mm ${safe + bleed + 8}mm ${safe + bleed + 4}mm;
        max-width: ${columnMaxMm}mm;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        justify-content: center;
      }
      .story-title {
        margin: 0 0 7mm 0;
        font-size: ${titleFontPt}pt;
        line-height: 1.08;
        font-weight: 600;
        text-align: center;
        color: #171411;
      }
      .spread-heading {
        margin: 0 0 4mm 0;
        font-size: ${headingFontPt}pt;
        line-height: 1.18;
        font-weight: 600;
        text-transform: none;
        letter-spacing: 0.02em;
        color: #4d4032;
      }
      .text-body {
        font-size: ${bodyFontPt}pt;
        line-height: ${lineHeight};
        color: #1a1815;
      }
      .text-body p {
        margin: 0 0 ${paraGapMm}mm 0;
      }
      .text-body p:last-child {
        margin-bottom: 0;
      }
      .folio {
        position: absolute;
        right: ${safe + bleed + 1}mm;
        bottom: ${safe + bleed}mm;
        font-size: 9pt;
        color: rgba(33, 28, 23, 0.68);
      }
    </style>
  </head>
  <body>
    ${spreadsHtml}
  </body>
</html>`;
}
