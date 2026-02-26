import { BOOK_INTERIOR_SPEC } from "../../domain/pdf/spec.js";
import { getEmbeddedFontCss } from "./font.js";
import { sanitizeStoryTitle } from "../../domain/story/title.js";
import {
  inferOptionalTitle,
  parseInlineItalics,
  sanitizeRenderNarrativeText,
  splitParagraphs
} from "../layout.js";

type StoryPage =
  | {
      page?: number;
      text?: string;
      title?: string;
      beat_tag?: string;
      sceneIntent?: string;
    }
  | {
      index?: number;
      text?: string;
      title?: string;
      beat_tag?: string;
      sceneIntent?: string;
    };

function escapeHtml(input: string) {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderParagraphHtml(paragraph: string): string {
  const segments = parseInlineItalics(paragraph);
  return segments
    .map((segment) =>
      segment.italic
        ? `<em>${escapeHtml(segment.text)}</em>`
        : escapeHtml(segment.text)
    )
    .join("");
}

export function renderBookA5Html(params: {
  title?: string | null;
  pages: StoryPage[];
  imageByPage: Map<number, string>;
  qrUrl?: string | null;
  padToMultipleOf?: number;
  padToTotalPages?: number;
  locale?: string | null;
  childAge?: number | null;
}): string {
  const pageWidth = BOOK_INTERIOR_SPEC.trimMm.width + BOOK_INTERIOR_SPEC.bleedMm * 2;
  const pageHeight = BOOK_INTERIOR_SPEC.trimMm.height + BOOK_INTERIOR_SPEC.bleedMm * 2;
  const safe = BOOK_INTERIOR_SPEC.safeMarginMm;
  const bleed = BOOK_INTERIOR_SPEC.bleedMm;
  const safeStoryTitle = sanitizeStoryTitle(params.title ?? "");
  const childAge = Number.isFinite(Number(params.childAge)) ? Number(params.childAge) : 7;
  const textFontPt = childAge <= 6 ? 13.8 : childAge <= 9 ? 12.8 : 11.8;
  const pageTitlePt = childAge <= 6 ? 12.2 : childAge <= 9 ? 11.6 : 11;
  const lineHeight = childAge <= 6 ? 1.62 : childAge <= 9 ? 1.58 : 1.52;
  const paraGapMm = childAge <= 6 ? 3.8 : 3.4;
  const indentMm = childAge <= 6 ? 3.2 : 4;
  const columnMaxMm = childAge <= 6 ? 106 : childAge <= 9 ? 112 : 118;
  const padTo = params.padToMultipleOf ?? 0;
  const storyCount = params.pages.length;
  const totalTarget = params.padToTotalPages ?? storyCount;
  const padCountTotal = Math.max(0, totalTarget - storyCount) * 2;
  const pagesAfterTotal = storyCount * 2 + padCountTotal;
  const padCountMultiple =
    padTo > 0 ? (padTo - (pagesAfterTotal % padTo)) % padTo : 0;
  const padCount = padCountTotal + padCountMultiple;
  const pageHtml = params.pages
    .map((page, idx) => {
      const pageNumber = (page as any).page ?? (page as any).index ?? idx + 1;
      const rawText = typeof (page as any).text === "string" ? (page as any).text : "";
      const text = sanitizeRenderNarrativeText(rawText, params.locale ?? "fr");
      const title = inferOptionalTitle({
        title: typeof (page as any).title === "string" ? (page as any).title : null
      });
      const isFirstStoryPage = pageNumber === 1;
      const paragraphs = splitParagraphs(text);
      const renderedParagraphs =
        paragraphs.length > 0
          ? paragraphs.map((paragraph) => `<p>${renderParagraphHtml(paragraph)}</p>`).join("")
          : `<p>${renderParagraphHtml(text)}</p>`;
      const img = params.imageByPage.get(pageNumber) ?? "";
      const isLastPage = pageNumber === params.pages.length;
      const qr = params.qrUrl && isLastPage ? params.qrUrl : null;
      return `
        <section class="page text-page ${isFirstStoryPage ? "first-page" : ""}">
          <div class="text-column">
            ${isFirstStoryPage && safeStoryTitle ? `<h1 class="story-title">${escapeHtml(safeStoryTitle)}</h1><div class="story-title-gap"></div>` : ""}
            ${title ? `<h3 class="page-title">${escapeHtml(title)}</h3>` : ""}
            <div class="text">${renderedParagraphs}</div>
          </div>
          ${qr ? `<div class="qr"><img src="${qr}" alt="" /></div>` : ""}
          <div class="page-number">${pageNumber}</div>
        </section>
        <section class="page image-page">
          ${img ? `<img class="image" src="${img}" alt="" />` : `<div class="image-placeholder"></div>`}
          <div class="page-number">${pageNumber}</div>
        </section>
      `;
    })
    .join("\n");
  const paddingHtml =
    padCount > 0
      ? Array.from({ length: padCount }, () => `<section class="page blank"></section>`).join("\n")
      : "";

  const fontCss = getEmbeddedFontCss();

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      ${fontCss}
      @page { size: ${pageWidth}mm ${pageHeight}mm; margin: 0; }
      html, body { margin: 0; padding: 0; }
      body { font-family: "Nunito", "Times New Roman", serif; color: #111; }
      .page {
        width: ${pageWidth}mm;
        height: ${pageHeight}mm;
        page-break-after: always;
        position: relative;
        overflow: hidden;
        box-sizing: border-box;
      }
      .text-page .text {
        margin-top: 0;
      }
      .text-page {
        padding: ${safe + bleed}mm;
        background: #fff;
        display: flex;
        flex-direction: column;
      }
      .text-column {
        width: 100%;
        max-width: ${columnMaxMm}mm;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        min-height: 0;
      }
      .story-title {
        margin: 0;
        font-family: "EB Garamond", "Times New Roman", serif;
        font-size: 31pt;
        font-weight: 600;
        line-height: 1.12;
        letter-spacing: 0.012em;
        text-align: center;
        color: #101015;
        text-wrap: balance;
      }
      .story-title-gap {
        height: 7.5mm;
      }
      .text-page.first-page .text-column {
        padding-top: 6mm;
      }
      .page-title {
        margin: 0 0 4mm 0;
        font-size: ${pageTitlePt}pt;
        font-weight: 600;
        letter-spacing: 0.01em;
        color: #323232;
      }
      .text {
        font-size: ${textFontPt}pt;
        line-height: ${lineHeight};
        letter-spacing: 0.002em;
        overflow: hidden;
        text-wrap: pretty;
      }
      .text p {
        margin: 0 0 ${paraGapMm}mm 0;
        text-align: left;
      }
      .text p + p {
        text-indent: ${indentMm}mm;
      }
      .image-page {
        padding: 0;
        margin: 0;
        background: #000;
      }
      .image {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center;
      }
      .image-placeholder {
        width: 100%;
        height: 100%;
        border: 1px solid #ccc;
        background: #f5f5f5;
      }
      .qr {
        margin: 2mm auto 0 auto;
        width: 22mm;
        height: 22mm;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .qr img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
      .page-number {
        position: absolute;
        right: ${safe + bleed}mm;
        bottom: ${safe + bleed - 2}mm;
        font-size: 9pt;
        opacity: 0.68;
        background: rgba(255, 255, 255, 0.72);
        padding: 0.5mm 1.4mm;
        border-radius: 3mm;
      }
      .blank .page-number {
        display: none;
      }
    </style>
  </head>
  <body>
    ${pageHtml}
    ${paddingHtml}
  </body>
</html>`;
}
