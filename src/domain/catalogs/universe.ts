import { z } from "zod";

export const UNIVERSES = [
  { id: "SPACE", labelFr: "Espace" },
  { id: "FOREST", labelFr: "Foret" },
  { id: "OCEAN", labelFr: "Ocean" },
  { id: "CASTLE", labelFr: "Chateau" },
  { id: "DINOSAUR", labelFr: "Dinosaures" },
  { id: "ROBOTS", labelFr: "Robots" },
  { id: "DRAGONS", labelFr: "Dragons" },
  { id: "FARM", labelFr: "Ferme" },
  { id: "CITY", labelFr: "Ville" },
  { id: "MOUNTAINS", labelFr: "Montagnes" },
  { id: "JUNGLE", labelFr: "Jungle" },
  { id: "DESERT", labelFr: "Desert" },
  { id: "PIRATES", labelFr: "Pirates" },
  { id: "FAIRYTALE", labelFr: "Conte de fees" },
  { id: "CIRCUS", labelFr: "Cirque" },
  { id: "MUSIC", labelFr: "Musique" },
  { id: "SPORT", labelFr: "Sport" },
  { id: "SCIENCE_LAB", labelFr: "Laboratoire" },
  { id: "MAGIC_SCHOOL", labelFr: "Ecole de magie" },
  { id: "FAMILY_HOME", labelFr: "Maison" }
] as const;

export const UNIVERSE_IDS = UNIVERSES.map((u) => u.id) as [string, ...string[]];
export type UniverseId = (typeof UNIVERSE_IDS)[number];
export const universeSchema = z.enum(UNIVERSE_IDS);
