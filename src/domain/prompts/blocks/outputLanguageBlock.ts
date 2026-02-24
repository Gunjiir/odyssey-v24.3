const SUPPORTED_LANGS = new Set(["fr", "en", "es", "de"]);

export function outputLanguageBlock(lang: string): string {
  const target = SUPPORTED_LANGS.has(lang) ? lang : "fr";
  const lines: string[] = [
    `Toute la sortie doit etre en ${target}.`,
    `Tous les champs textuels JSON doivent etre en ${target}.`,
    "Les noms propres (prenom enfant, etc.) restent inchanges.",
    "Garde les guillemets et la ponctuation valides pour le JSON."
  ];
  if (target === "fr") {
    lines.splice(1, 0, "N'utilise aucune phrase dans une autre langue.");
  } else {
    lines.splice(1, 0, "N'utilise aucune phrase en francais.");
    lines.splice(2, 0, `Meme les libelles UI doivent etre en ${target}.`);
  }
  return lines.join("\n");
}
