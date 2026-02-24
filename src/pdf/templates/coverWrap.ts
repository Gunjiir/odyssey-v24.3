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

export function renderWrapCoverHtml(params: {
  spec: CoverWrapSpec;
  productType: "BOOK_A4" | "WORKBOOK_A5";
  storyTitle: string;
  workbookTitle: string;
  childFirstName: string;
  subtitle: string;
  bookBackBlurb: string;
  workbookBackBlurb: string;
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
  const subtitle = escapeHtml(params.subtitle);
  const title = escapeHtml(
    params.productType === "BOOK_A4" ? params.storyTitle : params.workbookTitle
  );
  const backBlurb = renderMultiline(
    params.productType === "BOOK_A4" ? params.bookBackBlurb : params.workbookBackBlurb
  );
  const siteUrl = escapeHtml(params.siteUrl);
  const childName = escapeHtml(params.childFirstName);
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
      html, body { margin: 0; padding: 0; }
      body { font-family: "EB Garamond", "Times New Roman", serif; color: #111; }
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
      .back { width: ${backW}mm; }
      .spine {
        width: ${params.spec.spineMm}mm;
        background: ${params.spineColor};
      }
      .front { width: ${frontW}mm; }
      .front-image, .back-image {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .book-front::after {
        content: "";
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, rgba(10, 14, 24, 0.25), rgba(10, 14, 24, 0.05) 45%, rgba(10, 14, 24, 0.35));
      }
      .front-safe, .back-safe {
        position: absolute;
        z-index: 3;
      }
      .front-safe {
        left: ${safe}mm;
        right: ${safe + bleed}mm;
        top: ${safe}mm;
        bottom: ${safe}mm;
        display: flex;
        flex-direction: column;
      }
      .back-safe {
        left: ${safe + bleed}mm;
        right: ${safe}mm;
        top: ${safe}mm;
        bottom: ${safe}mm;
        display: flex;
        flex-direction: column;
      }
      .title-plaque {
        align-self: center;
        width: 84%;
        margin-top: 10mm;
        background: rgba(255,255,255,0.72);
        border-radius: 5mm;
        padding: 8mm 7mm 6mm;
        box-shadow: 0 1mm 4mm rgba(0,0,0,0.18);
      }
      .title {
        margin: 0;
        text-align: center;
        font-size: ${params.productType === "BOOK_A4" ? "32pt" : "27pt"};
        line-height: 1.12;
        font-weight: 600;
        color: #15161a;
      }
      .subtitle {
        margin: 3.5mm 0 0;
        text-align: center;
        font-style: italic;
        font-size: 13.5pt;
        color: #2f3442;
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
        margin-top: 4mm;
      }
      .back-content p {
        margin: 0 0 2.6mm;
        font-size: 12.2pt;
        line-height: 1.28;
      }
      .back-url {
        margin-top: auto;
        text-align: center;
        font-size: 9.4pt;
        color: #1b1d25;
      }
      .qr-zone {
        position: absolute;
        right: ${safe + 1}mm;
        bottom: ${safe + 2}mm;
        width: 36mm;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1.4mm;
      }
      .qr-box {
        width: 30mm;
        height: 30mm;
        background: #fff;
        border-radius: 1mm;
        padding: 1.3mm;
        box-sizing: border-box;
      }
      .qr-box img {
        width: 100%;
        height: 100%;
        object-fit: contain;
      }
      .qr-caption {
        font-size: 7.8pt;
        line-height: 1.2;
        text-align: center;
        color: #202329;
      }
      .copyright {
        position: absolute;
        left: ${safe + bleed}mm;
        bottom: ${safe}mm;
        font-size: 7.6pt;
        color: #2f323a;
      }
      .back-overlay {
        position: absolute;
        inset: 0;
        background: linear-gradient(160deg, rgba(251, 247, 239, 0.9), rgba(251, 247, 239, 0.96));
      }
      .book-back .back-overlay {
        background: linear-gradient(160deg, rgba(251, 247, 239, 0.86), rgba(251, 247, 239, 0.95));
      }
      .child-tag {
        font-size: 12pt;
        margin-bottom: 2.4mm;
        color: #1e2230;
      }
    </style>
  </head>
  <body>
    <section class="spread">
      <section class="panel back ${params.productType === "BOOK_A4" ? "book-back" : "workbook-back"}">
        ${backImage}
        <div class="back-overlay"></div>
        <div class="back-safe">
          <div class="child-tag">Pour ${childName}</div>
          <div class="back-content">${backBlurb}</div>
          <div class="back-url">${siteUrl}</div>
        </div>
        <div class="qr-zone">
          <div class="qr-box">${qrImage}</div>
          <div class="qr-caption">Scannez pour retrouver votre bibliotheque.</div>
        </div>
        <div class="copyright">${escapeHtml(params.copyrightLine)}</div>
      </section>
      <section class="panel spine"></section>
      <section class="panel front ${params.productType === "BOOK_A4" ? "book-front" : "workbook-front"}">
        ${params.productType === "BOOK_A4" ? frontImage : ""}
        ${params.productType === "WORKBOOK_A5" ? `<div class="workbook-frame"></div><div class="workbook-symbol"></div>` : ""}
        <div class="front-safe">
          <div class="title-plaque">
            <h1 class="title">${title}</h1>
            <p class="subtitle">${subtitle}</p>
          </div>
          <div class="front-brand">${logo}</div>
        </div>
      </section>
    </section>
  </body>
</html>`;
}
