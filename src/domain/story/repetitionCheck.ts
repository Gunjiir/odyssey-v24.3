function normalizeText(text: string): string[] {
  const clean = text.toLowerCase().replace(/[^a-z0-9\u00c0-\u017f]+/g, " ").trim();
  return clean ? clean.split(/\s+/) : [];
}

export function computeRepetitionScore(texts: string[]): number {
  const tokens = normalizeText(texts.join(" "));
  if (tokens.length < 6) return 0;
  const trigrams: string[] = [];
  for (let i = 0; i < tokens.length - 2; i += 1) {
    trigrams.push(`${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`);
  }
  if (!trigrams.length) return 0;
  const unique = new Set(trigrams);
  const repetitionRatio = 1 - unique.size / trigrams.length;
  return repetitionRatio < 0 ? 0 : repetitionRatio;
}
