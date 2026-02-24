export type NormalizedAnchors = {
  parentName?: string;
  doudouName?: string;
  animalName?: string;
  refugePhrase?: string;
};

export type NormalizeAnchorsInput = {
  parentName?: unknown;
  doudouName?: unknown;
  animalName?: unknown;
  refugePhrase?: unknown;
};

export const ANCHOR_INPUT_LIMITS = {
  parentName: 32,
  doudouName: 24,
  animalName: 24,
  refugePhrase: 120
} as const;

function normalizeWhitespace(value: string): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
}

function stripControlChars(value: string): string {
  let next = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    if ((code >= 0 && code <= 31) || code === 127) continue;
    next += char;
  }
  return next;
}

function sanitizeText(value: unknown, maxLen: number, allowPunctuation: boolean): string | undefined {
  if (typeof value !== "string") return undefined;
  const compact = normalizeWhitespace(value);
  if (!compact) return undefined;
  const strippedControls = stripControlChars(compact);
  const pattern = allowPunctuation
    ? /[^\p{L}\p{N}\s'".,;:!?()\-]/gu
    : /[^\p{L}\p{N}\s'()\-]/gu;
  const cleaned = strippedControls.replace(pattern, "").trim();
  if (!cleaned) return undefined;
  const sliced = cleaned.slice(0, maxLen).trim();
  return sliced || undefined;
}

export function normalizeAnchors(
  input: NormalizeAnchorsInput,
  _locale?: string | null
): NormalizedAnchors {
  const parentName = sanitizeText(input.parentName, ANCHOR_INPUT_LIMITS.parentName, false);
  const doudouName = sanitizeText(input.doudouName, ANCHOR_INPUT_LIMITS.doudouName, false);
  const animalName = sanitizeText(input.animalName, ANCHOR_INPUT_LIMITS.animalName, false);
  const refugePhrase = sanitizeText(input.refugePhrase, ANCHOR_INPUT_LIMITS.refugePhrase, true);

  return {
    ...(parentName ? { parentName } : {}),
    ...(doudouName ? { doudouName } : {}),
    ...(animalName ? { animalName } : {}),
    ...(refugePhrase ? { refugePhrase } : {})
  };
}

export function normalizeAnchorsFromGenerationInput(input: {
  anchors: {
    parent?: { name?: string | null; phraseRefuge?: string | null };
    comfortObject?: { name?: string | null };
    pet?: { name?: string | null };
  };
  languages?: { primary?: string | null };
}): NormalizedAnchors {
  return normalizeAnchors(
    {
      parentName: input.anchors?.parent?.name,
      doudouName: input.anchors?.comfortObject?.name,
      animalName: input.anchors?.pet?.name,
      refugePhrase: input.anchors?.parent?.phraseRefuge
    },
    input.languages?.primary ?? "fr"
  );
}
