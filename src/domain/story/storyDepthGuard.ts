export type StoryDepthIssue = {
  code: string;
  message: string;
  pages?: number[];
};

export type StoryDepthOptions = {
  requireContradiction?: boolean;
  relaxedFailedAttempt?: boolean;
};

type PageText = { page: number; text: string };

const BANNED_REASSURANCE_PATTERNS: RegExp[] = [
  /\bn'aie pas peur\b/gi,
  /\bne t'?inqui(?:e|\u00e8)te pas\b/gi,
  /\btout ira bien\b/gi,
  /\beverything will be fine\b/gi,
  /\bdon'?t worry,?\s*everything is fine\b/gi,
  /\bdo not worry,?\s*everything is fine\b/gi
];

const HESITATION_MARKERS = [
  "give up",
  "wanted to stop",
  "wants to stop",
  "hesitated",
  "step back",
  "abandonner",
  "renoncer",
  "hesite",
  "h\u00e9site",
  "veut arreter"
];

const FAILED_ATTEMPT_MARKERS = [
  "first attempt fails",
  "failed attempt",
  "the plan falls apart",
  "premiere tentative echoue",
  "premi\u00e8re tentative \u00e9choue",
  "tentative echoue",
  "tentative \u00e9choue",
  "plan se defait"
];

const SOFT_FAILED_ATTEMPT_MARKERS = [
  "bloque",
  "bloqué",
  "se bloque",
  "resiste",
  "résiste",
  "cede sous ses pieds",
  "cède sous ses pieds",
  "glisse",
  "recul",
  "recule",
  "s'arrete",
  "s'arrête",
  "n'avance plus",
  "trop fort",
  "grondement",
  "ombre se dresse",
  "passage se referme",
  "heurte",
  "bute",
  "vacille"
];

const CONTRADICTION_PATTERNS = [
  /\bi want to\b[\s\S]{0,80}\bbut\b/i,
  /\bje veux\b[\s\S]{0,80}\bmais\b/i,
  /\bone thought says\b[\s\S]{0,80}\banother\b/i
];

const FEAR_ERASED_PATTERNS = [
  /\bno longer afraid\b/i,
  /\bfear vanished\b/i,
  /\bplus peur\b/i,
  /\bpeur a disparu\b/i
];

const SUBTLE_OPENING_HINTS = [
  "another dawn",
  "next light",
  "tomorrow",
  "une autre aube",
  "demain",
  "reste a apprendre",
  "still learning",
  "still to learn",
  "commencer",
  "horizon",
  "plus loin",
  "encore a decouvrir",
  "encore a comprendre"
];

const SEQUEL_BAIT_PATTERNS = [/to be continued/i, /\bpart 2\b/i, /\bnext episode\b/i];

function toPageTexts(storyTextOrPages: string | string[] | PageText[]): PageText[] {
  if (typeof storyTextOrPages === "string") {
    return [{ page: 1, text: storyTextOrPages }];
  }
  if (!Array.isArray(storyTextOrPages)) {
    return [];
  }
  if (!storyTextOrPages.length) return [];
  if (typeof storyTextOrPages[0] === "string") {
    return (storyTextOrPages as string[]).map((text, idx) => ({ page: idx + 1, text }));
  }
  return (storyTextOrPages as PageText[]).map((page) => ({
    page: Number(page.page) || 0,
    text: String(page.text ?? "")
  }));
}

function hasMarker(text: string, markers: string[]) {
  const normalized = text.toLowerCase();
  return markers.some((marker) => normalized.includes(marker));
}

function findPagesForPattern(pages: PageText[], pattern: RegExp): number[] {
  const safePattern = new RegExp(pattern.source, pattern.flags.replace(/g/g, ""));
  return pages
    .filter((page) => safePattern.test(page.text))
    .map((page) => page.page)
    .filter((page) => page > 0);
}

function localePatterns(locale: string | null | undefined): RegExp[] {
  const normalized = String(locale ?? "fr").toLowerCase();
  if (normalized.startsWith("fr")) {
    return BANNED_REASSURANCE_PATTERNS;
  }
  if (normalized.startsWith("en")) {
    return BANNED_REASSURANCE_PATTERNS.filter((pattern) =>
      /(everything|worry)/i.test(pattern.source)
    );
  }
  return BANNED_REASSURANCE_PATTERNS;
}

export function sanitizeReassuranceLoops(text: string, locale?: string | null) {
  let next = text;
  for (const pattern of localePatterns(locale)) {
    next = next.replace(
      pattern,
      "the uncertainty remains, and the child keeps moving with care"
    );
  }
  return next.replace(/\s+/g, " ").trim();
}

export function validateStoryDepth(
  storyTextOrPages: string | string[] | PageText[],
  locale?: string | null,
  options?: StoryDepthOptions
): StoryDepthIssue[] {
  const pages = toPageTexts(storyTextOrPages);
  const issues: StoryDepthIssue[] = [];
  const patterns = localePatterns(locale);
  const requireContradiction = options?.requireContradiction ?? true;
  const relaxedFailedAttempt = options?.relaxedFailedAttempt ?? false;

  for (const pattern of patterns) {
    const matchedPages = findPagesForPattern(pages, pattern);
    if (matchedPages.length) {
      issues.push({
        code: "BANNED_REASSURANCE",
        message: `Banned reassurance pattern found: ${pattern.source}`,
        pages: matchedPages
      });
    }
  }

  const doubtPages = pages.filter((page) => page.page >= 7 && page.page <= 9);
  const hasHesitation = doubtPages.some((page) => hasMarker(page.text, HESITATION_MARKERS));
  if (!hasHesitation) {
    issues.push({
      code: "MISSING_HESITATION",
      message: "Missing hesitation or give-up beat in pages 7-9",
      pages: doubtPages.map((page) => page.page)
    });
  }

  const hasFailedAttempt = doubtPages.some((page) => hasMarker(page.text, FAILED_ATTEMPT_MARKERS));
  const hasSoftFailedAttempt =
    relaxedFailedAttempt && doubtPages.some((page) => hasMarker(page.text, SOFT_FAILED_ATTEMPT_MARKERS));
  if (!hasFailedAttempt && !hasSoftFailedAttempt) {
    issues.push({
      code: "MISSING_FAILED_ATTEMPT",
      message: "Missing failed-attempt marker in pages 7-9",
      pages: doubtPages.map((page) => page.page)
    });
  }

  const fullText = pages.map((page) => page.text).join(" ");
  const hasContradiction = CONTRADICTION_PATTERNS.some((pattern) => pattern.test(fullText));
  if (requireContradiction && !hasContradiction) {
    issues.push({
      code: "MISSING_INTERNAL_CONTRADICTION",
      message: "Missing internal contradiction marker (e.g., I want to... but...)"
    });
  }

  const endingPages = pages.filter((page) => page.page >= 12);
  const endingText = endingPages.map((page) => page.text).join(" ");
  if (FEAR_ERASED_PATTERNS.some((pattern) => pattern.test(endingText))) {
    issues.push({
      code: "ERASED_FEAR_ENDING",
      message: "Ending erases fear instead of transforming relationship to fear",
      pages: endingPages.map((page) => page.page)
    });
  }
  const hasSubtleOpening = SUBTLE_OPENING_HINTS.some((hint) =>
    endingText.toLowerCase().includes(hint)
  );
  if (!hasSubtleOpening) {
    issues.push({
      code: "MISSING_SUBTLE_OPENING",
      message: "Ending must include a subtle opening toward future growth",
      pages: endingPages.map((page) => page.page)
    });
  }
  if (SEQUEL_BAIT_PATTERNS.some((pattern) => pattern.test(endingText))) {
    issues.push({
      code: "SEQUEL_BAIT_CLICHE",
      message: "Ending uses sequel-bait cliche",
      pages: endingPages.map((page) => page.page)
    });
  }

  return issues;
}
