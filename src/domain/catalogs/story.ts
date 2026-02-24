import { z } from "zod";
import {
  UNIVERSE_IDS,
  UNIVERSES,
  universeSchema,
  type UniverseId
} from "./universe.js";

export const UNIVERSE_CATEGORY_IDS = UNIVERSE_IDS;
export type UniverseCategoryId = UniverseId;
export const universeCategorySchema = universeSchema;
export const UNIVERSE_CATEGORIES = UNIVERSES;

export const NARRATIVE_ARCHETYPE_IDS = [
  "dream_keeper",
  "tiny_explorer",
  "guardian_of_light",
  "friend_of_beasts",
  "doudou_summoner",
  "star_navigator",
  "brave_healer",
  "gentle_knight",
  "mystery_detective",
  "storm_tamer",
  "sky_builder",
  "ocean_whisperer",
  "forest_listener",
  "clockwork_tinkerer",
  "shadow_befriender",
  "pathfinder",
  "light_carrier",
  "puzzle_solver",
  "story_weaver",
  "calm_guardian",
  "emotion_alchemist",
  "bridge_maker",
  "memory_keeper",
  "world_helper"
] as const;
export type NarrativeArchetypeId = (typeof NARRATIVE_ARCHETYPE_IDS)[number];
export const narrativeArchetypeSchema = z.enum(NARRATIVE_ARCHETYPE_IDS);
export const NARRATIVE_ARCHETYPES = [
  { id: "dream_keeper", labelFr: "Gardien des reves" },
  { id: "tiny_explorer", labelFr: "Petit explorateur" },
  { id: "guardian_of_light", labelFr: "Gardien de la lumiere" },
  { id: "friend_of_beasts", labelFr: "Ami des betes" },
  { id: "doudou_summoner", labelFr: "Invocateur de doudou" },
  { id: "star_navigator", labelFr: "Navigateur d etoiles" },
  { id: "brave_healer", labelFr: "Soigneur courageux" },
  { id: "gentle_knight", labelFr: "Chevalier doux" },
  { id: "mystery_detective", labelFr: "Detective du mystere" },
  { id: "storm_tamer", labelFr: "Domptueur d orages" },
  { id: "sky_builder", labelFr: "Constructeur du ciel" },
  { id: "ocean_whisperer", labelFr: "Murmureur des oceans" },
  { id: "forest_listener", labelFr: "Ecouteur des forets" },
  { id: "clockwork_tinkerer", labelFr: "Bricoleur mecanique" },
  { id: "shadow_befriender", labelFr: "Ami des ombres" },
  { id: "pathfinder", labelFr: "Eclaireur" },
  { id: "light_carrier", labelFr: "Porteur de lumiere" },
  { id: "puzzle_solver", labelFr: "Solveur d enigmes" },
  { id: "story_weaver", labelFr: "Tisseur d histoires" },
  { id: "calm_guardian", labelFr: "Gardien calme" },
  { id: "emotion_alchemist", labelFr: "Alchimiste d emotions" },
  { id: "bridge_maker", labelFr: "Batisseur de ponts" },
  { id: "memory_keeper", labelFr: "Gardien de souvenirs" },
  { id: "world_helper", labelFr: "Aide du monde" }
] as const;

export const PASSION_IDS = [
  "drawing",
  "painting",
  "music",
  "singing",
  "dance",
  "crafts",
  "magic",
  "dragons",
  "princesses_heroes",
  "pirates",
  "mythology",
  "fairy_tales",
  "dinosaurs",
  "space",
  "science",
  "puzzles",
  "robots",
  "coding_logic",
  "animals",
  "nature",
  "gardening",
  "cooking",
  "sports",
  "cars_trains"
] as const;
export type PassionId = (typeof PASSION_IDS)[number];
export const passionSchema = z.enum(PASSION_IDS);
export const PASSIONS = [
  { id: "drawing", labelFr: "Dessin" },
  { id: "painting", labelFr: "Peinture" },
  { id: "music", labelFr: "Musique" },
  { id: "singing", labelFr: "Chant" },
  { id: "dance", labelFr: "Danse" },
  { id: "crafts", labelFr: "Bricolage" },
  { id: "magic", labelFr: "Magie" },
  { id: "dragons", labelFr: "Dragons" },
  { id: "princesses_heroes", labelFr: "Princesses et heros" },
  { id: "pirates", labelFr: "Pirates" },
  { id: "mythology", labelFr: "Mythologie" },
  { id: "fairy_tales", labelFr: "Contes de fees" },
  { id: "dinosaurs", labelFr: "Dinosaures" },
  { id: "space", labelFr: "Espace" },
  { id: "science", labelFr: "Science" },
  { id: "puzzles", labelFr: "Enigmes" },
  { id: "robots", labelFr: "Robots" },
  { id: "coding_logic", labelFr: "Logique code" },
  { id: "animals", labelFr: "Animaux" },
  { id: "nature", labelFr: "Nature" },
  { id: "gardening", labelFr: "Jardinage" },
  { id: "cooking", labelFr: "Cuisine" },
  { id: "sports", labelFr: "Sports" },
  { id: "cars_trains", labelFr: "Voitures et trains" }
] as const;

export const FEAR_TO_SOLVE_IDS = [
  "darkness",
  "separation",
  "monsters",
  "noise",
  "school",
  "sleeping_alone",
  "new_places",
  "making_mistakes",
  "being_laughed_at",
  "storms",
  "animals",
  "doctor"
] as const;
export type FearToSolveId = (typeof FEAR_TO_SOLVE_IDS)[number];
export const fearToSolveSchema = z.enum(FEAR_TO_SOLVE_IDS);
export const FEAR_TO_SOLVE = [
  { id: "darkness", labelFr: "Obscurite" },
  { id: "separation", labelFr: "Separation" },
  { id: "monsters", labelFr: "Monstres" },
  { id: "noise", labelFr: "Bruit" },
  { id: "school", labelFr: "Ecole" },
  { id: "sleeping_alone", labelFr: "Dormir seul" },
  { id: "new_places", labelFr: "Nouveaux lieux" },
  { id: "making_mistakes", labelFr: "Faire des erreurs" },
  { id: "being_laughed_at", labelFr: "Se faire moquer" },
  { id: "storms", labelFr: "Orages" },
  { id: "animals", labelFr: "Animaux" },
  { id: "doctor", labelFr: "Docteur" }
] as const;

export const AURA_COLOR_IDS = ["blue", "violet", "gold", "green", "pink", "white"] as const;
export type AuraColorId = (typeof AURA_COLOR_IDS)[number];
export const auraColorSchema = z.enum(AURA_COLOR_IDS);
export const AURA_COLORS = [
  { id: "blue", labelFr: "Bleu" },
  { id: "violet", labelFr: "Violet" },
  { id: "gold", labelFr: "Or" },
  { id: "green", labelFr: "Vert" },
  { id: "pink", labelFr: "Rose" },
  { id: "white", labelFr: "Blanc" }
] as const;

export const MAGIC_SYMBOL_IDS = [
  "spiral_star",
  "moon_circle",
  "sunburst",
  "shield_mark",
  "wave_sigil",
  "leaf_rune",
  "gear_sigil",
  "comet_trace"
] as const;
export type MagicSymbolId = (typeof MAGIC_SYMBOL_IDS)[number];
export const magicSymbolSchema = z.enum(MAGIC_SYMBOL_IDS);
export const MAGIC_SYMBOLS = [
  { id: "spiral_star", labelFr: "Etoile spirale" },
  { id: "moon_circle", labelFr: "Cercle lune" },
  { id: "sunburst", labelFr: "Rayon solaire" },
  { id: "shield_mark", labelFr: "Marque bouclier" },
  { id: "wave_sigil", labelFr: "Sceau vague" },
  { id: "leaf_rune", labelFr: "Rune feuille" },
  { id: "gear_sigil", labelFr: "Sceau engrenage" },
  { id: "comet_trace", labelFr: "Trace comete" }
] as const;

export const FINAL_BADGE_IDS = [
  "brave_heart",
  "calm_guardian",
  "star_friend",
  "fear_tamer",
  "kind_leader",
  "wise_explorer"
] as const;
export type FinalBadgeId = (typeof FINAL_BADGE_IDS)[number];
export const finalBadgeSchema = z.enum(FINAL_BADGE_IDS);
export const FINAL_BADGES = [
  { id: "brave_heart", labelFr: "Coeur brave" },
  { id: "calm_guardian", labelFr: "Gardien calme" },
  { id: "star_friend", labelFr: "Ami etoile" },
  { id: "fear_tamer", labelFr: "Domptage de peur" },
  { id: "kind_leader", labelFr: "Chef gentil" },
  { id: "wise_explorer", labelFr: "Explorateur sage" }
] as const;
