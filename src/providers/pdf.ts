import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import {
  coverRect,
  inferOptionalTitle,
  parseInlineItalics,
  sanitizeRenderNarrativeText,
  splitParagraphs,
  stripInlineItalicsMarkers
} from "../pdf/layout.js";

const DEFAULT_STORY_TOTAL_PAGES = 24;
const PDF_PLACEHOLDER_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/P4pWlQAAAABJRU5ErkJggg==";
const CREAM_BACKGROUND = "#FBF7EF";
const TEXT_COLOR = "#111111";
const DEFAULT_ACCENT_COLOR = "#D8B85A";
const FONT_DIR = path.resolve(process.cwd(), "assets", "fonts");
const FONT_FILES = {
  regular: "EBGaramond-Regular.ttf",
  italic: "EBGaramond-Italic.ttf",
  semiBold: "EBGaramond-SemiBold.ttf"
} as const;

type StoryPageLayout = {
  page: number;
  text: string;
  title?: string | null;
  sceneIntent?: string | null;
  imageUrl?: string | null;
};

export type PdfImageStatus =
  | "ORIGINAL_URL"
  | "PLACEHOLDER_MISSING_URL"
  | "PLACEHOLDER_MAPPING_MISMATCH"
  | "PLACEHOLDER_PLACEMENT_FAILED";

export type PdfPlacementStatus = "ORIGINAL" | "PLACEHOLDER" | "RECT_FALLBACK";

export type RenderManifestPage = {
  pageNumber: number;
  imageUrl: string | null;
  resolvedPath: string | null;
  imageStatus: PdfImageStatus;
  placedInPdf: boolean;
  placement?: PdfPlacementStatus;
  error?: string;
};

export type RenderManifest = {
  orderId: string | null;
  generatedAt: string;
  totalPages: number;
  pages: RenderManifestPage[];
};

type PreflightRenderItem = StoryPageLayout & {
  pageNumber: number;
  imageSource: string | null;
  imageStatus: PdfImageStatus;
};

type SpreadRenderItem = {
  spreadNumber: number;
  left: PreflightRenderItem;
  right: PreflightRenderItem;
  imageItem: PreflightRenderItem;
  text: string;
  title: string | null;
  manifestLeft: RenderManifestPage | null;
  manifestRight: RenderManifestPage | null;
  manifestImage: RenderManifestPage | null;
};

type PdfGenerateOptions = {
  qrPng?: Buffer;
  qrUrl?: string;
  qrPlacement?: "end" | "inside_cover" | "both";
  storyPages?: StoryPageLayout[];
  childAge?: number;
  universeId?: string | null;
  universeName?: string | null;
  locale?: string;
  debugOrderId?: string | null;
  debugOutputDir?: string;
  debugRunId?: string;
};

export interface PDFProvider {
  generate(title: string, storyText: string, options?: PdfGenerateOptions): Promise<Buffer>;
}

type PDFConfig = {
  provider: "mock" | "pdfkit";
  pageSize?: string;
};

type LoadedImage = {
  buffer: Buffer | null;
  resolvedPath: string | null;
  error?: string;
};

type PlacementDeps = {
  loadImage: (source: string | null) => Promise<LoadedImage>;
  drawImage: (image: Buffer) => void;
  drawRectFallback: () => void;
};

type RegisteredFonts = {
  regular: string;
  italic: string;
  semiBold: string;
};

type TypographyProfile = {
  fontSize: number;
  lineGap: number;
  columnRatio: number;
  paragraphSpacing: number;
};

class MockPDFProvider implements PDFProvider {
  async generate(title: string, storyText: string, options?: PdfGenerateOptions): Promise<Buffer> {
    const qrLine = options?.qrUrl ? `\nQR: ${options.qrUrl}` : "";
    const safeTitle = normalizeText(title) || "Story";
    const safeText = sanitizeRenderNarrativeText(storyText, options?.locale);
    const storyParagraphs = paragraphizePdfText(safeText);
    const content = `MOCK PDF\n\n${safeTitle}\n\n${storyParagraphs.join("\n\n")}${qrLine}`;
    return Buffer.from(content, "utf8");
  }
}

function normalizeText(value: string): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function splitSentencesForPdf(text: string): string[] {
  return String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function autoParagraphize(text: string): string[] {
  const normalized = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  let sentences = splitSentencesForPdf(normalized);
  if (sentences.length <= 1) {
    const clauses = normalized
      .split(/[,;:]\s+/)
      .map((clause) => clause.trim())
      .filter(Boolean);
    if (clauses.length > 1) {
      sentences = clauses;
    } else {
      const words = normalized.split(/\s+/).filter(Boolean);
      if (words.length > 8) {
        const midpoint = Math.ceil(words.length / 2);
        sentences = [words.slice(0, midpoint).join(" "), words.slice(midpoint).join(" ")];
      }
    }
  }
  if (!sentences.length) return [];
  const targetCount = sentences.length >= 6 ? 3 : 2;
  const paragraphs: string[] = [];
  let cursor = 0;
  for (let index = 0; index < targetCount; index += 1) {
    const remainingSentences = sentences.length - cursor;
    const remainingGroups = targetCount - index;
    const take = Math.max(1, Math.ceil(remainingSentences / remainingGroups));
    const chunk = sentences.slice(cursor, cursor + take).join(" ").trim();
    if (chunk) paragraphs.push(chunk);
    cursor += take;
  }
  return paragraphs.slice(0, 3);
}

export function paragraphizePdfText(text: string): string[] {
  const normalized = String(text ?? "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [""];
  const explicitParagraphs = splitParagraphs(normalized);
  if (explicitParagraphs.length >= 2) return explicitParagraphs;
  const auto = autoParagraphize(normalized);
  if (auto.length >= 2) return auto;
  if (explicitParagraphs.length === 1) {
    const words = explicitParagraphs[0].split(/\s+/).filter(Boolean);
    if (words.length > 8) {
      const midpoint = Math.ceil(words.length / 2);
      return [words.slice(0, midpoint).join(" "), words.slice(midpoint).join(" ")];
    }
    return [explicitParagraphs[0], explicitParagraphs[0]];
  }
  return [normalized, normalized];
}

function normalizeImageUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function normalizePageNumber(value: unknown): number | null {
  const page = Number(value);
  if (!Number.isInteger(page)) return null;
  return page;
}

function resolvePngSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 24) return null;
  const isPngSignature =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  if (!isPngSignature) return null;
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (!width || !height) return null;
  return { width, height };
}

function resolveJpegSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 4) return null;
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  const sofMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
  ]);
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 3 >= buffer.length) break;
    const segmentLength = buffer.readUInt16BE(offset + 2);
    if (segmentLength < 2) break;
    if (sofMarkers.has(marker)) {
      if (offset + 8 >= buffer.length) break;
      const height = buffer.readUInt16BE(offset + 5);
      const width = buffer.readUInt16BE(offset + 7);
      if (!width || !height) return null;
      return { width, height };
    }
    offset += segmentLength + 2;
  }
  return null;
}

function resolveImageSize(buffer: Buffer): { width: number; height: number } | null {
  return resolvePngSize(buffer) ?? resolveJpegSize(buffer);
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

function safeError(value: unknown): string {
  if (value instanceof Error) return value.message;
  return String(value ?? "unknown_error");
}

function normalizeUniverseToken(value: string | null | undefined): string {
  return String(value ?? "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z]/g, "");
}

function inferUniverseTokenFromPages(storyPages: StoryPageLayout[]): string | null {
  const haystack = storyPages
    .slice(0, 4)
    .map((page) => `${page?.title ?? ""} ${page?.sceneIntent ?? ""}`)
    .join(" ")
    .toLowerCase();
  if (!haystack) return null;
  if (/\bforest|foret|wood|woods|jungle\b/.test(haystack)) return "FOREST";
  if (/\bocean|sea|mer|abyss|reef\b/.test(haystack)) return "OCEAN";
  if (/\bspace|cosmos|galaxy|etoile|star\b/.test(haystack)) return "SPACE";
  if (/\bdesert|dune|sable|sand\b/.test(haystack)) return "DESERT";
  return null;
}

export function getUniverseAccentColor(universeIdOrName?: string | null): string {
  const token = normalizeUniverseToken(universeIdOrName);
  if (token.includes("FOREST")) return "#2E5D44";
  if (token.includes("OCEAN") || token.includes("SEA")) return "#1E3D66";
  if (token.includes("SPACE") || token.includes("COSMOS")) return "#1C2340";
  if (token.includes("DESERT") || token.includes("DUNE")) return "#A56A2A";
  return DEFAULT_ACCENT_COLOR;
}

export function getTypographyProfile(age?: number | null): TypographyProfile {
  const normalized = Number.isFinite(Number(age)) ? Number(age) : 7;
  if (normalized <= 5) {
    return { fontSize: 46, lineGap: 12, columnRatio: 0.65, paragraphSpacing: 18 };
  }
  if (normalized <= 8) {
    return { fontSize: 38, lineGap: 9, columnRatio: 0.6, paragraphSpacing: 14 };
  }
  return { fontSize: 33, lineGap: 7, columnRatio: 0.58, paragraphSpacing: 12 };
}

function safeParagraphs(text: string): string[] {
  const paragraphs = paragraphizePdfText(text);
  return paragraphs.length > 0 ? paragraphs : [""];
}

function resolveFontAlias(doc: any, alias: string, filename: string, fallback: string): string {
  const filePath = path.resolve(FONT_DIR, filename);
  if (!fs.existsSync(filePath)) return fallback;
  try {
    doc.registerFont(alias, filePath);
    return alias;
  } catch {
    return fallback;
  }
}

function registerBookFonts(doc: any): RegisteredFonts {
  return {
    regular: resolveFontAlias(doc, "EBGaramond-Regular", FONT_FILES.regular, "Times-Roman"),
    italic: resolveFontAlias(doc, "EBGaramond-Italic", FONT_FILES.italic, "Times-Italic"),
    semiBold: resolveFontAlias(doc, "EBGaramond-SemiBold", FONT_FILES.semiBold, "Times-Bold")
  };
}

export function ensurePdfPlaceholderPath(): string {
  const target = path.resolve(process.cwd(), "storage", "pdf", "placeholder.png");
  if (fs.existsSync(target)) return target;
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, Buffer.from(PDF_PLACEHOLDER_PNG_BASE64, "base64"));
  return target;
}

export function buildStoryRenderItems(params: {
  storyPages: StoryPageLayout[];
  totalPages?: number;
  placeholderPath?: string | null;
}): { items: PreflightRenderItem[]; manifestPages: RenderManifestPage[] } {
  const totalPages = Number.isInteger(params.totalPages)
    ? Math.max(1, Number(params.totalPages))
    : DEFAULT_STORY_TOTAL_PAGES;
  const placeholderPath = params.placeholderPath ?? null;

  const validPages = new Map<number, StoryPageLayout>();
  let hasMappingMismatch = false;
  for (const entry of params.storyPages) {
    const pageNumber = normalizePageNumber(entry?.page);
    if (!pageNumber || pageNumber < 1 || pageNumber > totalPages) {
      hasMappingMismatch = true;
      continue;
    }
    if (validPages.has(pageNumber)) {
      hasMappingMismatch = true;
      continue;
    }
    validPages.set(pageNumber, entry);
  }

  const items: PreflightRenderItem[] = [];
  const manifestPages: RenderManifestPage[] = [];
  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
    const page = validPages.get(pageNumber);
    const sourceImageUrl = normalizeImageUrl(page?.imageUrl);
    let imageStatus: PdfImageStatus = "ORIGINAL_URL";
    if (!sourceImageUrl) {
      imageStatus =
        page !== undefined
          ? "PLACEHOLDER_MISSING_URL"
          : hasMappingMismatch
          ? "PLACEHOLDER_MAPPING_MISMATCH"
          : "PLACEHOLDER_MISSING_URL";
    }
    const imageSource = sourceImageUrl ?? placeholderPath;
    const safePage: PreflightRenderItem = {
      page: pageNumber,
      pageNumber,
      text: page?.text ?? "",
      title: page?.title ?? null,
      sceneIntent: page?.sceneIntent ?? null,
      imageUrl: sourceImageUrl,
      imageSource,
      imageStatus
    };
    items.push(safePage);
    manifestPages.push({
      pageNumber,
      imageUrl: sourceImageUrl,
      resolvedPath: imageSource,
      imageStatus,
      placedInPdf: false
    });
  }

  return { items, manifestPages };
}

function toSpreadText(
  left: PreflightRenderItem,
  right: PreflightRenderItem,
  locale?: string | null
): string {
  const leftText = sanitizeRenderNarrativeText(String(left?.text ?? ""), locale);
  const rightText = sanitizeRenderNarrativeText(String(right?.text ?? ""), locale);
  if (leftText && rightText) return `${leftText}\n\n${rightText}`;
  return leftText || rightText || "";
}

function chooseSpreadImage(left: PreflightRenderItem, right: PreflightRenderItem): PreflightRenderItem {
  if (left.imageStatus === "ORIGINAL_URL") return left;
  if (right.imageStatus === "ORIGINAL_URL") return right;
  return left;
}

function chooseSpreadTitle(left: PreflightRenderItem, right: PreflightRenderItem): string | null {
  const leftTitle = inferOptionalTitle({ title: left.title ?? null, sceneIntent: left.sceneIntent ?? null });
  if (leftTitle) return leftTitle;
  return inferOptionalTitle({ title: right.title ?? null, sceneIntent: right.sceneIntent ?? null });
}

function buildStorySpreads(params: {
  items: PreflightRenderItem[];
  manifestPages: RenderManifestPage[];
  locale?: string | null;
}): SpreadRenderItem[] {
  const spreads: SpreadRenderItem[] = [];
  for (let pageIndex = 0; pageIndex < params.items.length; pageIndex += 2) {
    const left = params.items[pageIndex];
    const right = params.items[pageIndex + 1];
    if (!left || !right) continue;
    const imageItem = chooseSpreadImage(left, right);
    const spreadNumber = Math.floor(pageIndex / 2) + 1;
    spreads.push({
      spreadNumber,
      left,
      right,
      imageItem,
      text: toSpreadText(left, right, params.locale),
      title: chooseSpreadTitle(left, right),
      manifestLeft: params.manifestPages[pageIndex] ?? null,
      manifestRight: params.manifestPages[pageIndex + 1] ?? null,
      manifestImage: imageItem.pageNumber === left.pageNumber ? params.manifestPages[pageIndex] : params.manifestPages[pageIndex + 1]
    });
  }
  return spreads;
}

async function loadImageBuffer(source: string | null): Promise<LoadedImage> {
  try {
    if (!source || source.startsWith("mock://")) {
      return { buffer: null, resolvedPath: source ?? null, error: "IMAGE_SOURCE_UNAVAILABLE" };
    }
    if (isHttpUrl(source)) {
      const response = await fetch(source);
      if (!response.ok) {
        return {
          buffer: null,
          resolvedPath: source,
          error: `IMAGE_FETCH_FAILED_${response.status}`
        };
      }
      return { buffer: Buffer.from(await response.arrayBuffer()), resolvedPath: source };
    }
    const localPath = source.startsWith("file://") ? fileURLToPath(source) : source;
    const buffer = await fs.promises.readFile(localPath);
    return { buffer, resolvedPath: localPath };
  } catch (error) {
    return {
      buffer: null,
      resolvedPath: source,
      error: `IMAGE_LOAD_FAILED:${safeError(error)}`
    };
  }
}

function drawImageCover(doc: any, imageBuffer: Buffer): void {
  const pageW = doc.page.width;
  const pageH = doc.page.height;
  const size = resolveImageSize(imageBuffer);
  if (size) {
    const rect = coverRect(size.width, size.height, pageW, pageH);
    doc.image(imageBuffer, rect.x, rect.y, { width: rect.drawW, height: rect.drawH });
    return;
  }
  doc.image(imageBuffer, 0, 0, { fit: [pageW, pageH] });
}

function drawIllustrationUnavailableRect(doc: any, locale?: string): void {
  const isFrench = String(locale ?? "fr").toLowerCase().startsWith("fr");
  const label = isFrench ? "Illustration indisponible" : "Illustration unavailable";
  doc.save();
  doc.rect(0, 0, doc.page.width, doc.page.height).fill("#dde2ea");
  doc.fillColor("#374151").fontSize(13).text(label, 0, doc.page.height / 2 - 8, {
    align: "center",
    width: doc.page.width
  });
  doc.restore();
}

function appendManifestError(page: RenderManifestPage, error: string): void {
  if (!page.error) {
    page.error = error;
    return;
  }
  page.error = `${page.error} | ${error}`;
}

export async function placeImageWithFallback(params: {
  item: PreflightRenderItem;
  manifestPage: RenderManifestPage;
  placeholderPath: string | null;
  deps: PlacementDeps;
}): Promise<void> {
  const { item, manifestPage, placeholderPath, deps } = params;
  const primaryPlacement: PdfPlacementStatus =
    item.imageStatus === "ORIGINAL_URL" ? "ORIGINAL" : "PLACEHOLDER";

  const tryPlace = async (
    source: string | null,
    placement: PdfPlacementStatus
  ): Promise<boolean> => {
    const loaded = await deps.loadImage(source);
    if (loaded.resolvedPath) manifestPage.resolvedPath = loaded.resolvedPath;
    if (!loaded.buffer) {
      appendManifestError(manifestPage, loaded.error ?? "IMAGE_BUFFER_EMPTY");
      return false;
    }
    try {
      deps.drawImage(loaded.buffer);
      manifestPage.placedInPdf = true;
      manifestPage.placement = placement;
      return true;
    } catch (error) {
      appendManifestError(manifestPage, `PDF_IMAGE_DRAW_FAILED:${safeError(error)}`);
      return false;
    }
  };

  const placedPrimary = await tryPlace(item.imageSource, primaryPlacement);
  if (placedPrimary) return;

  if (item.imageStatus === "ORIGINAL_URL") {
    manifestPage.imageStatus = "PLACEHOLDER_PLACEMENT_FAILED";
  }

  const fallbackSource = placeholderPath ?? item.imageSource;
  if (fallbackSource && fallbackSource !== item.imageSource) {
    const placedFallback = await tryPlace(fallbackSource, "PLACEHOLDER");
    if (placedFallback) return;
  }

  deps.drawRectFallback();
  manifestPage.placedInPdf = true;
  manifestPage.placement = "RECT_FALLBACK";
}

function syncSpreadManifest(source: RenderManifestPage, target: RenderManifestPage | null): void {
  if (!target) return;
  target.placedInPdf = source.placedInPdf;
  target.placement = source.placement;
  if (source.resolvedPath) target.resolvedPath = source.resolvedPath;
  if (source.error && !target.error) target.error = source.error;
}

function shouldWriteRenderManifest(options?: PdfGenerateOptions): boolean {
  if (process.env.PDF_DEBUG === "1") return true;
  return Boolean(options?.debugOutputDir && options.debugOutputDir.trim());
}

function resolveManifestOutputDir(options?: PdfGenerateOptions): string {
  const explicit = options?.debugOutputDir?.trim();
  if (explicit) return path.resolve(explicit);
  const runId = options?.debugRunId?.trim() ?? `run-${Date.now()}`;
  return path.resolve(process.cwd(), "storage", "pdf-debug", runId);
}

function writeRenderManifest(manifest: RenderManifest, options?: PdfGenerateOptions): void {
  if (!shouldWriteRenderManifest(options)) return;
  const outputDir = resolveManifestOutputDir(options);
  fs.mkdirSync(outputDir, { recursive: true });
  const manifestPath = path.join(outputDir, "render-manifest.json");
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  const placeholderCount = manifest.pages.filter((page) => page.imageStatus !== "ORIGINAL_URL").length;
  const placementErrors = manifest.pages.filter((page) => Boolean(page.error)).length;
  console.log(
    JSON.stringify({
      event: "pdf.render_manifest",
      path: manifestPath,
      totalPages: manifest.pages.length,
      originalImageCount: manifest.pages.length - placeholderCount,
      placeholderCount,
      placementErrors
    })
  );
}

function measureParagraphHeights(params: {
  doc: any;
  paragraphs: string[];
  width: number;
  lineGap: number;
  paragraphSpacing: number;
}): { heights: number[]; totalHeight: number } {
  const heights: number[] = [];
  let totalHeight = 0;
  for (let index = 0; index < params.paragraphs.length; index += 1) {
    const para = params.paragraphs[index];
    const options = {
      width: params.width,
      align: "left",
      lineGap: params.lineGap,
      paragraphGap: index < params.paragraphs.length - 1 ? params.paragraphSpacing : 0
    };
    const paraHeight = params.doc.heightOfString(stripInlineItalicsMarkers(para), options);
    heights.push(paraHeight);
    totalHeight += paraHeight;
  }
  return { heights, totalHeight };
}

function renderInlineParagraph(params: {
  doc: any;
  paragraph: string;
  x: number;
  y: number;
  width: number;
  lineGap: number;
  paragraphGap: number;
  fonts: RegisteredFonts;
  fontSize: number;
}): void {
  const segments = parseInlineItalics(params.paragraph);
  if (segments.length === 1 && !segments[0].italic) {
    params.doc
      .font(params.fonts.regular)
      .fontSize(params.fontSize)
      .lineGap(params.lineGap)
      .text(segments[0].text, params.x, params.y, {
        width: params.width,
        align: "left",
        lineGap: params.lineGap,
        paragraphGap: params.paragraphGap
      });
    return;
  }
  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];
    params.doc
      .font(segment.italic ? params.fonts.italic : params.fonts.regular)
      .fontSize(params.fontSize)
      .lineGap(params.lineGap)
      .text(segment.text, index === 0 ? params.x : undefined, index === 0 ? params.y : undefined, {
        width: params.width,
        align: "left",
        lineGap: params.lineGap,
        paragraphGap: params.paragraphGap,
        continued: index < segments.length - 1
      });
  }
}

function renderCenteredParagraphs(params: {
  doc: any;
  text: string;
  fonts: RegisteredFonts;
  profile: TypographyProfile;
  pageWidth: number;
  pageHeight: number;
  topInset: number;
  bottomInset: number;
  sideInset: number;
}) {
  const { doc, fonts, pageWidth, pageHeight, topInset, bottomInset, sideInset, profile } = params;
  const paragraphs = safeParagraphs(params.text);
  let fontSize = profile.fontSize;
  let lineGap = profile.lineGap;
  let paragraphSpacing = profile.paragraphSpacing;
  const contentWidth = Math.max(220, Math.min(pageWidth * profile.columnRatio, pageWidth - sideInset * 2));
  const x = (pageWidth - contentWidth) / 2;
  const maxHeight = Math.max(1, pageHeight - topInset - bottomInset);
  const minFontSize = Math.max(18, profile.fontSize - 6);
  let measured = { heights: [] as number[], totalHeight: 0 };
  let finalParagraphs = paragraphs;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    doc.font(fonts.regular).fontSize(fontSize).lineGap(lineGap);
    measured = measureParagraphHeights({
      doc,
      paragraphs: finalParagraphs,
      width: contentWidth,
      lineGap,
      paragraphSpacing
    });
    if (measured.totalHeight <= maxHeight) break;
    if (attempt < 3) {
      fontSize = Math.max(minFontSize, fontSize - 2);
      lineGap = Math.max(4, lineGap - 1);
      paragraphSpacing = Math.max(8, paragraphSpacing - 2);
      continue;
    }
    while (finalParagraphs.length > 0) {
      const next = [...finalParagraphs];
      const lastIndex = next.length - 1;
      const clipped = next[lastIndex];
      if (!clipped) break;
      next[lastIndex] = clipped.length > 8 ? `${clipped.slice(0, -8).trim()}...` : "...";
      measured = measureParagraphHeights({
        doc,
        paragraphs: next,
        width: contentWidth,
        lineGap,
        paragraphSpacing
      });
      finalParagraphs = next;
      if (measured.totalHeight <= maxHeight || next[lastIndex] === "...") break;
    }
    if (process.env.NODE_ENV === "development") {
      console.warn(JSON.stringify({ event: "pdf.story_text_truncated_for_layout" }));
    }
    break;
  }

  const startY = Math.max(topInset, Math.min((pageHeight - measured.totalHeight) / 2, pageHeight - bottomInset - measured.totalHeight));
  let y = startY;
  doc.fillColor(TEXT_COLOR).font(fonts.regular).fontSize(fontSize).lineGap(lineGap);
  for (let index = 0; index < finalParagraphs.length; index += 1) {
    const para = finalParagraphs[index];
    const paragraphGap = index < finalParagraphs.length - 1 ? paragraphSpacing : 0;
    renderInlineParagraph({
      doc,
      paragraph: para,
      x,
      y,
      width: contentWidth,
      lineGap,
      paragraphGap,
      fonts,
      fontSize
    });
    y +=
      measured.heights[index] ??
      doc.heightOfString(stripInlineItalicsMarkers(para), {
        width: contentWidth,
        align: "left",
        lineGap,
        paragraphGap
      });
  }
}

class PdfKitProvider implements PDFProvider {
  private pageSize: string;

  constructor(pageSize: string) {
    this.pageSize = pageSize;
  }

  private renderQrPage(doc: any, qrPng: Buffer, qrUrl?: string, title = "Acces parent") {
    doc.addPage({ margins: { top: 0, right: 0, bottom: 0, left: 0 } });
    const margin = 48;
    doc.fontSize(18).text(title, margin, margin, {
      width: doc.page.width - margin * 2,
      align: "center"
    });
    const size = Math.min(240, doc.page.width - margin * 2);
    const x = (doc.page.width - size) / 2;
    const y = margin + 38;
    doc.image(qrPng, x, y, { width: size, height: size });
    if (qrUrl) {
      doc.fontSize(10).text(qrUrl, margin, y + size + 20, {
        width: doc.page.width - margin * 2,
        align: "center"
      });
    }
  }

  private async drawSpreadImagePage(params: {
    doc: any;
    imageItem: PreflightRenderItem;
    manifestImage: RenderManifestPage;
    placeholderPath: string;
    locale?: string;
  }): Promise<void> {
    const { doc, imageItem, manifestImage, placeholderPath, locale } = params;
    doc.addPage({ margins: { top: 0, right: 0, bottom: 0, left: 0 } });
    await placeImageWithFallback({
      item: imageItem,
      manifestPage: manifestImage,
      placeholderPath,
      deps: {
        loadImage: (source) => loadImageBuffer(source),
        drawImage: (image) => drawImageCover(doc, image),
        drawRectFallback: () => drawIllustrationUnavailableRect(doc, locale)
      }
    });
  }

  private drawSpreadTextPage(params: {
    doc: any;
    storyTitle: string;
    spread: SpreadRenderItem;
    childAge?: number;
    accentColor: string;
    fonts: RegisteredFonts;
  }): void {
    const { doc, storyTitle, spread, childAge, accentColor, fonts } = params;
    doc.addPage({ margins: { top: 0, right: 0, bottom: 0, left: 0 } });
    const pageW = doc.page.width;
    const pageH = doc.page.height;
    const borderInset = Math.max(18, Math.round(pageW * 0.04));
    const topInset = borderInset + 20;
    const bottomInset = borderInset + 24;
    const profile = getTypographyProfile(childAge);

    doc.save();
    doc.rect(0, 0, pageW, pageH).fill(CREAM_BACKGROUND);
    doc.lineWidth(1).strokeColor(accentColor).rect(borderInset, borderInset, pageW - borderInset * 2, pageH - borderInset * 2).stroke();
    doc.restore();

    let headingOffset = 0;
    if (spread.spreadNumber === 1) {
      doc
        .fillColor(accentColor)
        .font(fonts.semiBold)
        .fontSize(24)
        .text(storyTitle, borderInset + 20, borderInset + 14, {
          width: pageW - (borderInset + 20) * 2,
          align: "center"
        });
      headingOffset += 42;
    }

    if (spread.title) {
      doc
        .fillColor(accentColor)
        .font(fonts.semiBold)
        .fontSize(13)
        .text(spread.title, borderInset + 20, borderInset + 16 + headingOffset, {
          width: pageW - (borderInset + 20) * 2,
          align: "left"
        });
      headingOffset += 28;
    }

    renderCenteredParagraphs({
      doc,
      text: spread.text,
      fonts,
      profile,
      pageWidth: pageW,
      pageHeight: pageH,
      topInset: topInset + headingOffset,
      bottomInset,
      sideInset: borderInset + 16
    });

    doc
      .fillColor("#5a5a5a")
      .font(fonts.italic)
      .fontSize(10)
      .text(`${storyTitle}  •  ${spread.left.pageNumber}-${spread.right.pageNumber}`, borderInset + 20, pageH - borderInset - 18, {
        width: pageW - (borderInset + 20) * 2,
        align: "right"
      });
  }

  async generate(title: string, storyText: string, options?: PdfGenerateOptions): Promise<Buffer> {
    const doc = new PDFDocument({ size: this.pageSize, margin: 0, autoFirstPage: false });
    const chunks: Buffer[] = [];
    const storyPages = Array.isArray(options?.storyPages) ? options.storyPages : [];
    const storyTitle = normalizeText(title) || "Story";
    const placeholderPath = ensurePdfPlaceholderPath();
    const preflight =
      storyPages.length > 0
        ? buildStoryRenderItems({
            storyPages,
            totalPages: DEFAULT_STORY_TOTAL_PAGES,
            placeholderPath
          })
        : null;
    const manifest: RenderManifest | null = preflight
      ? {
          orderId: options?.debugOrderId ?? null,
          generatedAt: new Date().toISOString(),
          totalPages: DEFAULT_STORY_TOTAL_PAGES,
          pages: preflight.manifestPages
        }
      : null;
    const fonts = registerBookFonts(doc);

    return new Promise<Buffer>(async (resolve, reject) => {
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      if (options?.qrPng && (options.qrPlacement === "inside_cover" || options.qrPlacement === "both")) {
        this.renderQrPage(doc, options.qrPng, options.qrUrl, "Tableau de bord");
      }

      if (preflight) {
        const spreads = buildStorySpreads({
          items: preflight.items,
          manifestPages: manifest?.pages ?? [],
          locale: options?.locale
        });
        const universeToken =
          options?.universeId ??
          options?.universeName ??
          inferUniverseTokenFromPages(storyPages);
        const accentColor = getUniverseAccentColor(universeToken);
        for (const spread of spreads) {
          if (!spread.manifestImage) continue;
          await this.drawSpreadImagePage({
            doc,
            imageItem: spread.imageItem,
            manifestImage: spread.manifestImage,
            placeholderPath,
            locale: options?.locale
          });
          if (spread.manifestLeft && spread.manifestImage !== spread.manifestLeft) {
            syncSpreadManifest(spread.manifestImage, spread.manifestLeft);
          }
          if (spread.manifestRight && spread.manifestImage !== spread.manifestRight) {
            syncSpreadManifest(spread.manifestImage, spread.manifestRight);
          }
          this.drawSpreadTextPage({
            doc,
            storyTitle,
            spread,
            childAge: options?.childAge,
            accentColor,
            fonts
          });
        }
      } else {
        doc.addPage({ margins: { top: 0, right: 0, bottom: 0, left: 0 } });
        const pageW = doc.page.width;
        const pageH = doc.page.height;
        doc.rect(0, 0, pageW, pageH).fill(CREAM_BACKGROUND);
        renderCenteredParagraphs({
          doc,
          text: sanitizeRenderNarrativeText(storyText, options?.locale),
          fonts,
          profile: getTypographyProfile(options?.childAge),
          pageWidth: pageW,
          pageHeight: pageH,
          topInset: 56,
          bottomInset: 56,
          sideInset: 44
        });
      }

      if (options?.qrPng && (options.qrPlacement === "end" || options.qrPlacement === "both")) {
        this.renderQrPage(doc, options.qrPng, options.qrUrl, "Acces parent");
      }

      if (manifest) {
        writeRenderManifest(manifest, options);
      }
      doc.end();
    });
  }
}

export function createPDFProvider(config: PDFConfig): PDFProvider {
  if (config.provider === "mock") return new MockPDFProvider();
  return new PdfKitProvider(config.pageSize ?? "A4");
}
