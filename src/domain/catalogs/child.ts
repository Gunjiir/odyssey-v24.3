import { z } from "zod";

export const CHILD_AGE_IDS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export type ChildAgeId = (typeof CHILD_AGE_IDS)[number];
export const childAgeSchema = z
  .enum(CHILD_AGE_IDS.map(String) as [string, ...string[]])
  .transform((v) => Number(v) as ChildAgeId);

export const CHILD_AGES = CHILD_AGE_IDS.map((id) => ({ id, labelFr: `${id} ans` }));

export const CHILD_GENDER_IDS = ["boy", "girl", "neutral", "prefer_not_to_say"] as const;
export type ChildGenderId = (typeof CHILD_GENDER_IDS)[number];
export const childGenderSchema = z.enum(CHILD_GENDER_IDS);

export const CHILD_GENDERS = [
  { id: "boy", labelFr: "Garcon" },
  { id: "girl", labelFr: "Fille" },
  { id: "neutral", labelFr: "Neutre" },
  { id: "prefer_not_to_say", labelFr: "Prefere ne pas dire" }
] as const;
