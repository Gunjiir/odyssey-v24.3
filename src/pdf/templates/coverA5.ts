import { getEmbeddedFontCss } from "./font.js";
import { getCoverSpec } from "../../domain/pdf/spec.js";

function escapeHtml(input: string) {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function renderCoverA5Html(params: {
  spineMm: number;
  frontImageUrl?: string | null;
  backImageUrl?: string | null;
  siteUrl?: string | null;
  summary?: string | null;
  ageLine?: string | null;
  logoDataUrl?: string | null;
}): string {
  const spec = getCoverSpec(params.spineMm);
  const totalWidth = spec.totalWidthMm;
  const totalHeight = spec.trimMm.height + spec.bleedMm * 2;
  const backWidth = spec.trimMm.width + spec.bleedMm;
  const frontWidth = spec.trimMm.width + spec.bleedMm;
  const safe = spec.safeMarginMm;
  const bleed = spec.bleedMm;
  const siteUrl = params.siteUrl ? escapeHtml(params.siteUrl) : "";
  const summary = params.summary ? escapeHtml(params.summary) : "";
  const ageLine = params.ageLine ? escapeHtml(params.ageLine) : "";
  const logoDataUrl = params.logoDataUrl ? escapeHtml(params.logoDataUrl) : "";

  const fontCss = getEmbeddedFontCss();

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      ${fontCss}
      @page { size: ${totalWidth}mm ${totalHeight}mm; margin: 0; }
      html, body { margin: 0; padding: 0; }
      body { font-family: "Nunito", "Times New Roman", serif; color: #222; }
      .spread {
        width: ${totalWidth}mm;
        height: ${totalHeight}mm;
        display: flex;
      }
      .panel {
        height: ${totalHeight}mm;
        position: relative;
        overflow: hidden;
      }
      .back { width: ${backWidth}mm; }
      .spine { width: ${spec.spineMm}mm; background: #f8f6f2; }
      .front { width: ${frontWidth}mm; }
      .panel img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .summary {
        position: absolute;
        left: ${bleed + safe}mm;
        right: ${safe}mm;
        top: ${bleed + safe}mm;
        bottom: ${bleed + safe + 14}mm;
        display: flex;
        align-items: center;
        justify-content: center;
        text-align: center;
        font-size: 9pt;
        line-height: 1.45;
        color: #333;
      }
      .age-line {
        position: absolute;
        left: ${bleed + safe}mm;
        right: ${safe}mm;
        bottom: ${bleed + safe + 8}mm;
        text-align: center;
        font-size: 7.5pt;
        color: #444;
      }
      .logo {
        position: absolute;
        left: ${bleed + safe}mm;
        right: ${safe}mm;
        bottom: ${bleed + safe + 3.5}mm;
        text-align: center;
      }
      .logo img {
        height: 5mm;
        width: auto;
        opacity: 0.6;
      }
      .url {
        position: absolute;
        left: ${bleed + safe}mm;
        right: ${safe}mm;
        bottom: ${bleed + safe}mm;
        text-align: center;
        font-size: 6.5pt;
        color: #555;
      }
    </style>
  </head>
  <body>
    <div class="spread">
      <div class="panel back">
        ${params.backImageUrl ? `<img src="${params.backImageUrl}" alt="" />` : ""}
        ${summary ? `<div class="summary">${summary}</div>` : ""}
        ${ageLine ? `<div class="age-line">${ageLine}</div>` : ""}
        ${logoDataUrl ? `<div class="logo"><img src="${logoDataUrl}" alt="" /></div>` : ""}
        ${siteUrl ? `<div class="url">${siteUrl}</div>` : ""}
      </div>
      <div class="panel spine"></div>
      <div class="panel front">
        ${params.frontImageUrl ? `<img src="${params.frontImageUrl}" alt="" />` : ""}
      </div>
    </div>
  </body>
</html>`;
}
