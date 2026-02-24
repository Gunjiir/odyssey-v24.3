import { z } from "zod";

export const PEGI_LEVEL_IDS = [3, 7] as const;
export type PegiLevelId = (typeof PEGI_LEVEL_IDS)[number];
export const pegiLevelSchema = z.preprocess(
  (value) => (typeof value === "string" ? Number(value) : value),
  z.union([z.literal(3), z.literal(7)])
);
export const PEGI_LEVELS = [
  { id: 3, labelFr: "PEGI 3" },
  { id: 7, labelFr: "PEGI 7" }
] as const;

export const contentFilterStrictSchema = z.boolean();
export const hallucinationGuardSchema = z.boolean();
