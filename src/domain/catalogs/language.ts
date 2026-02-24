import { z } from "zod";

export const LANGUAGE_IDS = ["fr", "en", "es", "ar", "zh"] as const;
export type LanguageId = (typeof LANGUAGE_IDS)[number];
export const languageSchema = z.enum(LANGUAGE_IDS);
export const LANGUAGES = [
  { id: "fr", labelFr: "Francais" },
  { id: "en", labelFr: "Anglais" },
  { id: "es", labelFr: "Espagnol" },
  { id: "ar", labelFr: "Arabe" },
  { id: "zh", labelFr: "Chinois" }
] as const;
