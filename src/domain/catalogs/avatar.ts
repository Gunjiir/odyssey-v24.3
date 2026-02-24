import { z } from "zod";

export const HAIR_STYLE_IDS = [
  "short",
  "medium",
  "long",
  "curly",
  "afro",
  "braided",
  "ponytail",
  "shaved"
] as const;
export type HairStyleId = (typeof HAIR_STYLE_IDS)[number];
export const hairStyleSchema = z.enum(HAIR_STYLE_IDS);
export const HAIR_STYLES = [
  { id: "short", labelFr: "Court" },
  { id: "medium", labelFr: "Moyen" },
  { id: "long", labelFr: "Long" },
  { id: "curly", labelFr: "Bucle" },
  { id: "afro", labelFr: "Afro" },
  { id: "braided", labelFr: "Tresse" },
  { id: "ponytail", labelFr: "Queue de cheval" },
  { id: "shaved", labelFr: "Rase" }
] as const;

export const HAIR_COLOR_IDS = ["black", "brown", "blond", "red", "gray", "dyed"] as const;
export type HairColorId = (typeof HAIR_COLOR_IDS)[number];
export const hairColorSchema = z.enum(HAIR_COLOR_IDS);
export const HAIR_COLORS = [
  { id: "black", labelFr: "Noir" },
  { id: "brown", labelFr: "Brun" },
  { id: "blond", labelFr: "Blond" },
  { id: "red", labelFr: "Roux" },
  { id: "gray", labelFr: "Gris" },
  { id: "dyed", labelFr: "Teinte" }
] as const;

export const EYE_COLOR_IDS = ["brown", "blue", "green", "hazel", "gray"] as const;
export type EyeColorId = (typeof EYE_COLOR_IDS)[number];
export const eyeColorSchema = z.enum(EYE_COLOR_IDS);
export const EYE_COLORS = [
  { id: "brown", labelFr: "Marron" },
  { id: "blue", labelFr: "Bleu" },
  { id: "green", labelFr: "Vert" },
  { id: "hazel", labelFr: "Noisette" },
  { id: "gray", labelFr: "Gris" }
] as const;

export const SKIN_TONE_IDS = ["very_light", "light", "medium", "tan", "dark", "very_dark"] as const;
export type SkinToneId = (typeof SKIN_TONE_IDS)[number];
export const skinToneSchema = z.enum(SKIN_TONE_IDS);
export const SKIN_TONES = [
  { id: "very_light", labelFr: "Tres clair" },
  { id: "light", labelFr: "Clair" },
  { id: "medium", labelFr: "Moyen" },
  { id: "tan", labelFr: "Hale" },
  { id: "dark", labelFr: "Fonce" },
  { id: "very_dark", labelFr: "Tres fonce" }
] as const;

export const GLASSES_IDS = ["none", "round", "square"] as const;
export type GlassesId = (typeof GLASSES_IDS)[number];
export const glassesSchema = z.enum(GLASSES_IDS);
export const GLASSES = [
  { id: "none", labelFr: "Aucune" },
  { id: "round", labelFr: "Rondes" },
  { id: "square", labelFr: "Carrees" }
] as const;

export const HEARING_AID_IDS = ["none", "left", "right", "both"] as const;
export type HearingAidId = (typeof HEARING_AID_IDS)[number];
export const hearingAidSchema = z.enum(HEARING_AID_IDS);
export const HEARING_AIDS = [
  { id: "none", labelFr: "Aucune" },
  { id: "left", labelFr: "Gauche" },
  { id: "right", labelFr: "Droite" },
  { id: "both", labelFr: "Les deux" }
] as const;

export const MOBILITY_IDS = ["none", "wheelchair", "crutches", "prosthesis"] as const;
export type MobilityId = (typeof MOBILITY_IDS)[number];
export const mobilitySchema = z.enum(MOBILITY_IDS);
export const MOBILITY = [
  { id: "none", labelFr: "Aucune" },
  { id: "wheelchair", labelFr: "Fauteuil" },
  { id: "crutches", labelFr: "Béquilles" },
  { id: "prosthesis", labelFr: "Prothese" }
] as const;

export const SIGNATURE_MARK_IDS = ["none", "freckles", "birthmark", "braces"] as const;
export type SignatureMarkId = (typeof SIGNATURE_MARK_IDS)[number];
export const signatureMarkSchema = z.enum(SIGNATURE_MARK_IDS);
export const SIGNATURE_MARKS = [
  { id: "none", labelFr: "Aucun" },
  { id: "freckles", labelFr: "Taches de rousseur" },
  { id: "birthmark", labelFr: "Grain de beaute" },
  { id: "braces", labelFr: "Appareil dentaire" }
] as const;
