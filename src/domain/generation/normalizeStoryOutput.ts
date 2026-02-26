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
  "L'enfant observe le lieu et choisit son rythme.",
  "Il avance avec prudence et garde son cap.",
  "Un detail du decor l'aide a mieux comprendre la suite.",
  "La scene se ferme sur une action simple et concrete."
];
const QA_TEMPLATE_SENTENCE_PATTERNS: RegExp[] = [
  /\bcount three (?:calm )?breaths\b/i,
  /\bfor avancer\b/i,
  /\bpour avancer,\s*l'enfant count\b/i,
  /\bpour avancer,\s*l'enfant\b/i,
  /\bpour avancer\s+l'enfant\b/i,
  /\ble geste reste concret:\s*l'enfant choisit avance d'un pas\b/i,
  /\ble decor repond par un detail utile\b/i,
  /\bla phrase de refuge revient en memoire,\s*sans effacer la peur\b/i,
  /\bthe child watches, breathes, then takes one chosen step\b/i
];
const BROKEN_PLACEHOLDER_SENTENCE_PATTERNS: RegExp[] = [
  /"\s*,\s*murmure\s*,/i,
  /\b(?:Le|La|Les)\s*(?:,|\.)/i,
  /\b(?:Le|La)\s+(?:scintille|brille|guide|revient|reste)\b/i,
  /\bdeclencheur revient\s*:/i,
  /\bse concentre sur le\s*,/i,
  /\bsur le au loin\b/i,
  /^\s*[a-zà-ÿ-]+\s+revient comme un repere discret\.\s*$/iu,
  /^\s*[a-zà-ÿ-]+\s+[a-zà-ÿ-]+\s+[A-ZÀ-Ý][\p{L}'-]+\s+/u,
  /\breste l[aà],?\s+sans un mot\b/i,
  /\bdu\s*(?:,|\.)/i,
  /\bde la\s*(?:,|\.)/i,
  /\bde l'\s*(?:,|\.)/i,
  /\bson doudou,\s*,/i,
  /\bles souvenirs de l'accompagnent\b/i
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

function normalizeSentenceKey(sentence: string): string {
  return String(sentence ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[*"“”«»]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stripTemplateAndBrokenSentences(text: string, locale: string): string {
  const paragraphs = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const cleanedParagraphs = paragraphs
    .map((paragraph) => {
      const sentences = splitSentences(paragraph);
      const kept = sentences.filter((sentence) => {
        const value = String(sentence ?? "").trim();
        if (!value) return false;
        if (QA_TEMPLATE_SENTENCE_PATTERNS.some((pattern) => pattern.test(value))) return false;
        if (BROKEN_PLACEHOLDER_SENTENCE_PATTERNS.some((pattern) => pattern.test(value))) return false;
        if (isFrenchLocale(locale) && /\bcount three\b/i.test(value)) return false;
        const key = normalizeSentenceKey(value);
        if (!key) return false;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return kept.join(" ").trim();
    })
    .filter(Boolean);
  if (cleanedParagraphs.length) return cleanedParagraphs.join("\n\n");
  const fallbackSentences = splitSentences(String(text ?? "")).filter((sentence) => {
    const value = String(sentence ?? "").trim();
    if (!value) return false;
    if (QA_TEMPLATE_SENTENCE_PATTERNS.some((pattern) => pattern.test(value))) return false;
    if (BROKEN_PLACEHOLDER_SENTENCE_PATTERNS.some((pattern) => pattern.test(value))) return false;
    return true;
  });
  return fallbackSentences.join(" ").trim();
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
  const safeTarget = Math.max(2, Math.min(3, Math.trunc(targetCount || 2)));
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
  return paragraphs.slice(0, 3);
}

function enforcePageParagraphs(rawText: string, locale: string, targetParagraphs?: number): string {
  const safeTarget = Math.max(2, Math.min(3, Math.trunc(targetParagraphs || 2)));
  const normalizedRaw = stripTemplateAndBrokenSentences(
    stripStructuralPlaceholders(String(rawText ?? "").replace(/\r\n/g, "\n").trim()),
    locale
  );
  const explicitParagraphs = normalizedRaw
    .split(/\n{2,}/)
    .map((paragraph) => stripTemplateAndBrokenSentences(paragraph, locale))
    .map((paragraph) => sanitizeNarrativeText(paragraph, locale).text)
    .map((paragraph) => stripStructuralPlaceholders(paragraph))
    .map((paragraph) => stripBadgeWording(paragraph))
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const shouldKeepExplicit = explicitParagraphs.length === safeTarget;

  let paragraphs = shouldKeepExplicit
    ? explicitParagraphs
    : (() => {
        const sanitized = stripStructuralPlaceholders(
          stripBadgeWording(
            stripTemplateAndBrokenSentences(sanitizeNarrativeText(normalizedRaw, locale).text, locale)
          )
        );
        let sentences = splitSentences(sanitized);
        if (isFrenchLocale(locale)) {
          sentences = sentences.filter((sentence) => looksFrenchSentence(sentence));
        }
        if (!sentences.length) {
          sentences = [...FALLBACK_FR_SENTENCES];
        }
        return buildParagraphs(sentences, safeTarget);
      })();

  paragraphs = paragraphs
    .map((paragraph) => stripTemplateAndBrokenSentences(paragraph, locale))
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
  if (paragraphs.length > 3) {
    paragraphs = paragraphs.slice(0, 3);
  }

  return paragraphs.join("\n\n");
}

export function normalizeStoryOutput(story: StoryOutput): StoryOutput {
  const locale = String((story as any)?.locale ?? "fr");
  const heroAge = Number((story as any)?.hero?.age ?? NaN);
  const targetParagraphs = Number.isFinite(heroAge) && heroAge <= 6 ? 2 : 3;
  const pages: Page[] = Array.isArray(story.pages)
    ? story.pages.map((page) => {
        const rawText = normalizeString((page as any).text);
        const normalizedText = enforcePageParagraphs(rawText, locale, targetParagraphs);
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
