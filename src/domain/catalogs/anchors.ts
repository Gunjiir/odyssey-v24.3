import { z } from "zod";

export const COMFORT_OBJECT_TYPE_IDS = [
  "teddy",
  "blanket",
  "pillow",
  "doll",
  "plush_rabbit",
  "plush_cat",
  "figurine",
  "other_plush"
] as const;
export type ComfortObjectTypeId = (typeof COMFORT_OBJECT_TYPE_IDS)[number];
export const comfortObjectTypeSchema = z.enum(COMFORT_OBJECT_TYPE_IDS);
export const COMFORT_OBJECT_TYPES = [
  { id: "teddy", labelFr: "Doudou" },
  { id: "blanket", labelFr: "Couverture" },
  { id: "pillow", labelFr: "Oreiller" },
  { id: "doll", labelFr: "Poupée" },
  { id: "plush_rabbit", labelFr: "Lapin peluche" },
  { id: "plush_cat", labelFr: "Chat peluche" },
  { id: "figurine", labelFr: "Figurine" },
  { id: "other_plush", labelFr: "Autre peluche" }
] as const;

export const PET_TYPE_IDS = ["none", "dog", "cat", "rabbit", "hamster", "bird", "fish", "turtle", "other"] as const;
export type PetTypeId = (typeof PET_TYPE_IDS)[number];
export const petTypeSchema = z.enum(PET_TYPE_IDS);
export const PET_TYPES = [
  { id: "none", labelFr: "Aucun" },
  { id: "dog", labelFr: "Chien" },
  { id: "cat", labelFr: "Chat" },
  { id: "rabbit", labelFr: "Lapin" },
  { id: "hamster", labelFr: "Hamster" },
  { id: "bird", labelFr: "Oiseau" },
  { id: "fish", labelFr: "Poisson" },
  { id: "turtle", labelFr: "Tortue" },
  { id: "other", labelFr: "Autre" }
] as const;

export const REFUGE_PHRASE_PRESETS = [
  { id: "preset_1", labelFr: "Respire, je suis la", textFr: "Respire, je suis la." },
  { id: "preset_2", labelFr: "Tout va bien se passer", textFr: "Tout va bien se passer." },
  { id: "preset_3", labelFr: "Tu es en securite", textFr: "Tu es en securite." },
  { id: "preset_4", labelFr: "Je crois en toi", textFr: "Je crois en toi." },
  { id: "preset_5", labelFr: "On avance ensemble", textFr: "On avance ensemble." },
  { id: "preset_6", labelFr: "Tu peux te reposer", textFr: "Tu peux te reposer." },
  { id: "preset_7", labelFr: "Je suis tout pres", textFr: "Je suis tout pres." },
  { id: "preset_8", labelFr: "Ton coeur est fort", textFr: "Ton coeur est fort." },
  { id: "preset_9", labelFr: "Tu es capable", textFr: "Tu es capable." },
  { id: "preset_10", labelFr: "La peur peut passer", textFr: "La peur peut passer." },
  { id: "preset_11", labelFr: "Ta lumiere guide", textFr: "Ta lumiere guide." },
  { id: "preset_12", labelFr: "Je te protege", textFr: "Je te protege." },
  { id: "custom", labelFr: "Phrase personnalisee", textFr: "" }
] as const;

export const REFUGE_PHRASE_PRESET_IDS = REFUGE_PHRASE_PRESETS.map((p) => p.id) as unknown as readonly string[];
export type RefugePhrasePresetId = (typeof REFUGE_PHRASE_PRESET_IDS)[number];
export const refugePhrasePresetSchema = z.enum(
  REFUGE_PHRASE_PRESET_IDS as [string, ...string[]]
);

export function getRefugePresetText(id: RefugePhrasePresetId): string | null {
  const preset = REFUGE_PHRASE_PRESETS.find((p) => p.id === id);
  if (!preset || preset.id === "custom") return null;
  return preset.textFr;
}
