import { planSymbolUsage, type SymbolUsagePlan } from "./symbols/planSymbolUsage.js";
import { selectSymbolPair } from "./symbols/selectSymbols.js";

export type SymbolUsage = "INTRO" | "DOUBT" | "SHIFT" | "CLIMAX" | "EPILOGUE";

export type CentralSymbol = {
  symbolName: string;
  physicalForm: string;
  appearances: Array<{ page: number; usage: SymbolUsage }>;
  imageryNotes: string[];
  obstacleSymbol?: string;
  directionSymbol?: string;
  allowedAlternates?: string[];
  usagePlan?: SymbolUsagePlan;
};

function normalizeId(value: string | null | undefined, fallback: string) {
  const next = String(value ?? "").trim().toLowerCase();
  return next.length ? next : fallback;
}

function stableHash(value: string): number {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 33) ^ value.charCodeAt(i);
  }
  return Math.abs(hash >>> 0);
}

const WORLD_NOTES: Record<string, string> = {
  forest: "moss, bark, and filtered green light",
  ocean: "salt air, foam trails, and horizon shimmer",
  mountain: "thin wind, stone echoes, and distant snow light",
  city: "cobbled echoes, window glow, and narrow streets",
  space: "quiet star fields and drifting blue shadow"
};

const CHALLENGE_NOTES: Record<string, string> = {
  darkness: "appears when visibility drops and choices feel uncertain",
  solitude: "appears when distance from allies grows",
  thunder: "appears when sound suddenly swells",
  storm: "appears when rhythm breaks and footing shifts",
  unknown: "appears when paths branch without certainty"
};

function buildAppearances(hash: number): Array<{ page: number; usage: SymbolUsage }> {
  const introPage = 1 + (hash % 4);
  const doubtPage = 11 + (Math.floor(hash / 5) % 6);
  const shiftPage = 17 + (Math.floor(hash / 11) % 4);
  const climaxPage = 21 + (Math.floor(hash / 17) % 2);
  const epiloguePage = 23 + (Math.floor(hash / 23) % 2);

  const pages = [
    { page: introPage, usage: "INTRO" as const },
    { page: doubtPage, usage: "DOUBT" as const },
    { page: shiftPage, usage: "SHIFT" as const },
    { page: climaxPage, usage: "CLIMAX" as const },
    { page: epiloguePage, usage: "EPILOGUE" as const }
  ];

  const seen = new Set<string>();
  return pages.filter((item) => {
    const key = `${item.page}-${item.usage}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildAppearancesFromPlan(plan: SymbolUsagePlan): Array<{ page: number; usage: SymbolUsage }> {
  const introPage = plan.directionPages[0] ?? 4;
  const doubtPage = plan.obstaclePages[1] ?? plan.obstaclePages[0] ?? 14;
  const shiftPage = plan.directionPages[1] ?? 18;
  const climaxPage = plan.obstaclePages[2] ?? plan.obstaclePages[plan.obstaclePages.length - 1] ?? 20;
  const epiloguePage = plan.directionPages[plan.directionPages.length - 1] ?? 24;
  const items = [
    { page: introPage, usage: "INTRO" as const },
    { page: doubtPage, usage: "DOUBT" as const },
    { page: shiftPage, usage: "SHIFT" as const },
    { page: climaxPage, usage: "CLIMAX" as const },
    { page: epiloguePage, usage: "EPILOGUE" as const }
  ];
  const seen = new Set<number>();
  return items.filter((item) => {
    if (seen.has(item.page)) return false;
    seen.add(item.page);
    return true;
  });
}

export function generateCentralSymbol(params: {
  universeId?: string | null;
  challengeId?: string | null;
  passions?: Array<string | null | undefined>;
  age?: number;
  locale?: string | null;
  seed?: string | number | null;
}): CentralSymbol {
  const universe = normalizeId(params.universeId, "forest");
  const challenge = normalizeId(params.challengeId, "unknown");
  const locale = normalizeId(params.locale, "fr");
  const passions = Array.isArray(params.passions)
    ? params.passions.map((value) => normalizeId(value, "")).filter(Boolean).join("|")
    : "";
  const age = Number.isFinite(params.age) ? Math.max(3, Math.trunc(params.age as number)) : 7;
  const seed =
    String(params.seed ?? "").trim() ||
    `${universe}|${challenge}|${passions}|${age}|${locale}`;
  const hash = stableHash(seed);
  const pair = selectSymbolPair({
    universeId: universe.toUpperCase(),
    fearLabel: challenge,
    locale,
    seed
  });
  const usagePlan = planSymbolUsage();
  const worldNote = WORLD_NOTES[universe] ?? WORLD_NOTES.forest;
  const challengeNote = CHALLENGE_NOTES[challenge] ?? CHALLENGE_NOTES.unknown;
  const physicalForm =
    locale.startsWith("fr")
      ? `une presence discrete: ${pair.directionSymbol}`
      : `a subtle orientation mark: ${pair.directionSymbol}`;

  return {
    symbolName: pair.directionSymbol,
    physicalForm,
    appearances: usagePlan.directionPages.length
      ? buildAppearancesFromPlan(usagePlan)
      : buildAppearances(hash),
    imageryNotes: [
      `obstacle cue: ${pair.obstacleSymbol}`,
      `direction cue: ${pair.directionSymbol}`,
      worldNote,
      challengeNote
    ],
    obstacleSymbol: pair.obstacleSymbol,
    directionSymbol: pair.directionSymbol,
    allowedAlternates: pair.variationNotes.allowedAlternates,
    usagePlan
  };
}
