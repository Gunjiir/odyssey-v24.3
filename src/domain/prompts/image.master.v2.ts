export const IMAGE_PROMPT_VERSION = "v2.0";

type PageData = {
  sceneIntent: string;
  externalChallenge?: string;
  internalChallenge?: string;
  secondaryCharacters?: string[];
};

function normalizeIntent(value?: string | null): string {
  return (value ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function emotionFragment(sceneIntent?: string): string {
  const intent = normalizeIntent(sceneIntent);
  if (intent.includes("secur")) return "atmosphère rassurante et calme";
  if (intent.includes("courage")) return "mouvement dynamique, posture affirmée";
  if (intent.includes("curios")) return "détails intrigants, émerveillement visuel";
  if (intent.includes("apais")) return "lumière douce, espace ouvert";
  return "ambiance narrative immersive";
}

function seasonFragment(season?: string): string {
  const value = (season ?? "").trim().toUpperCase();
  if (value === "NOEL") {
    return "ambiance hivernale douce, neige légère, décorations subtiles et chaleureuses";
  }
  if (value === "HALLOWEEN") {
    return "atmosphère légèrement mystérieuse mais rassurante";
  }
  return "";
}

function joinSecondaryCharacters(list?: string[]): string {
  if (!Array.isArray(list) || list.length === 0) return "";
  return list.filter(Boolean).join(", ");
}

export function buildImagePromptV2(params: {
  styleToken: string;
  universe: string;
  season?: string;
  childAvatarRef: string;
  pageData: PageData;
  artFormat?: string;
}): string {
  const styleBible = `Histoire jeunesse, style ${params.styleToken}, saturation équilibrée, textures détaillées, compositions claires, cadrage narratif, lumière douce, personnages expressifs, illustration stylisée non photoréaliste, ambiance enfantine.`;
  const universe = params.universe?.trim() ? `Univers: ${params.universe}.` : "Univers: monde poétique.";
  const season = seasonFragment(params.season);
  const seasonLine = season ? `Saison: ${season}.` : "";

  const secondary = joinSecondaryCharacters(params.pageData?.secondaryCharacters);
  const characters = secondary
    ? `Personnages: ${params.childAvatarRef} avec ${secondary}.`
    : `Personnages: ${params.childAvatarRef}.`;

  const scene = params.pageData?.sceneIntent
    ? `Scène: ${params.pageData.sceneIntent}.`
    : "Scène: moment clé dans l'aventure.";

  const challengeParts: string[] = [];
  if (params.pageData?.externalChallenge) {
    challengeParts.push(`Défi externe visuel: ${params.pageData.externalChallenge}.`);
  }
  if (params.pageData?.internalChallenge) {
    challengeParts.push(
      `État intérieur visible par le langage corporel (hésitation, concentration, sourire courageux) lié à: ${params.pageData.internalChallenge}.`
    );
  }
  const challenges = challengeParts.join(" ");

  const emotion = `Émotion: ${emotionFragment(params.pageData?.sceneIntent)}.`;

  const constraints =
    "no text, no letters, no watermark, center the main characters, clean composition for printing, safe for kids, no graphic, no gore, portrait orientation unless specified otherwise";

  const parts = [
    styleBible,
    universe,
    seasonLine,
    characters,
    scene,
    challenges,
    emotion,
    params.artFormat ? `Format: ${params.artFormat}.` : "",
    constraints
  ]
    .filter((part) => part && part.trim().length > 0)
    .join(" ");

  return parts.trim();
}
