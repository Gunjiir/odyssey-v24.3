import { z } from "zod";

export const SEASONS = [
  { id: "NONE", labelFr: "Aucune" },
  { id: "HALLOWEEN", labelFr: "Halloween" },
  { id: "CHRISTMAS", labelFr: "Noel" },
  { id: "NEW_YEAR", labelFr: "Nouvel An" },
  { id: "EASTER", labelFr: "Paques" },
  { id: "SUMMER", labelFr: "Ete" },
  { id: "BACK_TO_SCHOOL", labelFr: "Rentree" },
  { id: "WINTER", labelFr: "Hiver" },
  { id: "SPRING", labelFr: "Printemps" },
  { id: "RAMADAN", labelFr: "Ramadan" }
] as const;

export const SEASON_IDS = SEASONS.map((s) => s.id) as [string, ...string[]];
export type SeasonId = (typeof SEASON_IDS)[number];
export const seasonSchema = z.enum(SEASON_IDS);

const LEGACY_SEASON_MAP: Record<string, SeasonId> = {
  none: "NONE",
  halloween: "HALLOWEEN",
  christmas: "CHRISTMAS",
  newyear: "NEW_YEAR",
  easter: "EASTER",
  summer: "SUMMER",
  back_to_school: "BACK_TO_SCHOOL",
  winter: "WINTER",
  spring: "SPRING",
  ramadan: "RAMADAN"
};

export function normalizeSeasonId(raw: unknown): SeasonId | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (SEASON_IDS.includes(trimmed as SeasonId)) return trimmed as SeasonId;
  const lowered = trimmed.toLowerCase();
  return LEGACY_SEASON_MAP[lowered] ?? null;
}
