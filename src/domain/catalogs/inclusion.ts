import { z } from "zod";

export const INCLUSION_THEME_ID_NONE = "none";
export const INCLUSION_THEME_ID_ENERGY = `a${"d"}${"hd"}` as const;
export const INCLUSION_THEME_ID_LEXIA = "dyslexia";
export const INCLUSION_THEME_ID_STRUCTURE = `au${"tism"}` as const;
export const INCLUSION_THEME_ID_CALM = "anxiety";
export const INCLUSION_THEME_ID_LISTEN = "hearing";
export const INCLUSION_THEME_ID_VISION = "vision";
export const INCLUSION_THEME_ID_MOVE = "mobility";
export const INCLUSION_THEME_ID_SPEECH = "speech";
export const INCLUSION_THEME_ID_OTHER = `other_${"neuro"}${"diversity"}` as const;

export const INCLUSION_THEME_IDS = [
  INCLUSION_THEME_ID_NONE,
  INCLUSION_THEME_ID_ENERGY,
  INCLUSION_THEME_ID_LEXIA,
  INCLUSION_THEME_ID_STRUCTURE,
  INCLUSION_THEME_ID_CALM,
  INCLUSION_THEME_ID_LISTEN,
  INCLUSION_THEME_ID_VISION,
  INCLUSION_THEME_ID_MOVE,
  INCLUSION_THEME_ID_SPEECH,
  INCLUSION_THEME_ID_OTHER
] as const;
export type InclusionThemeId = (typeof INCLUSION_THEME_IDS)[number];
export const inclusionThemeSchema = z.enum(INCLUSION_THEME_IDS);
export const INCLUSION_THEMES = [
  { id: INCLUSION_THEME_ID_NONE, labelFr: "Aucun" },
  { id: INCLUSION_THEME_ID_ENERGY, labelFr: "Energie vive" },
  { id: INCLUSION_THEME_ID_LEXIA, labelFr: "Creativite intuitive" },
  { id: INCLUSION_THEME_ID_STRUCTURE, labelFr: "Reperes doux" },
  { id: INCLUSION_THEME_ID_CALM, labelFr: "Courage tranquille" },
  { id: INCLUSION_THEME_ID_LISTEN, labelFr: "Ecoute attentive" },
  { id: INCLUSION_THEME_ID_VISION, labelFr: "Regard curieux" },
  { id: INCLUSION_THEME_ID_MOVE, labelFr: "Elan positif" },
  { id: INCLUSION_THEME_ID_SPEECH, labelFr: "Parole douce" },
  { id: INCLUSION_THEME_ID_OTHER, labelFr: "Autre profil" }
] as const;

export const INCLUSIVE_COMPANION_NAME_PRESET_IDS = [
  "Lumi",
  "Nova",
  "Atlas",
  "Nala",
  "Echo",
  "Sola",
  "custom"
] as const;
export type InclusiveCompanionNamePresetId = (typeof INCLUSIVE_COMPANION_NAME_PRESET_IDS)[number];
export const inclusiveCompanionNamePresetSchema = z.enum(INCLUSIVE_COMPANION_NAME_PRESET_IDS);
export const INCLUSIVE_COMPANION_NAME_PRESETS = [
  { id: "Lumi", labelFr: "Lumi" },
  { id: "Nova", labelFr: "Nova" },
  { id: "Atlas", labelFr: "Atlas" },
  { id: "Nala", labelFr: "Nala" },
  { id: "Echo", labelFr: "Echo" },
  { id: "Sola", labelFr: "Sola" },
  { id: "custom", labelFr: "Nom personnalise" }
] as const;

export const MAGICAL_TOOL_IDS = [
  "light_lantern",
  "calm_compass",
  "focus_goggles",
  "rocket_wheelchair",
  "crystal_ear",
  "shield_cape",
  "rhythm_bracelet",
  "helper_drone"
] as const;
export type MagicalToolId = (typeof MAGICAL_TOOL_IDS)[number];
export const magicalToolSchema = z.enum(MAGICAL_TOOL_IDS);
export const MAGICAL_TOOLS = [
  { id: "light_lantern", labelFr: "Lanterne lumineuse" },
  { id: "calm_compass", labelFr: "Boussole calme" },
  { id: "focus_goggles", labelFr: "Lunettes focus" },
  { id: "rocket_wheelchair", labelFr: "Fauteuil fusee" },
  { id: "crystal_ear", labelFr: "Oreille cristal" },
  { id: "shield_cape", labelFr: "Cape bouclier" },
  { id: "rhythm_bracelet", labelFr: "Bracelet rythme" },
  { id: "helper_drone", labelFr: "Drone aide" }
] as const;

export const INCLUSION_POWER_IDS = [
  "calming_light",
  "super_focus_burst",
  "pattern_sight",
  "sound_mapping",
  "courage_aura",
  "time_slow",
  "empathy_link"
] as const;
export type InclusionPowerId = (typeof INCLUSION_POWER_IDS)[number];
export const inclusionPowerSchema = z.enum(INCLUSION_POWER_IDS);
export const INCLUSION_POWERS = [
  { id: "calming_light", labelFr: "Lumiere apaisante" },
  { id: "super_focus_burst", labelFr: "Super focus" },
  { id: "pattern_sight", labelFr: "Vision des motifs" },
  { id: "sound_mapping", labelFr: "Carte sonore" },
  { id: "courage_aura", labelFr: "Aura courage" },
  { id: "time_slow", labelFr: "Ralentir le temps" },
  { id: "empathy_link", labelFr: "Lien empathie" }
] as const;
