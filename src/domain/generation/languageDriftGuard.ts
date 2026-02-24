const FRENCH_STOPWORDS = [
  "de",
  "la",
  "le",
  "les",
  "des",
  "du",
  "un",
  "une",
  "et",
  "dans",
  "que",
  "qui",
  "pour",
  "avec",
  "sur",
  "au",
  "aux",
  "ce",
  "cette",
  "ces",
  "est",
  "sont",
  "en",
  "à"
];

export function detectFrenchDrift(text: string): boolean {
  const normalized = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, " ")
    .replace(/[^a-z\s]/g, " ");
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (!tokens.length) return false;
  const set = new Set(FRENCH_STOPWORDS);
  let count = 0;
  for (const token of tokens) {
    if (set.has(token)) count += 1;
  }
  return count >= 6;
}

export function strengthenLanguageBlock(lang: "fr" | "en" | "es" | "de"): string {
  const target = lang ?? "fr";
  if (target === "fr") {
    return [
      "RENFORCEMENT LANGUE",
      "Toute la sortie doit être uniquement en français.",
      "N'utilise aucune autre langue.",
      "Les champs JSON text doivent rester en français."
    ].join("\n");
  }
  return [
    "RENFORCEMENT LANGUE",
    `Toute la sortie doit être uniquement en ${target}.`,
    "Aucune phrase en français n'est autorisée.",
    `Les champs JSON text doivent rester en ${target}.`
  ].join("\n");
}
