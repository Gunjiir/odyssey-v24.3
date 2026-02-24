import { UNIVERSE_IDS, type UniverseId } from "../catalogs/universe.js";

const LEGACY_UNIVERSE_MAP: Record<string, UniverseId> = {
  forest_magic: "FOREST",
  enchanted_garden: "FOREST",
  deep_ocean: "OCEAN",
  coral_kingdom: "OCEAN",
  space_odyssey: "SPACE",
  mystical_galaxy: "SPACE",
  floating_islands: "MOUNTAINS",
  cloud_cities: "CITY",
  dragon_kingdom: "DRAGONS",
  ancient_myth_world: "FAIRYTALE",
  cozy_family_world: "FAMILY_HOME",
  dream_realm: "FAIRYTALE",
  time_library: "SCIENCE_LAB",
  light_city: "CITY",
  cyber_inclusive_world: "ROBOTS",
  steampunk_valley: "SCIENCE_LAB",
  crystal_caves: "MOUNTAINS",
  animal_village: "FARM",
  hidden_underworld: "MOUNTAINS",
  storybook_land: "FAIRYTALE"
};

export function normalizeUniverseId(raw: unknown): UniverseId | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (UNIVERSE_IDS.includes(trimmed as UniverseId)) return trimmed as UniverseId;
  const lowered = trimmed.toLowerCase();
  return LEGACY_UNIVERSE_MAP[lowered] ?? null;
}

export function ensureUniverseMatch(
  bookUniverse: UniverseId,
  workbookUniverse: UniverseId,
  env: { NODE_ENV: string }
): UniverseId {
  if (bookUniverse === workbookUniverse) return bookUniverse;
  if (env.NODE_ENV !== "production") {
    throw new Error(`Universe mismatch BOOK=${bookUniverse} WORKBOOK=${workbookUniverse}`);
  }
  return bookUniverse;
}


