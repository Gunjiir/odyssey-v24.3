import type { GenerationInputV1 } from "../generation/generationInput.js";

const FR_TITLE_BANNED_PATTERNS: RegExp[] = [
  /\blivre magique\b/i,
  /\bincroyable aventure\b/i,
  /\bbadge\b/i,
  /\bcoeur vaillant\b/i,
  /\bc(?:oe|oeu|\u0153)ur vaillant\b/i,
  /\bpeur\b/i,
  /\bl['’]aventure de\b/i
];

const UNIVERSE_KEYWORDS_FR: Record<string, string> = {
  FOREST: "la lisiere",
  OCEAN: "le phare",
  SPACE: "l'orbite",
  CITY: "les toits",
  CASTLE: "la tour",
  DESERT: "la dune",
  FALLBACK: "le passage"
};

const FEAR_ARC_KEYWORDS_FR: Record<string, string> = {
  dark: "la lueur",
  alone: "le cap",
  lonely: "le cap",
  noise: "le souffle",
  loud: "le souffle",
  fail: "le seuil",
  default: "l'horizon"
};

type StoryTitleValidation = {
  ok: boolean;
  reasons: string[];
};

function normalizeLocale(locale: string | null | undefined): string {
  return String(locale ?? "fr").trim().toLowerCase();
}

function normalizeSpaces(value: string): string {
  const cleaned = Array.from(String(value ?? ""))
    .map((char) => {
      const code = char.charCodeAt(0);
      return code < 32 || code === 127 ? " " : char;
    })
    .join("");
  return cleaned
    .replace(/\s+/g, " ")
    .trim();
}

function countWords(value: string): number {
  const matches = String(value ?? "").match(/\p{L}[\p{L}'-]*/gu);
  return matches ? matches.length : 0;
}

function humanizeToken(value: string | null | undefined): string {
  const raw = normalizeSpaces(String(value ?? ""));
  if (!raw) return "";
  return raw
    .replace(/[_-]+/g, " ")
    .toLowerCase();
}

function stripOuterPunctuation(value: string): string {
  return normalizeSpaces(value.replace(/^[\s"'`«»]+|[\s"'`«»]+$/g, ""));
}

function toSentenceCase(value: string): string {
  const trimmed = stripOuterPunctuation(value);
  if (!trimmed) return trimmed;
  const [first, ...rest] = [...trimmed];
  return `${first.toLocaleUpperCase("fr-FR")}${rest.join("")}`;
}

function stableHash(input: string): number {
  let hash = 2166136261;
  for (const ch of input) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function firstNameOrEmpty(name: string): string {
  const token = normalizeSpaces(name).split(" ")[0] ?? "";
  return token.replace(/[^\p{L}'-]/gu, "").trim();
}

function universeKeyword(universeId: string | null | undefined): string {
  const key = String(universeId ?? "")
    .trim()
    .toUpperCase();
  return UNIVERSE_KEYWORDS_FR[key] ?? UNIVERSE_KEYWORDS_FR.FALLBACK;
}

function fearArcKeyword(fearRaw: string | null | undefined): string {
  const fear = humanizeToken(fearRaw);
  if (fear.includes("dark") || fear.includes("noir")) return FEAR_ARC_KEYWORDS_FR.dark;
  if (fear.includes("alone") || fear.includes("seul")) return FEAR_ARC_KEYWORDS_FR.alone;
  if (fear.includes("noise") || fear.includes("bruit")) return FEAR_ARC_KEYWORDS_FR.noise;
  if (fear.includes("fail") || fear.includes("echec")) return FEAR_ARC_KEYWORDS_FR.fail;
  return FEAR_ARC_KEYWORDS_FR.default;
}

function passionKeyword(input: GenerationInputV1): string {
  const candidates = [input.passions.p1, input.passions.p2]
    .map((entry) => humanizeToken(entry))
    .filter(Boolean);
  if (!candidates.length) return "la lueur";
  const first = candidates[0];
  const words = first.split(" ").filter(Boolean);
  return words.slice(0, 2).join(" ");
}

export function sanitizeStoryTitle(value: string | null | undefined): string {
  return stripOuterPunctuation(normalizeSpaces(String(value ?? "")).replace(/\n+/g, " "));
}

export function validateStoryTitle(
  title: string | null | undefined,
  locale: string | null | undefined
): StoryTitleValidation {
  const normalized = sanitizeStoryTitle(title);
  const reasons: string[] = [];
  if (!normalized) reasons.push("TITLE_EMPTY");
  const length = normalized.length;
  const words = countWords(normalized);
  if (length > 60) reasons.push("TITLE_TOO_LONG");
  if (words < 3 || words > 9) reasons.push("TITLE_WORD_COUNT_INVALID");
  const localeKey = normalizeLocale(locale);
  if (localeKey.startsWith("fr")) {
    for (const pattern of FR_TITLE_BANNED_PATTERNS) {
      if (pattern.test(normalized)) {
        reasons.push("TITLE_BANNED_PATTERN");
        break;
      }
    }
  }
  return { ok: reasons.length === 0, reasons };
}

export function buildFallbackStoryTitle(input: GenerationInputV1): string {
  const locale = normalizeLocale(input.languages.primary);
  const firstName = firstNameOrEmpty(input.child.name);
  const universe = universeKeyword(input.narrative.universeCategory);
  const arc = fearArcKeyword(input.fear.toSolve);
  const passion = passionKeyword(input);
  const templatesFr: Array<(ctx: { firstName: string; universe: string; arc: string; passion: string }) => string> = [
    ({ universe: world, passion: motif }) => `${world} et ${motif}`,
    ({ arc: arcCue, universe: world }) => `${arcCue} vers ${world}`,
    ({ passion: motif, arc: arcCue }) => `${motif} sous ${arcCue}`,
    ({ firstName: name, universe: world, passion: motif }) =>
      name ? `${name} vers ${world} et ${motif}` : `${motif} vers ${world}`,
    ({ firstName: name, arc: arcCue, universe: world }) =>
      name ? `${name} et ${arcCue} du ${world.replace(/^l'/i, "")}` : `${arcCue} du ${world.replace(/^l'/i, "")}`
  ];

  const templatesEn: Array<(ctx: { firstName: string; universe: string; arc: string; passion: string }) => string> = [
    ({ universe: world, passion: motif }) => `${motif} over ${world}`,
    ({ arc: arcCue, universe: world }) => `${arcCue} toward ${world}`,
    ({ firstName: name, universe: world }) => (name ? `${name} toward ${world}` : `Toward ${world}`)
  ];

  const pool = locale.startsWith("fr") ? templatesFr : templatesEn;
  const seed = stableHash(
    `${input.child.name}|${input.narrative.universeCategory ?? ""}|${input.passions.p1 ?? ""}|${input.passions.p2 ?? ""}|${input.fear.toSolve ?? ""}`
  );
  for (let i = 0; i < pool.length; i += 1) {
    const idx = (seed + i) % pool.length;
    const candidate = toSentenceCase(
      pool[idx]({
        firstName,
        universe,
        arc,
        passion
      })
    );
    if (validateStoryTitle(candidate, input.languages.primary).ok) {
      return candidate;
    }
  }
  const fallback = locale.startsWith("fr") ? "Cap sur la lueur" : "Toward a quiet horizon";
  return toSentenceCase(fallback);
}

export function resolveStoryTitle(params: {
  candidate: string | null | undefined;
  input: GenerationInputV1;
  locale?: string | null;
}): string {
  const locale = params.locale ?? params.input.languages.primary;
  const sanitized = sanitizeStoryTitle(params.candidate);
  if (validateStoryTitle(sanitized, locale).ok) {
    return toSentenceCase(sanitized);
  }
  return buildFallbackStoryTitle(params.input);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function stripTitleFromNarrativeText(text: string, title: string): string {
  const safeText = String(text ?? "");
  const cleanTitle = sanitizeStoryTitle(title);
  if (!cleanTitle) return safeText;
  const escaped = escapeRegExp(cleanTitle);
  const atLineStart = new RegExp(`(^|\\n)\\s*${escaped}\\s*([:;,.!\\-–—])*\\s*(?=\\n|$)`, "gi");
  const leading = new RegExp(`^\\s*${escaped}\\s*([:;,.!\\-–—])*\\s*`, "i");
  const next = safeText
    .replace(atLineStart, "$1")
    .replace(leading, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return next || safeText;
}
