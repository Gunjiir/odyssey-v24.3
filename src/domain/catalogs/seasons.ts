import { z } from "zod";

export const SEASONS = [
  { id: "none", labelFr: "Aucune" },
  { id: "halloween", labelFr: "Halloween" },
  { id: "christmas", labelFr: "Noel" },
  { id: "newyear", labelFr: "Nouvel An" },
  { id: "easter", labelFr: "Paques" },
  { id: "summer", labelFr: "Ete" },
  { id: "back_to_school", labelFr: "Rentree" },
  { id: "winter", labelFr: "Hiver" },
  { id: "spring", labelFr: "Printemps" },
  { id: "ramadan", labelFr: "Ramadan" }
] as const;

export const SEASON_IDS = SEASONS.map((s) => s.id) as [string, ...string[]];
export type SeasonId = (typeof SEASON_IDS)[number];
export const seasonSchema = z.enum(SEASON_IDS);
