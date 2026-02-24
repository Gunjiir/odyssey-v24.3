import type { UniverseId } from "./universe.js";

export const UNIVERSE_PALETTE_IDS = [
  "PALETTE_SPACE",
  "PALETTE_FOREST",
  "PALETTE_OCEAN",
  "PALETTE_CASTLE",
  "PALETTE_DINOSAUR",
  "PALETTE_ROBOTS",
  "PALETTE_DRAGONS",
  "PALETTE_FARM",
  "PALETTE_CITY",
  "PALETTE_MOUNTAINS",
  "PALETTE_JUNGLE",
  "PALETTE_DESERT",
  "PALETTE_PIRATES",
  "PALETTE_FAIRYTALE",
  "PALETTE_CIRCUS",
  "PALETTE_MUSIC",
  "PALETTE_SPORT",
  "PALETTE_SCIENCE_LAB",
  "PALETTE_MAGIC_SCHOOL",
  "PALETTE_FAMILY_HOME"
] as const;

export type UniverseColorPaletteId = (typeof UNIVERSE_PALETTE_IDS)[number];

export const UNIVERSE_TO_PALETTE: Record<UniverseId, UniverseColorPaletteId> = {
  SPACE: "PALETTE_SPACE",
  FOREST: "PALETTE_FOREST",
  OCEAN: "PALETTE_OCEAN",
  CASTLE: "PALETTE_CASTLE",
  DINOSAUR: "PALETTE_DINOSAUR",
  ROBOTS: "PALETTE_ROBOTS",
  DRAGONS: "PALETTE_DRAGONS",
  FARM: "PALETTE_FARM",
  CITY: "PALETTE_CITY",
  MOUNTAINS: "PALETTE_MOUNTAINS",
  JUNGLE: "PALETTE_JUNGLE",
  DESERT: "PALETTE_DESERT",
  PIRATES: "PALETTE_PIRATES",
  FAIRYTALE: "PALETTE_FAIRYTALE",
  CIRCUS: "PALETTE_CIRCUS",
  MUSIC: "PALETTE_MUSIC",
  SPORT: "PALETTE_SPORT",
  SCIENCE_LAB: "PALETTE_SCIENCE_LAB",
  MAGIC_SCHOOL: "PALETTE_MAGIC_SCHOOL",
  FAMILY_HOME: "PALETTE_FAMILY_HOME"
};

export const PALETTE_DESCRIPTIONS: Record<
  UniverseColorPaletteId,
  { labelFr: string; promptHint: string }
> = {
  PALETTE_SPACE: {
    labelFr: "Cosmos nocturne",
    promptHint: "dominant deep blue, cyan accents, soft violet highlights"
  },
  PALETTE_FOREST: {
    labelFr: "Foret douce",
    promptHint: "lush greens, warm amber accents, soft sunlight glow"
  },
  PALETTE_OCEAN: {
    labelFr: "Ocean clair",
    promptHint: "turquoise and aqua tones, gentle white highlights, cool calm mood"
  },
  PALETTE_CASTLE: {
    labelFr: "Chateau dore",
    promptHint: "warm stone tones, gold accents, soft royal blue highlights"
  },
  PALETTE_DINOSAUR: {
    labelFr: "Prehistoire joyeuse",
    promptHint: "earthy greens, clay reds, sunny yellow highlights"
  },
  PALETTE_ROBOTS: {
    labelFr: "Tech amicale",
    promptHint: "cool grays, teal accents, clean neon highlights"
  },
  PALETTE_DRAGONS: {
    labelFr: "Dragons lumineux",
    promptHint: "emerald and ruby accents, warm firelight glow, soft gold highlights"
  },
  PALETTE_FARM: {
    labelFr: "Ferme tendre",
    promptHint: "warm reds, hay golds, soft sky blue accents"
  },
  PALETTE_CITY: {
    labelFr: "Ville claire",
    promptHint: "cool concrete grays, bright pastel accents, sunny sky"
  },
  PALETTE_MOUNTAINS: {
    labelFr: "Montagnes calmes",
    promptHint: "slate blues, pine greens, crisp white highlights"
  },
  PALETTE_JUNGLE: {
    labelFr: "Jungle vive",
    promptHint: "rich greens, tropical teal accents, warm sunlight highlights"
  },
  PALETTE_DESERT: {
    labelFr: "Desert dore",
    promptHint: "sand beige, terracotta accents, soft sunset glow"
  },
  PALETTE_PIRATES: {
    labelFr: "Aventure marine",
    promptHint: "navy blue, sea green, warm brass accents"
  },
  PALETTE_FAIRYTALE: {
    labelFr: "Conte pastel",
    promptHint: "soft pinks, lavender, warm cream highlights"
  },
  PALETTE_CIRCUS: {
    labelFr: "Cirque festif",
    promptHint: "bright reds, warm golds, playful blue accents"
  },
  PALETTE_MUSIC: {
    labelFr: "Musique douce",
    promptHint: "purple tones, soft gold accents, gentle glow"
  },
  PALETTE_SPORT: {
    labelFr: "Sport lumineux",
    promptHint: "bold primary accents, clean whites, energetic contrast"
  },
  PALETTE_SCIENCE_LAB: {
    labelFr: "Laboratoire clair",
    promptHint: "clean whites, aqua accents, lime highlights"
  },
  PALETTE_MAGIC_SCHOOL: {
    labelFr: "Ecole magique",
    promptHint: "deep indigo, warm gold accents, soft candlelight"
  },
  PALETTE_FAMILY_HOME: {
    labelFr: "Maison chaleureuse",
    promptHint: "warm beige, soft peach accents, cozy light"
  }
};

export function getUniversePaletteHint(universeId?: UniverseId | null): string {
  if (!universeId) return "";
  const paletteId = UNIVERSE_TO_PALETTE[universeId];
  const palette = PALETTE_DESCRIPTIONS[paletteId];
  return palette ? palette.promptHint : "";
}
