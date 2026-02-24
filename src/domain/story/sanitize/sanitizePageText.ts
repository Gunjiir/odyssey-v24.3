const META_BEAT_PATTERNS: RegExp[] = [
  /\bORDINARY_WORLD\b/,
  /\bCALL_TO_ADVENTURE\b/,
  /\bEXPLORATION\b/,
  /\bRISING_DIFFICULTY\b/,
  /\bFAILED_ATTEMPT\b/,
  /\bDOUBT\b/,
  /\bDECISION\b/,
  /\bSHIFT\b/,
  /\bCLIMAX\b/,
  /\bNUANCED_RESOLUTION\b/
];

const META_PHRASE_PATTERNS: RegExp[] = [
  /\bThe rhythm\b/i,
  /\bLa scene avance\b/i,
  /\bLa sc[eè]ne avance\b/i,
  /\bUne petite sc[eè]ne\b/i,
  /\bsceneIntent\b/i,
  /\bexternalChallenge\b/i,
  /\binternalChallenge\b/i,
  /\btemplate guidance\b/i,
  /\boutput schema\b/i
];

const META_LINE_PATTERNS: RegExp[] = [
  ...META_BEAT_PATTERNS,
  ...META_PHRASE_PATTERNS,
  /^\s*(?:beat|pace|sceneIntent|externalChallenge|internalChallenge)\s*:/i
];

const META_BRACKET_PATTERN =
  /[\[(](?=[^\])]{0,160}(?:sceneintent|externalchallenge|internalchallenge|beat|template|prompt|instruction)[^\])]{0,160})[^\])]{1,200}[\])]/gi;

const FR_ENGLISH_LEAK_PATTERNS: RegExp[] = [
  /\bNearby\b/i,
  /\bThe rhythm\b/i,
  /\bsoftens\b/i,
  /\bsteadily\b/i,
  /\bunder that light\b/i,
  /\ba breath later\b/i,
  /\bthe scene advances\b/i,
  /\beverything will be fine\b/i
];

const BADGE_LEAK_PATTERNS: RegExp[] = [
  /\bbadge\b/i,
  /\bm[eé]daille\b/i,
  /\br[eé]compense\b/i,
  /\bc(?:oe|oeu|œ)ur vaillant\b/i
];

function normalizeLocale(locale: string | null | undefined): string {
  return String(locale ?? "fr").trim().toLowerCase();
}

function sentenceSplit(text: string): string[] {
  return String(text ?? "")
    .replace(/\r\n/g, "\n")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export type SanitizeNarrativeResult = {
  text: string;
  removedRatio: number;
  removedChars: number;
  originalChars: number;
  hadMetaLeak: boolean;
  hadEnglishLeak: boolean;
  hadBadgeLeak: boolean;
};

export const STORY_META_FORBIDDEN_PATTERNS = META_LINE_PATTERNS;
export const STORY_ENGLISH_LEAK_PATTERNS_FR = FR_ENGLISH_LEAK_PATTERNS;
export const STORY_BADGE_FORBIDDEN_PATTERNS = BADGE_LEAK_PATTERNS;

export function hasMetaLeak(text: string): boolean {
  const value = String(text ?? "");
  return META_LINE_PATTERNS.some((pattern) => pattern.test(value));
}

export function hasEnglishLeak(text: string, locale: string | null | undefined): boolean {
  const normalizedLocale = normalizeLocale(locale);
  if (!normalizedLocale.startsWith("fr")) return false;
  const value = String(text ?? "");
  return FR_ENGLISH_LEAK_PATTERNS.some((pattern) => pattern.test(value));
}

export function hasBadgeLeak(text: string): boolean {
  const value = String(text ?? "");
  return BADGE_LEAK_PATTERNS.some((pattern) => pattern.test(value));
}

export function sanitizeNarrativeText(
  text: string,
  locale: string | null | undefined
): SanitizeNarrativeResult {
  const original = String(text ?? "");
  const hadMetaLeak = hasMetaLeak(original);
  const hadEnglishLeak = hasEnglishLeak(original, locale);
  const hadBadgeLeak = hasBadgeLeak(original);
  const normalizedLocale = normalizeLocale(locale);

  let working = original.replace(META_BRACKET_PATTERN, " ");

  const keptLines = working
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .filter((line) => !META_LINE_PATTERNS.some((pattern) => pattern.test(line)));
  working = keptLines.join("\n");

  const keptSentences = sentenceSplit(working).filter((sentence) => {
    if (META_LINE_PATTERNS.some((pattern) => pattern.test(sentence))) return false;
    if (BADGE_LEAK_PATTERNS.some((pattern) => pattern.test(sentence))) return false;
    if (normalizedLocale.startsWith("fr")) {
      if (FR_ENGLISH_LEAK_PATTERNS.some((pattern) => pattern.test(sentence))) return false;
    }
    return true;
  });

  const sanitized = keptSentences.join(" ").replace(/\s+/g, " ").trim();
  const removedChars = Math.max(0, original.length - sanitized.length);
  const removedRatio = original.length > 0 ? removedChars / original.length : 0;

  return {
    text: sanitized,
    removedRatio,
    removedChars,
    originalChars: original.length,
    hadMetaLeak,
    hadEnglishLeak,
    hadBadgeLeak
  };
}
