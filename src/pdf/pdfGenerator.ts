import { renderBookA5Html } from "./templates/bookA5.js";
import { renderCoverA5Html } from "./templates/coverA5.js";
import { renderWrapCoverHtml } from "./templates/coverWrap.js";
import { renderActivityA4Html } from "./templates/activityA4.js";
import { renderCorrectionsA4Html } from "./templates/correctionsA4.js";
import { renderHtmlToPdf } from "./pdfRenderer.js";
import { maxCharsForAge, truncateNarrativeText, truncateText } from "./safeText.js";
import { inferOptionalTitle } from "./layout.js";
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
import { validateStoryTitle } from "../domain/story/title.js";

type StoryPage = { page?: number; text?: string; title?: string; heading?: string | null };
type StoryScene = { spread?: number; blocks?: string[]; heading?: string | null; title?: string | null };
type ImageResult = { page?: number; url?: string | null; provider?: string | null };
type ActivityPage = { page?: number; index?: number; instructions?: string; type?: string; content?: any };
type Correction = { page?: number; solution?: string };
type Spread = { index: number; imageUrl: string; heading?: string; paragraphs: string[] };

const SPREAD_COUNT = 12;
const ENGLISH_STOPWORDS = new Set([
  "the",
  "and",
  "with",
  "from",
  "this",
  "that",
  "into",
  "then",
  "when",
  "your",
  "will",
  "only",
  "must",
  "return",
  "output",
  "json",
  "seed",
  "prompt",
  "page",
  "story",
  "scene"
]);
const DIRECTIVE_PATTERNS: RegExp[] = [
  /\bdirective\b/i,
  /\bbeat_tag\b/i,
  /\boutput json\b/i,
  /\bsceneintent\b/i,
  /\bvariation_pack\b/i,
  /\bseed_used\b/i,
  /\btemplate_id\b/i,
  /\boutput schema\b/i,
  /\breturn strict json\b/i,
  /\bjson only\b/i,
  /\bstage[_ =:-]/i,
  /^\s*[A-Z0-9_]+:\s*.+$/m
];
const ENGLISH_LEAK_PATTERNS: RegExp[] = [
  /\bNearby\b/i,
  /\bThe rhythm\b/i,
  /\bsoftens\b/i,
  /\bsteadily\b/i,
  /\bOutput\b/i,
  /\bReturn\b/i,
  /\bdirective\b/i
];
const BAD_FRAGMENT_PATTERNS: RegExp[] = [
  /\bLa la\b/i,
  /\bvoit\s+,/i,
  /,\s*,/,
  /\s+,/,
  /:\s*$/,
  /\bplaceholder\b/i
];
const PLACEHOLDER_URL_PATTERN = /placeholder/i;
const LOCAL_PATH_PATTERN = /^(?:[a-zA-Z]:\\|\/)/;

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

function createPdfError(code: "FAILED_TEXT_QUALITY" | "FAILED_ASSETS_MISSING", message: string): Error {
  const err = new Error(message) as Error & { code?: string };
  err.code = code;
  return err;
}

function normalizeWhitespace(value: string): string {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function normalizeSentenceForHash(sentence: string): string {
  return sentence
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sentenceParts(text: string): string[] {
  return normalizeWhitespace(text)
    .split(/(?<=[.!?])\s+|\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function isEnglishHeavyLine(line: string): boolean {
  const tokens = line
    .toLowerCase()
    .match(/\p{L}[\p{L}'-]*/gu);
  if (!tokens || tokens.length === 0) return false;
  let stopwordHits = 0;
  for (const token of tokens) {
    if (ENGLISH_STOPWORDS.has(token)) {
      stopwordHits += 1;
      if (stopwordHits >= 2) return true;
    }
  }
  return false;
}

export function sanitizeAndValidateText(text: string): string[] {
  const normalized = normalizeWhitespace(text);
  if (!normalized) {
    throw createPdfError("FAILED_TEXT_QUALITY", "FAILED_TEXT_QUALITY: empty narrative page");
  }

  if (DIRECTIVE_PATTERNS.some((pattern) => pattern.test(normalized))) {
    throw createPdfError("FAILED_TEXT_QUALITY", "FAILED_TEXT_QUALITY: directive leakage detected");
  }
  if (ENGLISH_LEAK_PATTERNS.some((pattern) => pattern.test(normalized))) {
    throw createPdfError("FAILED_TEXT_QUALITY", "FAILED_TEXT_QUALITY: English leakage detected");
  }
  if (BAD_FRAGMENT_PATTERNS.some((pattern) => pattern.test(normalized))) {
    throw createPdfError("FAILED_TEXT_QUALITY", "FAILED_TEXT_QUALITY: malformed filler fragment detected");
  }

  const lines = normalized.split("\n").map((line) => line.trim()).filter(Boolean);
  const englishHeavyLines = lines.filter((line) => isEnglishHeavyLine(line)).length;
  if (englishHeavyLines > 2) {
    throw createPdfError("FAILED_TEXT_QUALITY", "FAILED_TEXT_QUALITY: too many English-heavy lines");
  }

  const paragraphs = normalized
    .split(/\n\s*\n/g)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  if (paragraphs.length === 0 || paragraphs.length > 6) {
    throw createPdfError("FAILED_TEXT_QUALITY", "FAILED_TEXT_QUALITY: invalid paragraph count");
  }

  return paragraphs;
}

function assertRepeatedSentenceGuard(spreads: Spread[]) {
  const counts = new Map<string, number>();
  for (const spread of spreads) {
    const seenInSpread = new Set<string>();
    for (const paragraph of spread.paragraphs) {
      for (const sentence of sentenceParts(paragraph)) {
        const normalized = normalizeSentenceForHash(sentence);
        if (!normalized || normalized.length < 12 || seenInSpread.has(normalized)) continue;
        seenInSpread.add(normalized);
        counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
      }
    }
  }
  for (const [sentence, count] of counts.entries()) {
    if (count > 2) {
      throw createPdfError(
        "FAILED_TEXT_QUALITY",
        `FAILED_TEXT_QUALITY: repeated sentence leak detected (${sentence.slice(0, 80)})`
      );
    }
  }
}

function normalizeStoryPagesForSpreads(storyPages: StoryPage[]): Array<Required<Pick<StoryPage, "page" | "text">> & StoryPage> {
  return storyPages
    .map((page, index) => ({
      ...page,
      page:
        typeof page?.page === "number" && Number.isFinite(page.page) ? Math.trunc(page.page) : index + 1,
      text: typeof page?.text === "string" ? page.text : ""
    }))
    .sort((a, b) => a.page - b.page);
}

function groupStoryPagesIntoSpreads(storyPages: StoryPage[]): Spread[] {
  const normalizedPages = normalizeStoryPagesForSpreads(storyPages);
  const pagesPerSpread =
    normalizedPages.length === SPREAD_COUNT * 2
      ? 2
      : normalizedPages.length === SPREAD_COUNT
      ? 1
      : 0;

  if (pagesPerSpread === 0) {
    throw createPdfError(
      "FAILED_TEXT_QUALITY",
      `FAILED_TEXT_QUALITY: expected ${SPREAD_COUNT} or ${SPREAD_COUNT * 2} story pages, got ${normalizedPages.length}`
    );
  }

  const spreads: Spread[] = [];
  for (let index = 0; index < SPREAD_COUNT; index += 1) {
    const start = index * pagesPerSpread;
    const slice = normalizedPages.slice(start, start + pagesPerSpread);
    const mergedText = slice.map((page) => normalizeWhitespace(page.text)).filter(Boolean).join("\n\n");
    const paragraphs = sanitizeAndValidateText(mergedText);
    const heading = inferOptionalTitle({
      title:
        (typeof slice[0]?.title === "string" && slice[0].title) ||
        (typeof slice[0]?.heading === "string" ? slice[0].heading : null)
    });
    spreads.push({
      index: index + 1,
      imageUrl: "",
      ...(heading ? { heading } : {}),
      paragraphs
    });
  }

  assertRepeatedSentenceGuard(spreads);
  return spreads;
}

async function isReachableAsset(url: string): Promise<boolean> {
  if (!url) return false;
  if (LOCAL_PATH_PATTERN.test(url)) {
    return fs.existsSync(url);
  }
  if (/^data:/i.test(url)) return true;
  const signal = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
    ? AbortSignal.timeout(5000)
    : undefined;
  try {
    const response = await fetch(url, { method: "HEAD", signal });
    if (response.ok) return true;
  } catch {
    // fallback to GET below
  }
  try {
    const response = await fetch(url, { method: "GET", signal });
    return response.ok;
  } catch {
    return false;
  }
}

async function assertSpreadAssetBarrier(spreads: Spread[], imageResults: ImageResult[]) {
  const byPage = new Map<number, ImageResult>();
  for (const image of imageResults) {
    const page = typeof image?.page === "number" ? Math.trunc(image.page) : null;
    if (!page || typeof image?.url !== "string" || !image.url.trim()) continue;
    byPage.set(page, image);
  }

  for (const spread of spreads) {
    const image = byPage.get(spread.index);
    if (!image?.url) {
      throw createPdfError("FAILED_ASSETS_MISSING", `FAILED_ASSETS_MISSING: missing image for spread ${spread.index}`);
    }
    const simMode = String(process.env.ODYSSEY_SIM_MODE ?? "").toLowerCase() === "true";
    if (!simMode) {
      if (String(image.provider ?? "").toLowerCase() === "placeholder") {
        throw createPdfError(
          "FAILED_ASSETS_MISSING",
          `FAILED_ASSETS_MISSING: placeholder image provider for spread ${spread.index}`
        );
      }
      if (PLACEHOLDER_URL_PATTERN.test(image.url)) {
        throw createPdfError(
          "FAILED_ASSETS_MISSING",
          `FAILED_ASSETS_MISSING: placeholder image URL for spread ${spread.index}`
        );
      }
    }
    if (!(await isReachableAsset(image.url))) {
      throw createPdfError(
        "FAILED_ASSETS_MISSING",
        `FAILED_ASSETS_MISSING: unreachable image asset for spread ${spread.index}`
      );
    }
    spread.imageUrl = image.url;
  }
}

export async function buildBookSpreads(params: {
  storyPages: StoryPage[];
  imageResults: ImageResult[];
}): Promise<Spread[]> {
  const spreads = groupStoryPagesIntoSpreads(params.storyPages);
  await assertSpreadAssetBarrier(spreads, params.imageResults);
  return spreads;
}

export async function generateBookPdf(params: {
  title?: string | null;
  storyPages?: StoryPage[];
  storyScenes?: StoryScene[];
  imageResults: ImageResult[];
  qrUrl?: string | null;
  childAge?: number;
  totalPages?: number;
  locale?: string | null;
}): Promise<Buffer> {
  const sourcePages =
    Array.isArray(params.storyScenes) && params.storyScenes.length
      ? params.storyScenes.map((scene, index) => ({
          page:
            typeof scene?.spread === "number" && Number.isFinite(scene.spread)
              ? Math.trunc(scene.spread)
              : index + 1,
          text: Array.isArray(scene?.blocks) ? scene.blocks.join("\n\n") : "",
          title: typeof scene?.title === "string" ? scene.title : undefined,
          heading: typeof scene?.heading === "string" ? scene.heading : null
        }))
      : params.storyPages ?? [];
  const maxChars = maxCharsForAge(params.childAge ?? 7);
  const truncationEvents: Array<{ page: number | null; beforeChars: number; afterChars: number }> = [];
  const normalizedPages = sourcePages.map((page) => {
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
  const pageStats = normalizedPages.map((page) => {
    const text = typeof (page as any)?.text === "string" ? (page as any).text : "";
    const pageNo = typeof (page as any)?.page === "number" ? (page as any).page : null;
    return {
      page: pageNo,
      chars: text.length,
      words: countWordsForPdfDebug(text),
      hasImage: pageNo ? params.imageResults.some((item) => item.page === pageNo && Boolean(item.url)) : false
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
  const spreads = await buildBookSpreads({
    storyPages: normalizedPages,
    imageResults: params.imageResults
  });
  const html = renderBookA5Html({
    title: params.title,
    spreads,
    locale: params.locale ?? "fr",
    childAge: params.childAge ?? null
  });
  console.log(
    JSON.stringify({
      event: "pdf.render_html_ready",
      htmlChars: html.length,
      pages: spreads.length * 2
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

const BANNED_COVER_TITLE_PATTERNS = [
  /\bmagique\b/i,
  /\bincroyable\b/i,
  /\baventure\b/i,
  /\bpeur\b/i
];

const COVER_UNIVERSE_MOTIFS: Record<string, string> = {
  FOREST: "lisiere",
  OCEAN: "marees",
  SPACE: "orbites",
  DESERT: "dunes",
  CITY: "toits",
  CASTLE: "tours"
};

const COVER_FEAR_MOTIFS: Record<string, string> = {
  darkness: "ombres claires",
  separation: "liens lointains",
  monsters: "formes voilees",
  noise: "souffles graves",
  school: "premiers seuils",
  sleeping_alone: "nuits vastes",
  new_places: "passages inconnus",
  making_mistakes: "gestes fragiles",
  being_laughed_at: "regards lointains",
  storms: "vents leves",
  animals: "rencontres mobiles",
  doctor: "portes blanches"
};

const COVER_ARCHETYPE_TONES: Record<string, string> = {
  explorer: "vers le cap",
  pathfinder: "vers le cap",
  guardian: "en veille",
  knight: "en veille",
  light_carrier: "en veille",
  builder: "a mains sures",
  tinkerer: "a mains sures",
  weaver: "a mains sures",
  listener: "a l'ecoute",
  memory: "a l'ecoute",
  detective: "a l'ecoute"
};

function countTitleWords(value: string): number {
  return value.match(/\p{L}[\p{L}'-]*/gu)?.length ?? 0;
}

function normalizeInlineText(value: string | null | undefined): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitIntoParagraphs(text: string, maxParagraphs = 3): string[] {
  const normalized = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!normalized) return [];
  const explicit = normalized
    .split(/\n\s*\n/g)
    .map((paragraph) => normalizeInlineText(paragraph))
    .filter(Boolean);
  if (explicit.length > 0) {
    return explicit.slice(0, maxParagraphs);
  }
  const sentences = normalized
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => normalizeInlineText(sentence))
    .filter(Boolean);
  if (sentences.length <= maxParagraphs) return [normalizeInlineText(normalized)];
  const chunkSize = Math.ceil(sentences.length / maxParagraphs);
  const paragraphs: string[] = [];
  for (let index = 0; index < sentences.length; index += chunkSize) {
    paragraphs.push(sentences.slice(index, index + chunkSize).join(" "));
  }
  return paragraphs.slice(0, maxParagraphs);
}

function isStrongCoverTitle(value: string): boolean {
  const normalized = normalizeInlineText(value);
  if (!normalized || normalized.length > 60) return false;
  const words = countTitleWords(normalized);
  if (words < 3 || words > 9) return false;
  if (!validateStoryTitle(normalized, "fr").ok) return false;
  if (BANNED_COVER_TITLE_PATTERNS.some((pattern) => pattern.test(normalized))) return false;
  return true;
}

function resolveCoverMotif(universeId: string | null | undefined, fearLabel: string | null | undefined): string {
  const universe =
    COVER_UNIVERSE_MOTIFS[
      String(universeId ?? "")
        .toUpperCase()
        .replace(/[^A-Z]/g, "")
    ] ?? "horizons";
  const fear = COVER_FEAR_MOTIFS[String(fearLabel ?? "").toLowerCase()] ?? "signes calmes";
  return `${universe} ${fear}`.trim();
}

function resolveArchetypeTone(archetype: string | null | undefined): string {
  const normalized = String(archetype ?? "").toLowerCase();
  for (const [token, tone] of Object.entries(COVER_ARCHETYPE_TONES)) {
    if (normalized.includes(token)) return tone;
  }
  return "vers le seuil";
}

function buildPoeticCoverTitle(params: {
  universeId?: string | null;
  fearLabel?: string | null;
  archetype?: string | null;
}): string {
  const motif = resolveCoverMotif(params.universeId, params.fearLabel).split(/\s+/);
  const tone = resolveArchetypeTone(params.archetype);
  const candidates = [
    `A la ${motif[0] ?? "lisiere"} des ${motif.slice(1).join(" ") || "silences"}`,
    `Sous ${motif.slice(0, 2).join(" ") || "un ciel clair"} ${tone}`,
    `Le cap des ${motif.slice(1).join(" ") || "horizons"}`
  ].map((candidate) => normalizeInlineText(candidate));
  return candidates.find((candidate) => isStrongCoverTitle(candidate)) ?? "Au seuil des lueurs";
}

function buildCoverTagline(params: {
  universeId?: string | null;
  archetype?: string | null;
}): string {
  const universe =
    COVER_UNIVERSE_MOTIFS[
      String(params.universeId ?? "")
        .toUpperCase()
        .replace(/[^A-Z]/g, "")
    ] ?? "horizons";
  return normalizeInlineText(`Un pas plus calme vers les ${universe}.`);
}

function shortenSpineTitle(value: string): string {
  const normalized = normalizeInlineText(value);
  if (normalized.length <= 40) return normalized;
  const shortened = normalized.split(/\s+/).slice(0, 6).join(" ");
  return shortened.length <= 40 ? shortened : `${shortened.slice(0, 37).trim()}...`;
}

function buildFallbackSynopsis(params: {
  childName: string;
  universeId?: string | null;
  fearLabel?: string | null;
  archetype?: string | null;
}): string {
  const child = firstName(params.childName) || "L'enfant";
  const universe =
    COVER_UNIVERSE_MOTIFS[
      String(params.universeId ?? "")
        .toUpperCase()
        .replace(/[^A-Z]/g, "")
    ] ?? "horizons";
  const fear = COVER_FEAR_MOTIFS[String(params.fearLabel ?? "").toLowerCase()] ?? "signes calmes";
  const tone = resolveArchetypeTone(params.archetype);
  return [
    `${child} avance dans un monde de ${universe}, ou chaque decor semble ouvrir une porte de plus vers l'inconnu. Sous la beaute du paysage, quelque chose demeure retenu, comme si les ${fear} attendaient qu'un regard plus attentif ose enfin les approcher sans les brusquer.`,
    `Au fil des pages, le mouvement se deplace moins vers l'exploit que vers une facon neuve d'habiter le voyage. Le doute change de texture, la respiration trouve son rythme, et le coeur apprend ${tone} sans bruit, avec une confiance encore fragile mais deja bien vivante.`,
    `Cette traversee laisse pressentir une croissance intime, un elan plus juste, une lumiere qui ne promet pas des reponses simples mais une presence plus vaste face au monde. Le mystere demeure, et c'est justement la qu'une force nouvelle commence a prendre forme.`
  ].join("\n\n");
}

function resolveSynopsisText(params: {
  synopsis?: string | null;
  childName: string;
  universeId?: string | null;
  fearLabel?: string | null;
  archetype?: string | null;
}): string {
  const paragraphs = splitIntoParagraphs(String(params.synopsis ?? ""), 3);
  if (paragraphs.length === 3) {
    return paragraphs.join("\n\n");
  }
  return buildFallbackSynopsis(params);
}

function formatDisplaySiteUrl(value: string | null): string {
  const normalized = normalizeSiteUrl(value) ?? "odyssey.example";
  return normalized.startsWith("www.") ? normalized : `www.${normalized}`;
}

function buildLibraryUrl(value: string | null): string | null {
  const normalized = normalizeSiteUrl(value);
  if (!normalized) return null;
  return `https://${normalized}/library`;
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
  fearLabel?: string | null;
  archetype?: string | null;
  paperThicknessMmPerPage?: number;
}): Promise<Buffer> {
  const spec = getCoverWrapSpec({
    productType: params.productType,
    totalPages: params.totalPages,
    paperThicknessMmPerPage: params.paperThicknessMmPerPage
  });
  const accentColor = getUniverseAccentColor(params.universeId);
  const spineColor = params.productType === "BOOK_A4" ? "#EFE6D4" : "#ECE7DE";
  const normalizedSiteUrl = normalizeSiteUrl(params.siteUrl);
  const qrTargetUrl = /^https?:\/\//i.test(params.qrTargetUrl)
    ? params.qrTargetUrl
    : buildLibraryUrl(normalizedSiteUrl) ?? "https://odyssey.example/library";
  const qrPng = await generateQrPng(qrTargetUrl, {
    margin: 4,
    scale: 10,
    darkColor: "#000000",
    lightColor: "#FFFFFF"
  });
  const qrDataUrl = `data:image/png;base64,${qrPng.toString("base64")}`;
  const logoDataUrl = loadLogoDataUrl();
  const childFirst = firstName(params.childName);
  const storyTitle = isStrongCoverTitle(params.storyTitle)
    ? escapeTitleLike(params.storyTitle)
    : buildPoeticCoverTitle({
        universeId: params.universeId,
        fearLabel: params.fearLabel,
        archetype: params.archetype
      });
  const workbookTitle = escapeTitleLike(params.workbookTitle) || "Cahier d'activites";
  const subtitle = escapeTitleLike(params.subtitle) || `Une odyssee pour ${childFirst}`;
  const bookBackBlurb = resolveSynopsisText({
    synopsis: params.bookBackBlurb,
    childName: params.childName,
    universeId: params.universeId,
    fearLabel: params.fearLabel,
    archetype: params.archetype
  });
  const html = renderWrapCoverHtml({
    spec,
    productType: params.productType,
    storyTitle,
    workbookTitle,
    spineTitle: shortenSpineTitle(params.productType === "BOOK_A4" ? storyTitle : workbookTitle),
    childFirstName: childFirst,
    subtitle,
    bookBackBlurb,
    workbookBackBlurb:
      escapeTitleLike(params.workbookBackBlurb) ||
      "Exercices progressifs en lien direct avec l'odyssee.",
    backTagline:
      params.productType === "BOOK_A4"
        ? buildCoverTagline({ universeId: params.universeId, archetype: params.archetype })
        : undefined,
    siteUrl: formatDisplaySiteUrl(normalizedSiteUrl),
    qrImageDataUrl: qrDataUrl,
    frontImageUrl: params.frontImageUrl ?? null,
    backImageUrl: params.backImageUrl ?? null,
    logoDataUrl,
    accentColor,
    spineColor,
    copyrightLine: "(c) ODYSSEY 2026"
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
