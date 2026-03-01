import type { GenerationInputV1 } from "../domain/generation/generationInput.js";
import type { StoryOutput } from "../domain/generation/storyOutput.schema.js";
import { sanitizeStoryTitle, validateStoryTitle } from "../domain/story/title.js";

const BANNED_TITLE_PATTERNS = [
  /\blivre magique\b/i,
  /\bincroyable aventure\b/i,
  /\bmagique\b/i,
  /\bincroyable\b/i,
  /\baventure\b/i,
  /\bbadge\b/i,
  /\bcoeur vaillant\b/i,
  /\bc(?:oe|œur)ur vaillant\b/i,
  /\bpeur\b/i
];

const STOP_WORDS = new Set([
  "le",
  "la",
  "les",
  "de",
  "du",
  "des",
  "dans",
  "sur",
  "sous",
  "vers",
  "pour",
  "une",
  "un",
  "au",
  "aux",
  "et",
  "ou",
  "en"
]);

const UNIVERSE_MOTIFS: Record<string, string> = {
  FOREST: "lisiere",
  OCEAN: "phare",
  SPACE: "orbite",
  CITY: "toits",
  CASTLE: "tour",
  DESERT: "dune",
  FALLBACK: "horizon"
};

const PASSION_MOTIFS: Record<string, string> = {
  drawing: "traces",
  painting: "couleurs",
  music: "rythme",
  singing: "souffle",
  dance: "elan",
  crafts: "atelier",
  magic: "lueur",
  dragons: "ecailles",
  mythology: "mythes",
  fairy_tales: "contes",
  dinosaurs: "empreintes",
  space: "constellations",
  science: "signaux",
  puzzles: "enigmes",
  robots: "engrenages",
  coding_logic: "schema",
  animals: "murmures",
  nature: "clairiere",
  gardening: "graines",
  cooking: "saveurs",
  sports: "mouvement",
  cars_trains: "sillage"
};

const FEAR_CHALLENGE: Record<string, string> = {
  darkness: "les zones voilees",
  separation: "les distances nouvelles",
  monsters: "les formes incertaines",
  noise: "les grondements soudains",
  school: "les premiers pas devant les autres",
  sleeping_alone: "les nuits trop vastes",
  new_places: "les passages inconnus",
  making_mistakes: "les essais imparfaits",
  being_laughed_at: "les regards qui piquent",
  storms: "les vents qui montent",
  animals: "les rencontres imprévues",
  doctor: "les lieux qui impressionnent"
};

export type StoryIntensity = "Douce" | "Equilibree" | "Epique";

export type CoverStoryMeta = {
  storyTitle: string;
  workbookTitle: string;
  intensity: StoryIntensity;
  bookBackBlurb: string;
  workbookBackBlurb: string;
};

function stableHash(input: string): number {
  let hash = 2166136261;
  for (const ch of input) {
    hash ^= ch.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function titleWordCount(value: string): number {
  return (value.match(/\p{L}[\p{L}'-]*/gu) ?? []).length;
}

function capitalize(value: string): string {
  const clean = value.trim();
  if (!clean) return clean;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function firstName(name: string | null | undefined): string {
  const token = String(name ?? "")
    .trim()
    .split(/\s+/)[0];
  return token.replace(/[^\p{L}'-]/gu, "");
}

function normalizeUniverse(universe: string | null | undefined): string {
  const key = String(universe ?? "")
    .trim()
    .toUpperCase();
  return UNIVERSE_MOTIFS[key] ?? UNIVERSE_MOTIFS.FALLBACK;
}

function resolvePassionMotif(input: GenerationInputV1): string {
  const p1 = String(input.passions.p1 ?? "");
  const p2 = String(input.passions.p2 ?? "");
  return PASSION_MOTIFS[p1] ?? PASSION_MOTIFS[p2] ?? "lueur";
}

function resolveChallengeCue(input: GenerationInputV1): string {
  const fear = String(input.fear.toSolve ?? "");
  return FEAR_CHALLENGE[fear] ?? "les detours imprévus";
}

function resolveIntensity(mode: string | null | undefined): StoryIntensity {
  if (mode === "HEROIQUE") return "Epique";
  if (mode === "ACTION") return "Equilibree";
  return "Douce";
}

function archetypePosture(archetype: string | null | undefined): string {
  const key = String(archetype ?? "").toLowerCase();
  if (key.includes("explorer") || key.includes("pathfinder")) {
    return "avance en observant chaque repere";
  }
  if (key.includes("guardian") || key.includes("knight") || key.includes("light_carrier")) {
    return "protege ce qui compte sans se precipiter";
  }
  if (key.includes("builder") || key.includes("tinkerer") || key.includes("weaver")) {
    return "transforme la situation avec des gestes précis";
  }
  if (key.includes("listener") || key.includes("memory") || key.includes("detective")) {
    return "prend le temps de relire les signes avant d'agir";
  }
  return "choisit son cap avec constance";
}

function isFrenchTitleValid(title: string): boolean {
  const normalized = sanitizeStoryTitle(title);
  if (!normalized) return false;
  if (normalized.length > 60) return false;
  const words = titleWordCount(normalized);
  if (words < 3 || words > 9) return false;
  if (BANNED_TITLE_PATTERNS.some((pattern) => pattern.test(normalized))) return false;
  return true;
}

function buildGeneratedStoryTitle(params: {
  input: GenerationInputV1;
  story: StoryOutput;
  intensity: StoryIntensity;
}): string {
  const universe = normalizeUniverse(params.input.narrative.universeCategory);
  const challengeCue = resolveChallengeCue(params.input);
  const posture = archetypePosture(params.input.narrative.archetype);
  const densitySeed = stableHash(
    [
      params.input.child.name,
      params.input.narrative.universeCategory ?? "",
      params.input.passions.p1 ?? "",
      params.input.passions.p2 ?? "",
      params.input.fear.toSolve ?? "",
      params.story.pages?.[0]?.text ?? ""
    ].join("|")
  );
  const challengeToken = challengeCue.split(/\s+/).find((token) => token.length > 4) ?? "passage";
  const postureToken = posture.split(/\s+/).find((token) => token.length > 4) ?? "cap";
  const templates: Record<StoryIntensity, string[]> = {
    Douce: [
      `Sous ${universe} et ${challengeToken}`,
      `Le calme vers ${universe}`,
      `${universe} au bord du ${postureToken}`
    ],
    Equilibree: [
      `Cap sur ${universe} et ${challengeToken}`,
      `Le passage vers ${universe}`,
      `${universe} quand ${challengeToken} s'ouvre`
    ],
    Epique: [
      `Serment d'${universe} et ${challengeToken}`,
      `Grand cap vers ${universe}`,
      `${universe} au seuil du ${challengeToken}`
    ]
  };
  const candidates = templates[params.intensity];
  for (let i = 0; i < candidates.length; i += 1) {
    const index = (densitySeed + i) % candidates.length;
    const candidate = capitalize(candidates[index].replace(/\s+/g, " ").trim());
    if (isFrenchTitleValid(candidate)) {
      return candidate;
    }
  }
  return "Cap sur un horizon clair";
}

function deriveWorkbookTitle(storyTitle: string): string {
  const cleaned = sanitizeStoryTitle(storyTitle).toLowerCase();
  const tokens = cleaned.match(/\p{L}[\p{L}'-]*/gu) ?? [];
  const motif =
    tokens.find((token) => token.length >= 5 && !STOP_WORDS.has(token)) ??
    tokens.find((token) => token.length >= 4) ??
    "horizon";
  const title = `${capitalize(motif)} - Cahier d'activites`;
  return title.length <= 80 ? title : "Cahier d'activites";
}

function formatBlurbLines(lines: string[]): string {
  return lines
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 5)
    .join("\n");
}

function buildBookBackBlurb(params: {
  input: GenerationInputV1;
  intensity: StoryIntensity;
}): string {
  const child = firstName(params.input.child.name) || "L'enfant";
  const universe = normalizeUniverse(params.input.narrative.universeCategory);
  const challengeCue = resolveChallengeCue(params.input);
  const posture = archetypePosture(params.input.narrative.archetype);
  const passion = resolvePassionMotif(params.input);
  const intensityLine =
    params.intensity === "Epique"
      ? "Le rythme se tend par endroits, sans rompre la sensation d'eclat."
      : params.intensity === "Equilibree"
      ? "Le souffle alterne entre elan et suspension."
      : "La progression reste douce, sans eviter les passages sensibles.";
  return [
    `${child} entre dans ${universe} comme on franchit un seuil longtemps observe de loin. Tout semble inviter a l'emerveillement, et pourtant ${challengeCue} continue de vibrer en sourdine, donnant au voyage une tension fine qui accompagne chaque page sans la refermer.`,
    `Au fil du chemin, l'enjeu glisse moins vers l'exploit que vers une maniere neuve d'habiter chaque instant. Porte par ${passion}, l'enfant apprend que ${posture} peut deja transformer la facon d'approcher l'inconnu. ${intensityLine}`,
    `Cette traversee laisse pressentir une croissance interieure, une presence plus vaste face au monde, une lumiere qui s'installe sans bruit. Quelque chose s'ouvre encore apres la derniere page, comme une promesse tenue en reserve.`
  ].join("\n\n");
}

function buildWorkbookBackBlurb(childName: string): string {
  const child = firstName(childName) || "l'enfant";
  return formatBlurbLines([
    `Exercices progressifs en lien direct avec l'odyssee de ${child}.`,
    "Observation, ecriture et logique dans un rythme clair.",
    "Une phrase-cadre aide a garder le cap.",
    "Les corriges restent disponibles en fin de cahier.",
    "Scannez pour retrouver votre bibliotheque."
  ]);
}

export function resolveCoverStoryMeta(params: {
  input: GenerationInputV1;
  story: StoryOutput;
}): CoverStoryMeta {
  const intensity = resolveIntensity(params.input.aging.mode);
  const candidate = sanitizeStoryTitle(params.story.title ?? "");
  const validCandidate =
    params.input.languages.primary?.toLowerCase().startsWith("fr") &&
    validateStoryTitle(candidate, "fr").ok &&
    isFrenchTitleValid(candidate)
      ? candidate
      : null;
  const storyTitle =
    validCandidate ??
    buildGeneratedStoryTitle({
      input: params.input,
      story: params.story,
      intensity
    });
  const workbookTitle = deriveWorkbookTitle(storyTitle);
  return {
    storyTitle,
    workbookTitle,
    intensity,
    bookBackBlurb: buildBookBackBlurb({ input: params.input, intensity }),
    workbookBackBlurb: buildWorkbookBackBlurb(params.input.child.name)
  };
}
