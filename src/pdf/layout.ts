import { sanitizeNarrativeText } from "../domain/story/sanitize/sanitizePageText.js";

export type CoverRect = {
  drawW: number;
  drawH: number;
  x: number;
  y: number;
};

export type InlineTextSegment = {
  text: string;
  italic: boolean;
};

export function coverRect(
  imgW: number,
  imgH: number,
  pageW: number,
  pageH: number
): CoverRect {
  const safeImgW = Number.isFinite(imgW) && imgW > 0 ? imgW : pageW;
  const safeImgH = Number.isFinite(imgH) && imgH > 0 ? imgH : pageH;
  const safePageW = Number.isFinite(pageW) && pageW > 0 ? pageW : safeImgW;
  const safePageH = Number.isFinite(pageH) && pageH > 0 ? pageH : safeImgH;
  const scale = Math.max(safePageW / safeImgW, safePageH / safeImgH);
  const drawW = safeImgW * scale;
  const drawH = safeImgH * scale;
  const x = (safePageW - drawW) / 2;
  const y = (safePageH - drawH) / 2;
  return { drawW, drawH, x, y };
}

export function splitParagraphs(text: string): string[] {
  return String(text ?? "")
    .trim()
    .split(/\n\s*\n/g)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function inferOptionalTitle(page: {
  title?: string | null;
  sceneIntent?: string | null;
}): string | null {
  const explicit = String(page?.title ?? "").trim();
  if (!explicit) return null;
  const sanitized = sanitizeNarrativeText(explicit, "en").text;
  const safe = sanitized || explicit;
  if (safe.length <= 56) return safe;
  return `${safe.slice(0, 53).trim()}...`;
}

export function parseInlineItalics(text: string): InlineTextSegment[] {
  const raw = String(text ?? "");
  if (!raw.includes("*")) {
    return [{ text: raw, italic: false }];
  }
  const parts = raw.split("*");
  if (parts.length % 2 === 0) {
    return [{ text: raw, italic: false }];
  }
  const segments: InlineTextSegment[] = [];
  for (let index = 0; index < parts.length; index += 1) {
    const content = parts[index];
    if (index % 2 === 1 && !String(content ?? "").trim()) {
      return [{ text: raw, italic: false }];
    }
    if (!content) continue;
    segments.push({ text: content, italic: index % 2 === 1 });
  }
  return segments.length ? segments : [{ text: raw, italic: false }];
}

export function stripInlineItalicsMarkers(text: string): string {
  return parseInlineItalics(text)
    .map((segment) => segment.text)
    .join("");
}

export function sanitizeRenderNarrativeText(
  text: string,
  locale?: string | null
): string {
  const sanitized = sanitizeNarrativeText(text, locale ?? "fr").text;
  const safe = sanitized.trim();
  if (safe) return safe;
  const normalizedLocale = String(locale ?? "fr").toLowerCase();
  if (normalizedLocale.startsWith("fr")) {
    return "L'enfant avance d'un pas choisi.";
  }
  return "The child takes one chosen step.";
}
