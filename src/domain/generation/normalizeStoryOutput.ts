import type { StoryOutput } from "./storyOutput.schema.js";
import {
  hasEnglishLeak,
  sanitizeNarrativeText,
  STORY_BADGE_FORBIDDEN_PATTERNS
} from "../story/sanitize/sanitizePageText.js";
import { sanitizeStoryTitle } from "../story/title.js";

type Page = StoryOutput["pages"][number];

const ENGLISH_MARKER_PATTERN =
  /\b(the|and|with|from|that|this|there|here|will|would|could|should|are|is|was|were|you|your|our|their|hero|story|scene|step|light|nearby)\b/i;
const FRENCH_SIGNAL_PATTERN =
  /[\u00C0-\u017F]|\b(le|la|les|de|des|du|un|une|et|dans|sur|avec|pour|au|aux|que|qui|ne|pas|se|son|sa|ses)\b/i;
const FALLBACK_FR_SENTENCES = [
  "Le heros observe le lieu et choisit son rythme.",
  "Il avance avec prudence et garde son cap.",
  "Un detail du decor l'aide a mieux comprendre la suite.",
  "La scene se ferme sur une action simple et concrete."
];
const STRUCTURAL_PLACEHOLDER_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\ble\s+heros\b/gi, replacement: "l'enfant" },
  {
    pattern: /\bpremiere tentative echoue\b/gi,
    replacement: "la premiere tentative se complique"
  },
  { pattern: /\bacte\s*\d+\b/gi, replacement: " " },
  { pattern: /\bbeat\b/gi, replacement: " " },
  { pattern: /{{[^}]*}}/g, replacement: " " }
];

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
    .filter(Boolean);
}

function normalizeString(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  return String(value);
}

function isFrenchLocale(locale: string | null | undefined): boolean {
  return String(locale ?? "fr")
    .trim()
    .toLowerCase()
    .startsWith("fr");
}

function splitSentences(text: string): string[] {
  const normalized = String(text ?? "").replace(/\r\n/g, "\n");
  return normalized
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

function stripBadgeWording(text: string): string {
  let next = String(text ?? "");
  for (const pattern of STORY_BADGE_FORBIDDEN_PATTERNS) {
    next = next.replace(pattern, " ");
  }
  return next.replace(/\s+/g, " ").trim();
}

function stripStructuralPlaceholders(text: string): string {
  let next = String(text ?? "");
  for (const entry of STRUCTURAL_PLACEHOLDER_PATTERNS) {
    next = next.replace(entry.pattern, entry.replacement);
  }
  return next.replace(/\s+/g, " ").trim();
}

function looksFrenchSentence(sentence: string): boolean {
  const value = String(sentence ?? "").trim();
  if (!value) return false;
  if (ENGLISH_MARKER_PATTERN.test(value)) return false;
  if (FRENCH_SIGNAL_PATTERN.test(value)) return true;
  return true;
}

function buildParagraphs(sentences: string[], targetCount: number): string[] {
  const safeTarget = Math.max(2, Math.min(4, Math.trunc(targetCount || 2)));
  const queue = [...sentences];
  let fallbackCursor = 0;
  while (queue.length < safeTarget) {
    queue.push(FALLBACK_FR_SENTENCES[fallbackCursor % FALLBACK_FR_SENTENCES.length]);
    fallbackCursor += 1;
  }

  const paragraphs: string[] = [];
  let cursor = 0;
  for (let index = 0; index < safeTarget; index += 1) {
    const remainingSentences = queue.length - cursor;
    const remainingGroups = safeTarget - index;
    const take = Math.max(1, Math.ceil(remainingSentences / remainingGroups));
    const chunk = queue.slice(cursor, cursor + take).join(" ").trim();
    if (chunk) paragraphs.push(chunk);
    cursor += take;
  }
  return paragraphs.slice(0, 4);
}

function enforcePageParagraphs(rawText: string, locale: string): string {
  const normalizedRaw = stripStructuralPlaceholders(
    String(rawText ?? "").replace(/\r\n/g, "\n").trim()
  );
  const explicitParagraphs = normalizedRaw
    .split(/\n{2,}/)
    .map((paragraph) => sanitizeNarrativeText(paragraph, locale).text)
    .map((paragraph) => stripStructuralPlaceholders(paragraph))
    .map((paragraph) => stripBadgeWording(paragraph))
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const shouldKeepExplicit = explicitParagraphs.length >= 2 && explicitParagraphs.length <= 4;

  let paragraphs = shouldKeepExplicit
    ? explicitParagraphs
    : (() => {
        const sanitized = stripStructuralPlaceholders(
          stripBadgeWording(sanitizeNarrativeText(normalizedRaw, locale).text)
        );
        let sentences = splitSentences(sanitized);
        if (isFrenchLocale(locale)) {
          sentences = sentences.filter((sentence) => looksFrenchSentence(sentence));
        }
        if (!sentences.length) {
          sentences = [...FALLBACK_FR_SENTENCES];
        }
        const targetCount = sentences.length >= 9 ? 4 : sentences.length >= 5 ? 3 : 2;
        return buildParagraphs(sentences, targetCount);
      })();

  paragraphs = paragraphs
    .map((paragraph) => stripStructuralPlaceholders(paragraph))
    .map((paragraph) => stripBadgeWording(paragraph))
    .map((paragraph) => paragraph.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  if (isFrenchLocale(locale)) {
    paragraphs = paragraphs.filter(
      (paragraph) => !hasEnglishLeak(paragraph, locale) && !ENGLISH_MARKER_PATTERN.test(paragraph)
    );
  }

  if (paragraphs.length < 2) {
    paragraphs = buildParagraphs([...FALLBACK_FR_SENTENCES], 2);
  }
  if (paragraphs.length > 4) {
    paragraphs = paragraphs.slice(0, 4);
  }

  return paragraphs.join("\n\n");
}

export function normalizeStoryOutput(story: StoryOutput): StoryOutput {
  const locale = String((story as any)?.locale ?? "fr");
  const pages: Page[] = Array.isArray(story.pages)
    ? story.pages.map((page) => {
        const rawText = normalizeString((page as any).text);
        const normalizedText = enforcePageParagraphs(rawText, locale);
        return {
          ...page,
          text: normalizedText || rawText,
          sceneIntent: normalizeString((page as any).sceneIntent || (page as any).beat_tag),
          secondaryCharacters: normalizeStringArray((page as any).secondaryCharacters),
          externalChallenge: normalizeString((page as any).externalChallenge),
          internalChallenge: normalizeString((page as any).internalChallenge)
        };
      })
    : [];
  return {
    ...story,
    title: sanitizeStoryTitle(story.title) || normalizeString(story.title) || "Histoire",
    pages
  };
}
