import { computeRareTier, pickRareEvent, type RareEventTier } from "../story/rareEventEngine.js";
import type { AgeMode, VariationItem } from "./types.js";
import { pickManyUnique, pickOne } from "./seededPicker.js";
import {
  CLOSING_TAKEAWAY_POOL,
  EXTERNAL_CHALLENGE_POOL,
  INTERNAL_CHALLENGE_POOL,
  SECONDARY_CHARACTER_POOL,
  SET_PIECE_POOL
} from "./pools/index.js";
import { pickBeatTemplate, type BeatTemplate } from "./beatTemplates.js";

const RARE_EVENT_TEXT: Record<string, string> = {
  aurora_gate: "Une porte d'aurore qui s'ouvre doucement.",
  singing_comet: "Une comete chantante qui passe tres haut.",
  time_lotus: "Un lotus qui ralentit le temps un instant.",
  crystal_rain: "Une pluie de cristaux legers et doux.",
  floating_library: "Une bibliotheque qui flotte au-dessus du sol.",
  golden_path: "Un chemin dore qui apparait puis s'efface.",
  silver_bridge: "Un pont d'argent qui brille sans eblouir.",
  star_river: "Une riviere d'etoiles en mouvement lent.",
  whispering_tree: "Un arbre qui murmure un indice discret.",
  soft_eclipse: "Une douce eclipse qui colore le ciel.",
  sunflower_compass: "Une boussole fleurie qui indique le bon tour.",
  mirror_bloom: "Une fleur miroir qui refleche un symbole.",
  aurora_path: "Une lueur d'aurore qui trace un passage.",
  quiet_meteor: "Un petit meteor calme qui eclaire la scene.",
  pearl_wave: "Une vague de perles qui guide le regard.",
  ember_breeze: "Une brise tiede aux petites etincelles."
};

export type VariationPack = {
  seedBase: string;
  seedUsed: string;
  bump: number;
  ageMode: AgeMode;
  universeId: string;
  seasonId: string | null;
  template: BeatTemplate;
  externalChallengesByPage: VariationItem[];
  internalChallengesByPage: VariationItem[];
  setPieces: VariationItem[];
  setPiecesByPage: VariationItem[];
  secondaryCharacters: VariationItem[];
  closingTakeaway: VariationItem;
  rareEventTier: RareEventTier | null;
  rareEventElement: VariationItem | null;
};

function normalizeTag(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length ? trimmed : null;
}

function buildIncludeTags(params: {
  ageMode: AgeMode;
  universeId?: string | null;
  seasonId?: string | null;
}): string[] {
  const tags: string[] = [];
  tags.push(params.ageMode.toLowerCase());
  const universe = normalizeTag(params.universeId);
  if (universe) tags.push(universe);
  const season = normalizeTag(params.seasonId);
  if (season) tags.push(season);
  return tags;
}

function toRareEventItem(id: string): VariationItem {
  return {
    id,
    tags: ["rare"],
    text: RARE_EVENT_TEXT[id] ?? id,
    rarity: "rare"
  };
}

export function buildVariationPack(params: {
  seed: string;
  bump?: number;
  totalPages: number;
  ageMode: AgeMode;
  universeId?: string | null;
  seasonId?: string | null;
}): VariationPack {
  const bump = params.bump ?? 0;
  const seedBase = params.seed;
  const seedUsed = bump > 0 ? `${seedBase}:b${bump}` : seedBase;
  const includeTags = buildIncludeTags({
    ageMode: params.ageMode,
    universeId: params.universeId ?? null,
    seasonId: params.seasonId ?? null
  });

  const externalChallengesByPage = pickManyUnique(
    EXTERNAL_CHALLENGE_POOL,
    `${seedUsed}:external`,
    params.totalPages,
    { includeTags }
  );
  while (externalChallengesByPage.length < params.totalPages) {
    const idx = externalChallengesByPage.length % Math.max(1, externalChallengesByPage.length || 1);
    const fallback =
      externalChallengesByPage[idx] ??
      pickOne(EXTERNAL_CHALLENGE_POOL, `${seedUsed}:external:fallback`, { includeTags });
    externalChallengesByPage.push(fallback);
  }
  const internalChallengesByPage = pickManyUnique(
    INTERNAL_CHALLENGE_POOL,
    `${seedUsed}:internal`,
    params.totalPages,
    { includeTags }
  );
  while (internalChallengesByPage.length < params.totalPages) {
    const idx = internalChallengesByPage.length % Math.max(1, internalChallengesByPage.length || 1);
    const fallback =
      internalChallengesByPage[idx] ??
      pickOne(INTERNAL_CHALLENGE_POOL, `${seedUsed}:internal:fallback`, { includeTags });
    internalChallengesByPage.push(fallback);
  }
  const setPieces = pickManyUnique(SET_PIECE_POOL, `${seedUsed}:setpiece`, 6, { includeTags });
  while (setPieces.length < 6) {
    const idx = setPieces.length % Math.max(1, setPieces.length || 1);
    const fallback =
      setPieces[idx] ?? pickOne(SET_PIECE_POOL, `${seedUsed}:setpiece:fallback`, { includeTags });
    setPieces.push(fallback);
  }
  const setPiecesByPage = Array.from({ length: params.totalPages }, (_, idx) => {
    return setPieces[idx % Math.max(1, setPieces.length)];
  });
  const secondaryCount = params.ageMode === "COCON" ? 3 : params.ageMode === "ACTION" ? 4 : 5;
  const secondaryCharacters = pickManyUnique(
    SECONDARY_CHARACTER_POOL,
    `${seedUsed}:secondary`,
    secondaryCount,
    { includeTags }
  );
  const closingTakeaway = pickOne(
    CLOSING_TAKEAWAY_POOL,
    `${seedUsed}:closing`,
    { includeTags: [params.ageMode.toLowerCase()] }
  );
  const template = pickBeatTemplate(params.ageMode, `${seedUsed}:template`);
  const rareEventTier = computeRareTier(`${seedUsed}:rare`);
  const rareEventElement = rareEventTier
    ? toRareEventItem(pickRareEvent(rareEventTier, `${seedUsed}:rare`))
    : null;

  return {
    seedBase,
    seedUsed,
    bump,
    ageMode: params.ageMode,
    universeId: params.universeId ?? "",
    seasonId: params.seasonId ?? null,
    template,
    externalChallengesByPage,
    internalChallengesByPage,
    setPieces,
    setPiecesByPage,
    secondaryCharacters,
    closingTakeaway,
    rareEventTier,
    rareEventElement
  };
}

function formatItemLine(item: VariationItem): string {
  return `${item.id} - ${item.text}`;
}

function mostFrequentItem(items: VariationItem[]): VariationItem | null {
  if (!items.length) return null;
  const counts = new Map<string, { item: VariationItem; count: number }>();
  for (const item of items) {
    const entry = counts.get(item.id);
    if (entry) {
      entry.count += 1;
    } else {
      counts.set(item.id, { item, count: 1 });
    }
  }
  return Array.from(counts.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.item.id.localeCompare(b.item.id);
    })
    .map((entry) => entry.item)[0];
}

function formatOverridesByPage(items: VariationItem[], defaultId: string): string[] {
  return items
    .map((item, idx) => ({ item, page: idx + 1 }))
    .filter((entry) => entry.item.id !== defaultId)
    .map((entry) => `P${entry.page}: ${formatItemLine(entry.item)}`);
}

function normalizeSetPieceForUniverse(item: VariationItem, universeId: string): VariationItem {
  if (String(universeId ?? "").trim().toUpperCase() !== "SPACE") return item;
  const normalizedId = item.id
    .replace(/\bgrotte\b/gi, "dome")
    .replace(/\brivage\b/gi, "observation_deck")
    .replace(/\bjardin\b/gi, "orbital_station");
  const normalizedText = item.text
    .replace(/\bgrotte\b/gi, "dome")
    .replace(/\brivage\b/gi, "observation deck")
    .replace(/\bjardin\b/gi, "orbital station");
  return {
    ...item,
    id: normalizedId,
    text: normalizedText,
    visualHints: Array.isArray(item.visualHints)
      ? item.visualHints.map((hint) =>
          String(hint)
            .replace(/\bgrotte\b/gi, "dome")
            .replace(/\brivage\b/gi, "observation deck")
            .replace(/\bjardin\b/gi, "orbital station")
        )
      : item.visualHints
  };
}

export function formatVariationBlock(pack: VariationPack): string {
  const normalizedSetPieces = pack.setPieces.map((item) =>
    normalizeSetPieceForUniverse(item, pack.universeId)
  );
  const normalizedSetPiecesByPage = pack.setPiecesByPage.map((item) =>
    normalizeSetPieceForUniverse(item, pack.universeId)
  );

  const externalDefault = mostFrequentItem(pack.externalChallengesByPage);
  const internalDefault = mostFrequentItem(pack.internalChallengesByPage);
  const setPieceDefault = mostFrequentItem(normalizedSetPiecesByPage);

  const externalOverrides = externalDefault
    ? formatOverridesByPage(pack.externalChallengesByPage, externalDefault.id)
    : [];
  const internalOverrides = internalDefault
    ? formatOverridesByPage(pack.internalChallengesByPage, internalDefault.id)
    : [];
  const setPieceOverrides = setPieceDefault
    ? normalizedSetPiecesByPage
        .map((item, idx) => ({ item, page: idx + 1 }))
        .filter((entry) => entry.item.id !== setPieceDefault.id)
        .map((entry) => `P${entry.page}: ${entry.item.id}`)
    : [];

  const setPieceLines = normalizedSetPieces.map(formatItemLine).join("\n");
  const secondaryLines = pack.secondaryCharacters.map(formatItemLine).join("\n");
  const rareEvent = pack.rareEventElement ? formatItemLine(pack.rareEventElement) : "none";

  return [
    "VARIATION_PACK_V2",
    `seed_used: ${pack.seedUsed}`,
    `template_id: ${pack.template.id}`,
    `template_guidance: external=${pack.template.externalEmphasis}; internal=${pack.template.internalEmphasis}; mentor=${pack.template.mentorBeat}; climax=${pack.template.climaxType}; resolution=${pack.template.resolutionPattern}`,
    externalDefault
      ? `default_external_challenge_pattern: ${formatItemLine(externalDefault)}`
      : "default_external_challenge_pattern: none",
    "external_challenges_overrides_by_page:",
    externalOverrides.length ? externalOverrides.join("\n") : "(none)",
    internalDefault
      ? `default_internal_challenge_pattern: ${formatItemLine(internalDefault)}`
      : "default_internal_challenge_pattern: none",
    "internal_challenges_overrides_by_page:",
    internalOverrides.length ? internalOverrides.join("\n") : "(none)",
    "set_pieces:",
    setPieceLines,
    setPieceDefault
      ? `default_set_piece_pattern: ${setPieceDefault.id} unless overridden`
      : "default_set_piece_pattern: none",
    "set_pieces_overrides_by_page:",
    setPieceOverrides.length ? setPieceOverrides.join("\n") : "(none)",
    "secondary_characters_pool:",
    secondaryLines,
    `closing_takeaway: ${formatItemLine(pack.closingTakeaway)}`,
    `rare_event_tier: ${pack.rareEventTier ?? "none"}`,
    `rare_event_element: ${rareEvent}`
  ].join("\n");
}

