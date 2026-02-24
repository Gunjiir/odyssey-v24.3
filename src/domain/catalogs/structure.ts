import { z } from "zod";

export const TOTAL_PAGES_IDS = [12] as const;
export type TotalPagesId = (typeof TOTAL_PAGES_IDS)[number];
export const totalPagesSchema = z.enum(TOTAL_PAGES_IDS.map(String) as [string, ...string[]]).transform((v) => Number(v) as TotalPagesId);
export const TOTAL_PAGES = [{ id: 12, labelFr: "12 pages" }] as const;

export const CLIMAX_PAGES_COUNT_IDS = [1, 2, 3] as const;
export type ClimaxPagesCountId = (typeof CLIMAX_PAGES_COUNT_IDS)[number];
export const climaxPagesCountSchema = z.enum(CLIMAX_PAGES_COUNT_IDS.map(String) as [string, ...string[]]).transform(
  (v) => Number(v) as ClimaxPagesCountId
);
export const CLIMAX_PAGES_COUNTS = [
  { id: 1, labelFr: "1 page" },
  { id: 2, labelFr: "2 pages" },
  { id: 3, labelFr: "3 pages" }
] as const;
