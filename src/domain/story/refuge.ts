import type { GenerationInputV1 } from "../generation/generationInput.js";
import { getRefugePresetText } from "../catalogs/anchors.js";
import { sanitizeAnchorKind, sanitizeAnchorName } from "./motifs/normalize.js";
import {
  ANCHOR_INPUT_LIMITS,
  normalizeAnchors as normalizeAnchorInputs
} from "./inputs/normalizeAnchors.js";

export type ParentRefugeMetadata = {
  displayName: string | null;
  refugePhrase: string | null;
  locale: string;
};

export type NarrativeAnchorsMetadata = {
  parentName: string | null;
  doudouName: string | null;
  animalName: string | null;
  refugePhrase: string | null;
  locale: string;
  parentDisplayName?: string | null;
  anchorName?: string | null;
  anchorKind?: string | null;
};

export type OutlineLikeEntry = {
  page: number;
  narrativeBeat?: string | null;
};

export type RefugeInsertionPlan = {
  failurePage: number;
  decisionPage: number;
  resolutionPage: number;
  pages: number[];
};

export const PARENT_DISPLAY_NAME_MAX = ANCHOR_INPUT_LIMITS.parentName;
export const REFUGE_PHRASE_MAX = 120;

function normalizeLocale(value: unknown): string {
  const raw = String(value ?? "fr").trim().toLowerCase();
  if (!raw) return "fr";
  return raw;
}

function collapseWhitespace(value: string): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
}

function sanitizeWithLimit(value: unknown, maxLen: number, allowPunctuation = true): string | null {
  if (typeof value !== "string") return null;
  const compact = collapseWhitespace(value);
  if (!compact) return null;
  const pattern = allowPunctuation
    ? /[^\p{L}\p{N}\s'".,;:!?()-]/gu
    : /[^\p{L}\p{N}\s'()-]/gu;
  const cleaned = compact.replace(pattern, "");
  if (!cleaned) return null;
  const sliced = cleaned.slice(0, maxLen).trim();
  return sliced.length ? sliced : null;
}

export function sanitizeParentDisplayName(value: unknown): string | null {
  return sanitizeWithLimit(value, PARENT_DISPLAY_NAME_MAX, false);
}

export function sanitizeRefugePhrase(value: unknown): string | null {
  return sanitizeWithLimit(value, REFUGE_PHRASE_MAX, true);
}

export function formatRefugePhrase(locale: string | null | undefined, refugePhrase: string): string {
  const clean = sanitizeRefugePhrase(refugePhrase);
  if (!clean) return "";
  const trimmed = clean.trim();
  if (/[.!?…]$/.test(trimmed)) return trimmed;
  const lang = normalizeLocale(locale);
  if (lang.startsWith("fr")) return `${trimmed}.`;
  if (lang.startsWith("de")) return `${trimmed}.`;
  if (lang.startsWith("es")) return `${trimmed}.`;
  return `${trimmed}.`;
}

export function extractParentRefugeMetadataFromInput(input: GenerationInputV1): ParentRefugeMetadata {
  return {
    displayName: sanitizeParentDisplayName(input.anchors.parent.name),
    refugePhrase: formatRefugePhrase(
      input.languages.primary ?? "fr",
      input.anchors.parent.phraseRefuge ?? ""
    ) || null,
    locale: normalizeLocale(input.languages.primary ?? "fr")
  };
}

function extractAnchorFromForm(form: Record<string, unknown>): {
  anchorName: string | null;
  anchorKind: string | null;
} {
  const comfortName = sanitizeAnchorName((form as any).comfortObject?.name ?? (form as any).COMFORT_OBJECT_NAME);
  const comfortType = sanitizeAnchorKind((form as any).comfortObject?.type ?? (form as any).COMFORT_OBJECT_TYPE);
  const petName = sanitizeAnchorName((form as any).pet?.name ?? (form as any).PET_NAME);
  const petType = sanitizeAnchorKind((form as any).pet?.type ?? (form as any).PET_TYPE);
  if (comfortName) {
    return { anchorName: comfortName, anchorKind: comfortType ?? "doudou" };
  }
  if (petName) {
    return { anchorName: petName, anchorKind: petType ?? "animal" };
  }
  return { anchorName: null, anchorKind: null };
}

function extractEnvelopeForm(parentOptions: unknown): Record<string, unknown> {
  if (
    parentOptions &&
    typeof parentOptions === "object" &&
    (parentOptions as any).schemaVersion === 1 &&
    (parentOptions as any).form &&
    typeof (parentOptions as any).form === "object"
  ) {
    return (parentOptions as any).form as Record<string, unknown>;
  }
  return (parentOptions && typeof parentOptions === "object"
    ? (parentOptions as Record<string, unknown>)
    : {}) as Record<string, unknown>;
}

function resolveRawRefugePhrase(form: Record<string, unknown>): string | null {
  const direct = sanitizeRefugePhrase((form as any).PARENT_PHRASE_REFUGE ?? (form as any).refugePhrase);
  if (direct) return direct;
  const refugeObj = (form as any).refugePhrase;
  if (!refugeObj || typeof refugeObj !== "object") return null;
  const presetId = String((refugeObj as any).presetId ?? "").trim();
  if (!presetId) return null;
  if (presetId === "custom") {
    return sanitizeRefugePhrase((refugeObj as any).customText);
  }
  return sanitizeRefugePhrase(getRefugePresetText(presetId));
}

export function extractParentRefugeMetadataFromParentOptions(
  parentOptions: unknown,
  defaultLocale = "fr"
): ParentRefugeMetadata {
  const form = extractEnvelopeForm(parentOptions);
  const locale =
    normalizeLocale((form as any)?.languages?.primary) ||
    normalizeLocale((form as any).languagePrimary) ||
    normalizeLocale((form as any).LANGUAGE_PRIMARY) ||
    normalizeLocale(defaultLocale);
  const displayName = sanitizeParentDisplayName((form as any).parentName ?? (form as any).PARENT_NAME);
  const phraseRaw = resolveRawRefugePhrase(form);
  const refugePhrase = phraseRaw ? formatRefugePhrase(locale, phraseRaw) : null;
  return { displayName, refugePhrase, locale };
}

export function extractNarrativeAnchorsFromInput(input: GenerationInputV1): NarrativeAnchorsMetadata {
  const locale = normalizeLocale(input.languages.primary ?? "fr");
  const normalized = normalizeAnchorInputs(
    {
      parentName: input.anchors.parent.name,
      doudouName: input.anchors.comfortObject.name,
      animalName: input.anchors.pet.name,
      refugePhrase: input.anchors.parent.phraseRefuge
    },
    locale
  );
  const parentName = normalized.parentName ?? null;
  const refugePhrase = normalized.refugePhrase
    ? formatRefugePhrase(locale, normalized.refugePhrase)
    : null;
  const comfortName = normalized.doudouName ?? null;
  const petName = normalized.animalName ?? null;
  const comfortType = sanitizeAnchorKind(input.anchors.comfortObject.type);
  const petType = sanitizeAnchorKind(input.anchors.pet.type);
  const anchorName = comfortName ?? petName ?? null;
  const anchorKind = comfortName ? comfortType ?? "doudou" : petName ? petType ?? "animal" : null;
  return {
    parentName,
    doudouName: comfortName,
    animalName: petName,
    refugePhrase,
    locale,
    parentDisplayName: parentName,
    anchorName,
    anchorKind
  };
}

export function extractNarrativeAnchorsFromParentOptions(
  parentOptions: unknown,
  defaultLocale = "fr"
): NarrativeAnchorsMetadata {
  const form = extractEnvelopeForm(parentOptions);
  const locale =
    normalizeLocale((form as any)?.languages?.primary) ||
    normalizeLocale((form as any).languagePrimary) ||
    normalizeLocale((form as any).LANGUAGE_PRIMARY) ||
    normalizeLocale(defaultLocale);
  const displayName = sanitizeParentDisplayName((form as any).parentName ?? (form as any).PARENT_NAME);
  const phraseRaw = resolveRawRefugePhrase(form);
  const normalized = normalizeAnchorInputs(
    {
      parentName: displayName,
      doudouName: (form as any).comfortObject?.name ?? (form as any).COMFORT_OBJECT_NAME,
      animalName: (form as any).pet?.name ?? (form as any).PET_NAME,
      refugePhrase: phraseRaw
    },
    locale
  );
  const refugePhrase = normalized.refugePhrase ? formatRefugePhrase(locale, normalized.refugePhrase) : null;
  const anchor = extractAnchorFromForm(form);
  const parentName = normalized.parentName ?? null;
  const doudouName = normalized.doudouName ?? null;
  const animalName = normalized.animalName ?? null;
  return {
    parentName,
    doudouName,
    animalName,
    refugePhrase,
    locale,
    parentDisplayName: parentName,
    anchorName: anchor.anchorName,
    anchorKind: anchor.anchorKind
  };
}

function pickPage(
  outline: OutlineLikeEntry[] | null | undefined,
  start: number,
  end: number,
  beats: string[],
  fallback: number
): number {
  const list = Array.isArray(outline) ? outline : [];
  if (!list.length) return fallback;
  const candidate = list.find((entry) => {
    const page = Number(entry.page);
    const beat = String(entry.narrativeBeat ?? "").toUpperCase();
    return page >= start && page <= end && beats.includes(beat);
  });
  if (candidate && Number.isFinite(candidate.page)) return Math.trunc(candidate.page);
  return fallback;
}

export function planRefugeInsertions(outline?: OutlineLikeEntry[] | null): RefugeInsertionPlan {
  const failurePage = pickPage(outline, 13, 16, ["FAILED_ATTEMPT", "DOUBT"], 14);
  const decisionPage = pickPage(outline, 17, 18, ["DECISION"], 18);
  const resolutionPage = pickPage(outline, 23, 24, ["NUANCED_RESOLUTION"], 24);
  return {
    failurePage,
    decisionPage,
    resolutionPage,
    pages: [failurePage, decisionPage, resolutionPage]
  };
}

export function buildRefugeInsertionLine(params: {
  kind: "failure" | "decision" | "resolution";
  locale: string;
  refugePhrase: string;
  parentDisplayName?: string | null;
}): string {
  const phrase = formatRefugePhrase(params.locale, params.refugePhrase);
  const name = sanitizeParentDisplayName(params.parentDisplayName ?? "") ?? "the parent";
  const locale = normalizeLocale(params.locale);
  if (locale.startsWith("fr")) {
    if (params.kind === "failure") {
      return `La phrase est revenue: "${phrase}" ... et l'enfant a pose le pied, juste une fois.`;
    }
    if (params.kind === "decision") {
      return `${name} disait parfois: "${phrase}" Pas comme une promesse. Comme un point d'appui pour agir.`;
    }
    return `A la fin, "${phrase}" est restee en echo discret, pendant que l'enfant continuait d'avancer.`;
  }
  if (params.kind === "failure") {
    return `The line returned: "${phrase}" and the child took one small step.`;
  }
  if (params.kind === "decision") {
    return `${name} once said: "${phrase}" Not as a promise, but as a steady foothold for action.`;
  }
  return `At the end, "${phrase}" remained as a quiet echo while the child kept moving forward.`;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildLiteralPattern(literal: string): RegExp | null {
  const needle = String(literal ?? "").trim();
  if (!needle) return null;
  const escaped = escapeRegex(needle);
  return new RegExp(`(^|[^\\p{L}\\p{N}])(${escaped})(?=$|[^\\p{L}\\p{N}])`, "giu");
}

export function countLiteralOccurrences(text: string, literal: string): number {
  const pattern = buildLiteralPattern(literal);
  if (!pattern) return 0;
  let count = 0;
  const haystack = String(text ?? "");
  while (pattern.exec(haystack) !== null) {
    count += 1;
  }
  return count;
}

export function removeLiteralOccurrences(text: string, literal: string): string {
  const pattern = buildLiteralPattern(literal);
  if (!pattern) return String(text ?? "");
  return String(text ?? "").replace(pattern, "$1").replace(/\s+/g, " ").trim();
}

export function pagesContainingLiteral(
  pages: Array<{ page: number; text?: string | null }>,
  literal: string
): number[] {
  const pattern = buildLiteralPattern(literal);
  if (!pattern) return [];
  return pages
    .filter((page) => {
      pattern.lastIndex = 0;
      return pattern.test(String(page.text ?? ""));
    })
    .map((page) => page.page)
    .filter((page) => Number.isFinite(page))
    .map((page) => Math.trunc(page));
}
