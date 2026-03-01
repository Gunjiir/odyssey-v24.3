import { getEmbeddedFontCss } from "./font.js";
import type { CoverWrapSpec } from "../../domain/pdf/spec.js";

function escapeHtml(input: string): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderMultiline(lines: string): string {
  return String(lines ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join("");
}

function splitParagraphs(text: string, maxParagraphs: number): string[] {
  const normalized = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!normalized) return [];
  const explicit = normalized
    .split(/\n\s*\n/g)
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (explicit.length > 0) {
    return explicit.slice(0, maxParagraphs);
  }
  const sentences = normalized
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  if (sentences.length <= 3) {
    return [normalized.replace(/\s+/g, " ").trim()];
  }
  const targetSize = Math.ceil(sentences.length / Math.max(1, maxParagraphs));
  const paragraphs: string[] = [];
  for (let index = 0; index < sentences.length; index += targetSize) {
    paragraphs.push(sentences.slice(index, index + targetSize).join(" "));
  }
  return paragraphs.slice(0, maxParagraphs);
}

function renderParagraphs(text: string, maxParagraphs: number, className: string): string {
  return splitParagraphs(text, maxParagraphs)
    .map((paragraph) => `<p class="${className}">${escapeHtml(paragraph)}</p>`)
    .join("");
}

export function renderWrapCoverHtml(params: {
  spec: CoverWrapSpec;
  productType: "BOOK_A4" | "WORKBOOK_A5";
  storyTitle: string;
  workbookTitle: string;
  spineTitle?: string;
  childFirstName: string;
  subtitle: string;
  bookBackBlurb: string;
  workbookBackBlurb: string;
  backTagline?: string;
  siteUrl: string;
  qrImageDataUrl: string;
  frontImageUrl?: string | null;
  backImageUrl?: string | null;
  logoDataUrl?: string | null;
  accentColor: string;
  spineColor: string;
  copyrightLine: string;
}) {
  const fontCss = getEmbeddedFontCss();
  const safe = params.spec.safeMarginMm;
  const bleed = params.spec.bleedMm;
  const totalW = params.spec.totalWidthMm;
  const totalH = params.spec.totalHeightMm;
  const panelTrimW = params.spec.trimMm.width;
  const backW = panelTrimW + bleed;
  const frontW = panelTrimW + bleed;
  const titleText = params.productType === "BOOK_A4" ? params.storyTitle : params.workbookTitle;
  const title = escapeHtml(titleText);
  const subtitlePrefix = escapeHtml(
    String(params.subtitle ?? "").replace(params.childFirstName, "").trim() || "Une odyssee pour"
  );
  const spineTitle = escapeHtml(params.spineTitle || titleText);
  const backBlurb =
    params.productType === "BOOK_A4"
      ? renderParagraphs(params.bookBackBlurb, 3, "synopsis-paragraph")
      : renderMultiline(params.workbookBackBlurb);
  const siteUrl = escapeHtml(params.siteUrl);
  const childName = escapeHtml(params.childFirstName);
  const tagline = escapeHtml(params.backTagline ?? "");
  const logo = params.logoDataUrl ? `<img src="${escapeHtml(params.logoDataUrl)}" alt="" />` : "ODYSSEY";
  const frontImage = params.frontImageUrl ? `<img class="front-image" src="${escapeHtml(params.frontImageUrl)}" alt="" />` : "";
  const backImage = params.backImageUrl ? `<img class="back-image" src="${escapeHtml(params.backImageUrl)}" alt="" />` : "";
  const qrImage = `<img src="${escapeHtml(params.qrImageDataUrl)}" alt="" />`;

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      ${fontCss}
      @page { size: ${totalW}mm ${totalH}mm; margin: 0; }
      :root {
        --bleed-mm: ${bleed}mm;
        --safe-mm: ${safe}mm;
        --paper: #f6efe2;
        --ink: #16171d;
        --muted: #5c5f6d;
        --gold: #c8a55a;
      }
      html, body { margin: 0; padding: 0; }
      body {
        font-family: "EB Garamond", "Times New Roman", serif;
        color: var(--ink);
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .spread {
        width: ${totalW}mm;
        height: ${totalH}mm;
        display: flex;
        overflow: hidden;
        position: relative;
      }
      .panel {
        position: relative;
        height: ${totalH}mm;
        overflow: hidden;
      }
      .back { width: ${backW}mm; background: linear-gradient(155deg, rgba(247,241,228,0.98), rgba(241,233,219,0.97)); }
      .spine {
        width: ${params.spec.spineMm}mm;
        background: linear-gradient(180deg, ${params.spineColor}, #ddd0ba);
      }
      .front { width: ${frontW}mm; }
      .front-image, .back-image {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .front-image {
        z-index: 0;
        transform: scale(1.035);
        transform-origin: center center;
        filter: saturate(1.04) contrast(1.02);
      }
      .back-image {
        z-index: 0;
      }
      .book-front::after {
        content: "";
        position: absolute;
        inset: 0;
        z-index: 1;
        background:
          radial-gradient(circle at 52% 20%, rgba(255,255,255,0.16), transparent 34%),
          linear-gradient(180deg, rgba(10, 14, 24, 0.12), rgba(10, 14, 24, 0.03) 42%, rgba(10, 14, 24, 0.26));
      }
      .front-safe, .back-safe {
        position: absolute;
        z-index: 3;
      }
      .front-safe {
        left: var(--safe-mm);
        right: ${safe + bleed}mm;
        top: var(--safe-mm);
        bottom: var(--safe-mm);
        display: flex;
        flex-direction: column;
      }
      .back-safe {
        left: ${safe + bleed}mm;
        right: var(--safe-mm);
        top: var(--safe-mm);
        bottom: var(--safe-mm);
        display: flex;
        flex-direction: column;
      }
      .title-stack {
        align-self: center;
        width: 82%;
        margin-top: 40mm;
        padding: 9mm 9mm 7mm;
        background: linear-gradient(180deg, rgba(253,249,240,0.72), rgba(253,249,240,0.26));
        border: 0.2mm solid rgba(255,255,255,0.4);
        border-radius: 4.5mm;
        backdrop-filter: blur(1.1mm);
        box-shadow: 0 1.2mm 4.2mm rgba(0,0,0,0.14);
      }
      .title {
        margin: 0;
        text-align: center;
        font-size: ${params.productType === "BOOK_A4" ? "32pt" : "27pt"};
        line-height: 1.08;
        font-weight: 600;
        letter-spacing: 0.02em;
        color: #15161a;
      }
      .subtitle {
        margin: 4mm 0 0;
        text-align: center;
        font-size: 13pt;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: rgba(26, 28, 34, 0.82);
      }
      .subtitle-name {
        color: var(--gold);
        font-weight: 700;
      }
      .front-brand {
        margin-top: auto;
        text-align: center;
        font-size: 11pt;
        letter-spacing: 0.12em;
        color: #1e2130;
      }
      .front-brand img {
        height: 7mm;
        width: auto;
      }
      .front-credit {
        margin-top: 7mm;
        text-align: center;
        font-size: 9pt;
        letter-spacing: 0.08em;
        color: rgba(255,255,255,0.82);
      }
      .workbook-front {
        background: linear-gradient(160deg, #fdfaf3 0%, #f4efe3 55%, #ede3d2 100%);
      }
      .workbook-frame {
        position: absolute;
        left: ${safe}mm;
        right: ${safe + bleed}mm;
        top: ${safe}mm;
        bottom: ${safe}mm;
        border: 0.35mm solid ${params.accentColor};
        border-radius: 2.6mm;
        z-index: 1;
      }
      .workbook-symbol {
        position: absolute;
        top: 18mm;
        left: 50%;
        transform: translateX(-50%);
        width: 34mm;
        height: 34mm;
        border-radius: 50%;
        border: 0.5mm solid ${params.accentColor};
        background: radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(233,224,205,0.9) 100%);
      }
      .workbook-symbol::before,
      .workbook-symbol::after {
        content: "";
        position: absolute;
        inset: 9mm;
        border-radius: 50%;
        border: 0.35mm solid ${params.accentColor};
      }
      .workbook-symbol::after {
        inset: 5.5mm;
        opacity: 0.55;
      }
      .back-content {
        margin-top: 10mm;
        padding-right: 40mm;
      }
      .back-kicker {
        font-size: 9pt;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: var(--muted);
      }
      .synopsis-paragraph {
        margin: 0 0 4mm;
        font-size: 12pt;
        line-height: 1.34;
        text-wrap: pretty;
      }
      .back-content p {
        margin: 0 0 2.6mm;
        font-size: 12.2pt;
        line-height: 1.28;
      }
      .back-tagline {
        margin-top: 5mm;
        font-size: 12.2pt;
        line-height: 1.24;
        font-style: italic;
        color: #2a2f38;
      }
      .back-url {
        margin-top: auto;
        text-align: center;
        font-size: 9pt;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: #1b1d25;
      }
      .qr-zone {
        position: absolute;
        right: ${safe + 1}mm;
        bottom: ${safe + 1}mm;
        width: 38mm;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1.6mm;
      }
      .qr-box {
        width: 30mm;
        height: 30mm;
        background: #fff;
        border-radius: 1.2mm;
        padding: 1.3mm;
        box-sizing: border-box;
        box-shadow: 0 0.7mm 2.4mm rgba(0,0,0,0.12);
      }
      .qr-box img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
      .qr-caption {
        font-size: 7.5pt;
        line-height: 1.2;
        text-align: center;
        color: #202329;
      }
      .copyright {
        position: absolute;
        left: ${safe + bleed}mm;
        bottom: 8mm;
        font-size: 7.4pt;
        color: #484c58;
      }
      .back-overlay {
        position: absolute;
        inset: 0;
        background:
          linear-gradient(135deg, rgba(255,255,255,0.16), transparent 38%),
          linear-gradient(160deg, rgba(251, 247, 239, 0.9), rgba(251, 247, 239, 0.96));
      }
      .book-back .back-overlay {
        background:
          radial-gradient(circle at 18% 14%, rgba(255,255,255,0.24), transparent 24%),
          linear-gradient(160deg, rgba(251, 247, 239, 0.84), rgba(251, 247, 239, 0.95));
      }
      .child-tag {
        font-size: 11.5pt;
        margin-bottom: 3.4mm;
        color: #1e2230;
      }
      .spine-safe {
        position: absolute;
        inset: 6mm 0;
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .spine-text {
        writing-mode: vertical-rl;
        transform: rotate(180deg);
        display: flex;
        align-items: center;
        gap: 1.4mm;
        font-size: 9.6pt;
        letter-spacing: 0.08em;
        color: #252733;
        text-align: center;
      }
      .spine-title {
        font-weight: 600;
      }
      .spine-child {
        font-size: 7.8pt;
        color: #7c6230;
      }
      .spine-logo {
        position: absolute;
        bottom: 10mm;
        left: 50%;
        transform: translateX(-50%);
        width: 8mm;
        display: flex;
        justify-content: center;
      }
      .spine-logo img {
        width: 100%;
        height: auto;
      }
    </style>
  </head>
  <body>
    <section class="spread">
      <section class="panel front ${params.productType === "BOOK_A4" ? "book-front" : "workbook-front"}">
        ${params.productType === "BOOK_A4" ? frontImage : ""}
        ${params.productType === "WORKBOOK_A5" ? `<div class="workbook-frame"></div><div class="workbook-symbol"></div>` : ""}
        <div class="front-safe">
          <div class="title-stack">
            <h1 class="title">${title}</h1>
            <p class="subtitle">${subtitlePrefix} <span class="subtitle-name">${childName}</span></p>
          </div>
          ${params.productType === "BOOK_A4" ? `<div class="front-credit">Edition narrative premium</div>` : ""}
          <div class="front-brand">${logo}</div>
        </div>
      </section>
      <section class="panel spine">
        <div class="spine-safe">
          <div class="spine-text">
            <span class="spine-title">${spineTitle}</span>
            <span class="spine-child">${childName}</span>
          </div>
        </div>
        <div class="spine-logo">${logo}</div>
      </section>
      <section class="panel back ${params.productType === "BOOK_A4" ? "book-back" : "workbook-back"}">
        ${backImage}
        <div class="back-overlay"></div>
        <div class="back-safe">
          <div class="child-tag">Pour ${childName}</div>
          <div class="back-content">
            ${params.productType === "BOOK_A4" ? `<div class="back-kicker">Synopsis</div>` : ""}
            ${backBlurb}
            ${tagline ? `<p class="back-tagline">${tagline}</p>` : ""}
          </div>
          <div class="back-url">${siteUrl}</div>
        </div>
        <div class="qr-zone">
          <div class="qr-box">${qrImage}</div>
          <div class="qr-caption">Scannez pour retrouver votre bibliotheque.</div>
        </div>
        <div class="copyright">${escapeHtml(params.copyrightLine)}</div>
      </section>
    </section>
  </body>
</html>`;
}
