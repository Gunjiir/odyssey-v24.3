import { renderBookA5Html } from "./templates/bookA5.js";
import { renderCoverA5Html } from "./templates/coverA5.js";
import { renderWrapCoverHtml } from "./templates/coverWrap.js";
import { renderActivityA4Html } from "./templates/activityA4.js";
import { renderCorrectionsA4Html } from "./templates/correctionsA4.js";
import { renderHtmlToPdf } from "./pdfRenderer.js";
import { maxCharsForAge, truncateNarrativeText, truncateText } from "./safeText.js";
import {
  BOOK_INTERIOR_SPEC,
  WORKBOOK_INTERIOR_SPEC,
  calculateSpineMm,
  getCoverSpec,
  getCoverWrapSpec,
  type CoverProductType
} from "../domain/pdf/spec.js";
import fs from "node:fs";
import path from "node:path";
import { generateQrPng } from "../qr/qr.js";

type StoryPage = { page?: number; text?: string };
type ImageResult = { page?: number; url?: string | null };
type ActivityPage = { page?: number; index?: number; instructions?: string; type?: string; content?: any };
type Correction = { page?: number; solution?: string };

function countWordsForPdfDebug(text: string): number {
  const matches = String(text ?? "").match(/\p{L}[\p{L}'-]*/gu);
  return matches ? matches.length : 0;
}

function toImageMap(results: ImageResult[]) {
  const map = new Map<number, string>();
  for (const item of results) {
    const page = typeof item?.page === "number" ? item.page : null;
    const url = typeof item?.url === "string" ? item.url : null;
    if (page && url) map.set(page, url);
  }
  return map;
}

export async function generateBookPdf(params: {
  title?: string | null;
  storyPages: StoryPage[];
  imageResults: ImageResult[];
  qrUrl?: string | null;
  childAge?: number;
  totalPages?: number;
  locale?: string | null;
}): Promise<Buffer> {
  const maxChars = maxCharsForAge(params.childAge ?? 7);
  const truncationEvents: Array<{ page: number | null; beforeChars: number; afterChars: number }> = [];
  const normalizedPages = params.storyPages.map((page) => {
    const text = typeof (page as any)?.text === "string" ? (page as any).text : "";
    const truncated = truncateNarrativeText(text, maxChars);
    if (truncated.truncated) {
      truncationEvents.push({
        page: typeof (page as any)?.page === "number" ? (page as any).page : null,
        beforeChars: text.length,
        afterChars: truncated.text.length
      });
      console.warn(
        JSON.stringify({
          event: "pdf.text_truncated"
        })
      );
    }
    return { ...page, text: truncated.text };
  });
  const imageByPage = toImageMap(params.imageResults);
  const pageStats = normalizedPages.map((page) => {
    const text = typeof (page as any)?.text === "string" ? (page as any).text : "";
    const pageNo = typeof (page as any)?.page === "number" ? (page as any).page : null;
    return {
      page: pageNo,
      chars: text.length,
      words: countWordsForPdfDebug(text),
      hasImage: pageNo ? imageByPage.has(pageNo) : false
    };
  });
  console.log(
    JSON.stringify({
      event: "pdf.render_input_summary",
      title: params.title ?? null,
      childAge: params.childAge ?? null,
      totalPages: params.totalPages ?? null,
      locale: params.locale ?? "fr",
      pages: normalizedPages.length,
      imageResults: params.imageResults.length,
      maxCharsPerPage: maxChars,
      truncatedPages: truncationEvents.map((item) => item.page).filter((v) => v !== null),
      firstPage: pageStats[0] ?? null,
      lastPage: pageStats[pageStats.length - 1] ?? null
    })
  );
  const html = renderBookA5Html({
    title: params.title,
    pages: normalizedPages,
    imageByPage,
    qrUrl: params.qrUrl ?? null,
    padToMultipleOf: 4,
    padToTotalPages: params.totalPages,
    locale: params.locale ?? "fr",
    childAge: params.childAge ?? null
  });
  console.log(
    JSON.stringify({
      event: "pdf.render_html_ready",
      htmlChars: html.length,
      pages: normalizedPages.length
    })
  );
  const bookWidth = BOOK_INTERIOR_SPEC.trimMm.width + BOOK_INTERIOR_SPEC.bleedMm * 2;
  const bookHeight = BOOK_INTERIOR_SPEC.trimMm.height + BOOK_INTERIOR_SPEC.bleedMm * 2;
  return renderHtmlToPdf({ html, widthMm: bookWidth, heightMm: bookHeight, printBackground: true });
}

export async function generateCoverPdf(params: {
  totalPages: number;
  frontImageUrl?: string | null;
  backImageUrl?: string | null;
  siteUrl?: string | null;
  summary?: string | null;
  ageLine?: string | null;
}): Promise<Buffer> {
  const normalizedSiteUrl = normalizeSiteUrl(params.siteUrl);
  const spineMm = calculateSpineMm(params.totalPages);
  const spec = getCoverSpec(spineMm);
  const totalHeightMm = spec.trimMm.height + spec.bleedMm * 2;
  const logoDataUrl = loadLogoDataUrl();
  const html = renderCoverA5Html({
    spineMm,
    frontImageUrl: params.frontImageUrl ?? null,
    backImageUrl: params.backImageUrl ?? null,
    siteUrl: normalizedSiteUrl,
    summary: params.summary ?? null,
    ageLine: params.ageLine ?? null,
    logoDataUrl
  });
  return renderHtmlToPdf({
    html,
    widthMm: spec.totalWidthMm,
    heightMm: totalHeightMm,
    printBackground: true
  });
}

function escapeTitleLike(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function firstName(value: string | null | undefined): string {
  const raw = String(value ?? "")
    .trim()
    .split(/\s+/)[0];
  return raw.replace(/[^\p{L}'-]/gu, "") || "enfant";
}

function getUniverseAccentColor(universeId: string | null | undefined): string {
  const token = String(universeId ?? "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  if (token.includes("FOREST")) return "#2E5D44";
  if (token.includes("OCEAN")) return "#1E3D66";
  if (token.includes("SPACE")) return "#1C2340";
  if (token.includes("DESERT")) return "#A56A2A";
  if (token.includes("CITY")) return "#3E4E78";
  if (token.includes("CASTLE")) return "#4B3A5F";
  return "#D8B85A";
}

export async function generateWrapCoverPdf(params: {
  productType: CoverProductType;
  totalPages: number;
  storyTitle: string;
  workbookTitle: string;
  childName: string;
  subtitle?: string | null;
  frontImageUrl?: string | null;
  backImageUrl?: string | null;
  siteUrl?: string | null;
  qrTargetUrl: string;
  bookBackBlurb?: string | null;
  workbookBackBlurb?: string | null;
  universeId?: string | null;
  paperThicknessMmPerPage?: number;
}): Promise<Buffer> {
  const spec = getCoverWrapSpec({
    productType: params.productType,
    totalPages: params.totalPages,
    paperThicknessMmPerPage: params.paperThicknessMmPerPage
  });
  const accentColor = getUniverseAccentColor(params.universeId);
  const spineColor = params.productType === "BOOK_A4" ? "#EFE6D4" : "#ECE7DE";
  const qrPng = await generateQrPng(params.qrTargetUrl, {
    margin: 4,
    scale: 10,
    darkColor: "#000000",
    lightColor: "#FFFFFF"
  });
  const qrDataUrl = `data:image/png;base64,${qrPng.toString("base64")}`;
  const logoDataUrl = loadLogoDataUrl();
  const subtitle =
    escapeTitleLike(params.subtitle) || `Une odyssee pour ${firstName(params.childName)}`;
  const html = renderWrapCoverHtml({
    spec,
    productType: params.productType,
    storyTitle: escapeTitleLike(params.storyTitle) || "Cap sur l'horizon",
    workbookTitle: escapeTitleLike(params.workbookTitle) || "Cahier d'activites",
    childFirstName: firstName(params.childName),
    subtitle,
    bookBackBlurb:
      escapeTitleLike(params.bookBackBlurb) || "Une route intime, un cap qui se dessine.",
    workbookBackBlurb:
      escapeTitleLike(params.workbookBackBlurb) ||
      "Exercices progressifs en lien direct avec l'odyssee.",
    siteUrl: normalizeSiteUrl(params.siteUrl) ?? "odyssey.example",
    qrImageDataUrl: qrDataUrl,
    frontImageUrl: params.frontImageUrl ?? null,
    backImageUrl: params.backImageUrl ?? null,
    logoDataUrl,
    accentColor,
    spineColor,
    copyrightLine: "© ODYSSEY 2026"
  });
  return renderHtmlToPdf({
    html,
    widthMm: spec.totalWidthMm,
    heightMm: spec.totalHeightMm,
    printBackground: true
  });
}

let cachedLogoDataUrl: string | null | undefined;

function normalizeSiteUrl(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withoutProto = trimmed.replace(/^https?:\/\//i, "");
  return withoutProto.replace(/\/+$/, "");
}

function loadLogoDataUrl(): string | null {
  if (cachedLogoDataUrl !== undefined) return cachedLogoDataUrl;
  const svgPath = path.resolve(process.cwd(), "assets", "brand", "logo.svg");
  const pngPath = path.resolve(process.cwd(), "assets", "brand", "logo.png");
  if (fs.existsSync(svgPath)) {
    const svg = fs.readFileSync(svgPath);
    cachedLogoDataUrl = `data:image/svg+xml;base64,${svg.toString("base64")}`;
    return cachedLogoDataUrl;
  }
  if (fs.existsSync(pngPath)) {
    const png = fs.readFileSync(pngPath);
    cachedLogoDataUrl = `data:image/png;base64,${png.toString("base64")}`;
    return cachedLogoDataUrl;
  }
  cachedLogoDataUrl = null;
  return null;
}

export async function generateActivityPdf(params: {
  title?: string | null;
  activityPages: ActivityPage[];
  imageResults: ImageResult[];
  qrUrl?: string | null;
  childAge?: number;
}): Promise<Buffer> {
  const maxChars = maxCharsForAge(params.childAge ?? 7);
  const normalizedPages = params.activityPages.map((page) => {
    const instructions =
      typeof (page as any)?.instructions === "string" ? (page as any).instructions : undefined;
    const truncated = instructions ? truncateText(instructions, maxChars) : null;
    if (truncated?.truncated) {
      console.warn(JSON.stringify({ event: "pdf.text_truncated" }));
    }
    return {
      ...page,
      instructions: truncated ? truncated.text : (page as any).instructions
    };
  });
  const imageByPage = toImageMap(params.imageResults);
  const html = renderActivityA4Html({
    title: params.title ?? "Cahier d'activités",
    pages: normalizedPages,
    imageByPage,
    qrUrl: params.qrUrl ?? null
  });
  const workbookWidth = WORKBOOK_INTERIOR_SPEC.trimMm.width + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
  const workbookHeight = WORKBOOK_INTERIOR_SPEC.trimMm.height + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
  return renderHtmlToPdf({
    html,
    widthMm: workbookWidth,
    heightMm: workbookHeight,
    printBackground: false
  });
}

export async function generateCorrectionsPdf(params: {
  title?: string | null;
  corrections: Correction[];
  qrUrl?: string | null;
  childAge?: number;
}): Promise<Buffer> {
  const maxChars = maxCharsForAge(params.childAge ?? 7);
  const normalized = params.corrections.map((corr) => {
    const solution = typeof corr.solution === "string" ? corr.solution : "";
    const truncated = truncateText(solution, maxChars);
    if (truncated.truncated) {
      console.warn(JSON.stringify({ event: "pdf.text_truncated" }));
    }
    return { ...corr, solution: truncated.text };
  });
  const html = renderCorrectionsA4Html({
    title: params.title ?? "Corrections",
    corrections: normalized,
    qrUrl: params.qrUrl ?? null
  });
  const workbookWidth = WORKBOOK_INTERIOR_SPEC.trimMm.width + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
  const workbookHeight = WORKBOOK_INTERIOR_SPEC.trimMm.height + WORKBOOK_INTERIOR_SPEC.bleedMm * 2;
  return renderHtmlToPdf({
    html,
    widthMm: workbookWidth,
    heightMm: workbookHeight,
    printBackground: false
  });
}
