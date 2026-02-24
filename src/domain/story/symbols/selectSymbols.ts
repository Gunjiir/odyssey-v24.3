import { type UniverseId } from "../../catalogs/universe.js";
import { getUniverseSymbolField } from "./universeSymbols.js";

export type SelectedSymbolPair = {
  obstacleSymbol: string;
  directionSymbol: string;
  variationNotes: {
    allowedAlternates: string[];
    avoidPhrases: string[];
  };
};

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash +=
      (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return Math.abs(hash >>> 0);
}

function normalizeText(value: string | null | undefined): string {
  return String(value ?? "").trim().toLowerCase();
}

function pickDeterministic<T>(items: T[], seed: string, offset = 0): T {
  const hash = stableHash(`${seed}|${offset}`);
  return items[Math.abs(hash) % items.length];
}

type FearTheme = "dark" | "alone" | "noise" | "fail" | "generic";

function detectFearTheme(fearLabel: string): FearTheme {
  const fear = normalizeText(fearLabel);
  if (/dark|obscur|ombre|nuit|noir/.test(fear)) return "dark";
  if (/alone|sol|separ|vide|iso/.test(fear)) return "alone";
  if (/noise|bruit|orage|storm|tonner|echo/.test(fear)) return "noise";
  if (/fail|erreur|mistake|moquer|school|ecole/.test(fear)) return "fail";
  return "generic";
}

const OBSTACLE_BIAS: Record<FearTheme, string[]> = {
  dark: ["ombre", "brume", "couloir", "froid", "sombre"],
  alone: ["silence", "vide", "echo", "solitude", "distance"],
  noise: ["vent", "orage", "echo", "courant", "grondement"],
  fail: ["porte", "seuil", "ronce", "racine", "barriere"],
  generic: []
};

const DIRECTION_BIAS: Record<FearTheme, string[]> = {
  dark: ["lumiere", "clair", "phare", "flamme", "fenetre", "lueur"],
  alone: ["chant", "voix", "sentier", "balise", "repere", "surface"],
  noise: ["souffle", "cadence", "mesure", "route", "ligne", "calme"],
  fail: ["clef", "passage", "escalier", "point d'appui", "schema", "trace"],
  generic: []
};

function applyBias(candidates: string[], keywords: string[]): string[] {
  if (!keywords.length) return candidates;
  const matches = candidates.filter((item) =>
    keywords.some((keyword) => item.toLowerCase().includes(keyword))
  );
  return matches.length ? matches : candidates;
}

function uniqueNonEmpty(values: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const clean = String(value ?? "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function alternatesFor(direction: string, pool: string[], seed: string): string[] {
  const cleanedPool = uniqueNonEmpty(pool.filter((item) => item.toLowerCase() !== direction.toLowerCase()));
  const shortVariant = direction
    .split(/\s+/)
    .filter(Boolean)
    .slice(-2)
    .join(" ");
  const alternates: string[] = [];
  if (shortVariant && shortVariant.toLowerCase() !== direction.toLowerCase()) {
    alternates.push(shortVariant);
  }
  for (let index = 0; index < cleanedPool.length && alternates.length < 3; index += 1) {
    const pick = pickDeterministic(cleanedPool, seed, index);
    alternates.push(pick);
  }
  return uniqueNonEmpty(alternates).slice(0, 3);
}

export function selectSymbolPair(params: {
  universeId?: UniverseId | string | null;
  fearLabel?: string | null;
  locale?: string | null;
  seed?: string | number | null;
}): SelectedSymbolPair {
  const universeId = String(params.universeId ?? "FALLBACK");
  const locale = String(params.locale ?? "fr");
  const fearLabel = String(params.fearLabel ?? "");
  const seed = String(params.seed ?? `${universeId}|${fearLabel}|${locale}`);
  const field = getUniverseSymbolField(universeId, locale);
  const theme = detectFearTheme(fearLabel);

  const obstacleCandidates = applyBias(field.obstacle, OBSTACLE_BIAS[theme]);
  const obstacleSymbol = pickDeterministic(obstacleCandidates, seed, 1);

  const directionSeed = `${seed}|${obstacleSymbol}`;
  const directionCandidates = applyBias(
    field.direction.filter((entry) => entry.toLowerCase() !== obstacleSymbol.toLowerCase()),
    DIRECTION_BIAS[theme]
  );
  const directionSymbol = pickDeterministic(directionCandidates.length ? directionCandidates : field.direction, directionSeed, 2);

  return {
    obstacleSymbol,
    directionSymbol,
    variationNotes: {
      allowedAlternates: alternatesFor(directionSymbol, field.direction, `${seed}|alts`),
      avoidPhrases: [
        "tout ira bien",
        "n'aie pas peur",
        "everything will be fine",
        "the symbol means"
      ]
    }
  };
}

