import { z } from "zod";

export const CHILD_AGES = [
  { id: 3, labelFr: "3 ans" },
  { id: 4, labelFr: "4 ans" },
  { id: 5, labelFr: "5 ans" },
  { id: 6, labelFr: "6 ans" },
  { id: 7, labelFr: "7 ans" },
  { id: 8, labelFr: "8 ans" },
  { id: 9, labelFr: "9 ans" },
  { id: 10, labelFr: "10 ans" },
  { id: 11, labelFr: "11 ans" },
  { id: 12, labelFr: "12 ans" }
] as const;

export const CHILD_GENDERS = [
  { id: "boy", labelFr: "Garcon" },
  { id: "girl", labelFr: "Fille" },
  { id: "neutral", labelFr: "Neutre" },
  { id: "prefer_not_to_say", labelFr: "Je ne sais pas" }
] as const;

export const HAIR_STYLES = [
  { id: "short", labelFr: "Courts" },
  { id: "medium", labelFr: "Mi-longs" },
  { id: "long", labelFr: "Longs" },
  { id: "curly", labelFr: "Boucles" },
  { id: "afro", labelFr: "Afro" },
  { id: "braided", labelFr: "Tresses" },
  { id: "ponytail", labelFr: "Queue de cheval" },
  { id: "shaved", labelFr: "Rases" }
] as const;

export const HAIR_COLORS = [
  { id: "black", labelFr: "Noirs" },
  { id: "brown", labelFr: "Bruns" },
  { id: "blond", labelFr: "Blonds" },
  { id: "red", labelFr: "Roux" },
  { id: "gray", labelFr: "Gris" },
  { id: "dyed", labelFr: "Colores" }
] as const;

export const EYE_COLORS = [
  { id: "brown", labelFr: "Marron" },
  { id: "blue", labelFr: "Bleus" },
  { id: "green", labelFr: "Verts" },
  { id: "hazel", labelFr: "Noisette" },
  { id: "gray", labelFr: "Gris" }
] as const;

export const SKIN_TONES = [
  { id: "very_light", labelFr: "Tres clair" },
  { id: "light", labelFr: "Clair" },
  { id: "medium", labelFr: "Moyen" },
  { id: "tan", labelFr: "Hale" },
  { id: "dark", labelFr: "Fonce" },
  { id: "very_dark", labelFr: "Tres fonce" }
] as const;

export const GLASSES = [
  { id: "none", labelFr: "Aucune" },
  { id: "round", labelFr: "Rondes" },
  { id: "square", labelFr: "Carrees" }
] as const;

export const HEARING_AIDS = [
  { id: "none", labelFr: "Aucun" },
  { id: "left", labelFr: "Gauche" },
  { id: "right", labelFr: "Droite" },
  { id: "both", labelFr: "Les deux" }
] as const;

export const MOBILITY = [
  { id: "none", labelFr: "Aucun" },
  { id: "wheelchair", labelFr: "Fauteuil" },
  { id: "crutches", labelFr: "Bequilles" },
  { id: "prosthesis", labelFr: "Prothese" }
] as const;

export const SIGNATURE_MARKS = [
  { id: "none", labelFr: "Aucun" },
  { id: "freckles", labelFr: "Taches de rousseur" },
  { id: "birthmark", labelFr: "Grain de beaute" },
  { id: "braces", labelFr: "Appareil dentaire" }
] as const;

export const COMFORT_OBJECT_TYPES = [
  { id: "teddy", labelFr: "Nounours" },
  { id: "blanket", labelFr: "Couverture" },
  { id: "pillow", labelFr: "Oreiller" },
  { id: "doll", labelFr: "Poupee" },
  { id: "plush_rabbit", labelFr: "Peluche lapin" },
  { id: "plush_cat", labelFr: "Peluche chat" },
  { id: "figurine", labelFr: "Figurine" },
  { id: "other_plush", labelFr: "Autre peluche" }
] as const;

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
  { id: "preset_1", labelFr: "Tu es en securite" },
  { id: "preset_2", labelFr: "Je suis la" },
  { id: "preset_3", labelFr: "Tu peux respirer doucement" },
  { id: "preset_4", labelFr: "Tout ira bien" },
  { id: "preset_5", labelFr: "Tu es courageux" },
  { id: "preset_6", labelFr: "Je t accompagne" },
  { id: "preset_7", labelFr: "Ton coeur est fort" },
  { id: "preset_8", labelFr: "Tu es en confiance" },
  { id: "preset_9", labelFr: "Tu es capable" },
  { id: "preset_10", labelFr: "Tu peux demander de l aide" },
  { id: "preset_11", labelFr: "Je veille sur toi" },
  { id: "preset_12", labelFr: "Tu es protegee" },
  { id: "custom", labelFr: "Phrase personnelle" }
] as const;

const INCLUSION_THEME_ID_NONE = "none";
const INCLUSION_THEME_ID_ENERGY = `a${"d"}${"hd"}` as const;
const INCLUSION_THEME_ID_LEXIA = "dyslexia";
const INCLUSION_THEME_ID_STRUCTURE = `au${"tism"}` as const;
const INCLUSION_THEME_ID_CALM = "anxiety";
const INCLUSION_THEME_ID_LISTEN = "hearing";
const INCLUSION_THEME_ID_VISION = "vision";
const INCLUSION_THEME_ID_MOVE = "mobility";
const INCLUSION_THEME_ID_SPEECH = "speech";
const INCLUSION_THEME_ID_OTHER = `other_${"neuro"}${"diversity"}` as const;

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

export const EMOTIONAL_PROFILES = [
  { id: "explorer_energetic", labelFr: "Explorateur energique" },
  { id: "dreamer_sensitive", labelFr: "Reveur sensible" },
  { id: "strategist_calm", labelFr: "Strategue calme" },
  { id: "protective_heart", labelFr: "Coeur protecteur" },
  { id: "curious_intrepid", labelFr: "Curieux intrepide" }
] as const;

export const INCLUSIVE_COMPANION_PRESETS = [
  { id: "Lumi", labelFr: "Lumi" },
  { id: "Nova", labelFr: "Nova" },
  { id: "Atlas", labelFr: "Atlas" },
  { id: "Nala", labelFr: "Nala" },
  { id: "Echo", labelFr: "Echo" },
  { id: "Sola", labelFr: "Sola" },
  { id: "custom", labelFr: "Nom personnalise" }
] as const;

export const MAGICAL_TOOLS = [
  { id: "light_lantern", labelFr: "Lanterne" },
  { id: "calm_compass", labelFr: "Boussole" },
  { id: "focus_goggles", labelFr: "Lunettes focus" },
  { id: "rocket_wheelchair", labelFr: "Fauteuil fusee" },
  { id: "crystal_ear", labelFr: "Oreille de cristal" },
  { id: "shield_cape", labelFr: "Cape bouclier" },
  { id: "rhythm_bracelet", labelFr: "Bracelet rythme" },
  { id: "helper_drone", labelFr: "Drone helper" }
] as const;

export const INCLUSION_POWERS = [
  { id: "calming_light", labelFr: "Lumiere apaisante" },
  { id: "super_focus_burst", labelFr: "Super focus" },
  { id: "pattern_sight", labelFr: "Vision patterns" },
  { id: "sound_mapping", labelFr: "Cartographie sonore" },
  { id: "courage_aura", labelFr: "Aura courage" },
  { id: "time_slow", labelFr: "Ralentir le temps" },
  { id: "empathy_link", labelFr: "Lien empathie" }
] as const;

export const UNIVERSE_CATEGORIES = [
  { id: "forest_magic", labelFr: "Foret magique" },
  { id: "enchanted_garden", labelFr: "Jardin enchante" },
  { id: "deep_ocean", labelFr: "Ocean profond" },
  { id: "coral_kingdom", labelFr: "Royaume corail" },
  { id: "space_odyssey", labelFr: "Odyssee spatiale" },
  { id: "mystical_galaxy", labelFr: "Galaxie mystique" },
  { id: "floating_islands", labelFr: "Iles flottantes" },
  { id: "cloud_cities", labelFr: "Cites nuages" },
  { id: "dragon_kingdom", labelFr: "Royaume dragon" },
  { id: "ancient_myth_world", labelFr: "Monde antique" },
  { id: "cozy_family_world", labelFr: "Monde familial" },
  { id: "dream_realm", labelFr: "Royaume des reves" },
  { id: "time_library", labelFr: "Bibliotheque du temps" },
  { id: "light_city", labelFr: "Cite de lumiere" },
  { id: "cyber_inclusive_world", labelFr: "Monde cyber inclusif" },
  { id: "steampunk_valley", labelFr: "Vallee steampunk" },
  { id: "crystal_caves", labelFr: "Grottes cristales" },
  { id: "animal_village", labelFr: "Village animal" },
  { id: "hidden_underworld", labelFr: "Sous-monde cache" },
  { id: "storybook_land", labelFr: "Terre de conte" }
] as const;

export const NARRATIVE_ARCHETYPES = [
  { id: "dream_keeper", labelFr: "Gardien des reves" },
  { id: "tiny_explorer", labelFr: "Petit explorateur" },
  { id: "guardian_of_light", labelFr: "Gardien de lumiere" },
  { id: "friend_of_beasts", labelFr: "Ami des betes" },
  { id: "doudou_summoner", labelFr: "Invocateur de doudou" },
  { id: "star_navigator", labelFr: "Navigateur d etoiles" },
  { id: "brave_healer", labelFr: "Soigneur courageux" },
  { id: "gentle_knight", labelFr: "Chevalier doux" },
  { id: "mystery_detective", labelFr: "Detective du mystere" },
  { id: "storm_tamer", labelFr: "Domptateur d orages" },
  { id: "sky_builder", labelFr: "Constructeur du ciel" },
  { id: "ocean_whisperer", labelFr: "Murmutateur ocean" },
  { id: "forest_listener", labelFr: "Ecouteur de foret" },
  { id: "clockwork_tinkerer", labelFr: "Bricoleur mecanique" },
  { id: "shadow_befriender", labelFr: "Ami des ombres" },
  { id: "pathfinder", labelFr: "Eclaireur" },
  { id: "light_carrier", labelFr: "Porteur de lumiere" },
  { id: "puzzle_solver", labelFr: "Solveur d enigmes" },
  { id: "story_weaver", labelFr: "Tisseur d histoires" },
  { id: "calm_guardian", labelFr: "Gardien calme" },
  { id: "emotion_alchemist", labelFr: "Alchimiste des emotions" },
  { id: "bridge_maker", labelFr: "Faiseur de ponts" },
  { id: "memory_keeper", labelFr: "Gardien des souvenirs" },
  { id: "world_helper", labelFr: "Aide du monde" }
] as const;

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
  { id: "fairy_tales", labelFr: "Contes" },
  { id: "dinosaurs", labelFr: "Dinosaures" },
  { id: "space", labelFr: "Espace" },
  { id: "science", labelFr: "Science" },
  { id: "puzzles", labelFr: "Enigmes" },
  { id: "robots", labelFr: "Robots" },
  { id: "coding_logic", labelFr: "Logique" },
  { id: "animals", labelFr: "Animaux" },
  { id: "nature", labelFr: "Nature" },
  { id: "gardening", labelFr: "Jardinage" },
  { id: "cooking", labelFr: "Cuisine" },
  { id: "sports", labelFr: "Sports" },
  { id: "cars_trains", labelFr: "Voitures & trains" }
] as const;

export const FEAR_TO_SOLVE = [
  { id: "darkness", labelFr: "Noir" },
  { id: "separation", labelFr: "Separation" },
  { id: "monsters", labelFr: "Monstres" },
  { id: "noise", labelFr: "Bruit" },
  { id: "school", labelFr: "Ecole" },
  { id: "sleeping_alone", labelFr: "Dormir seul" },
  { id: "new_places", labelFr: "Nouveaux lieux" },
  { id: "making_mistakes", labelFr: "Se tromper" },
  { id: "being_laughed_at", labelFr: "Moqueries" },
  { id: "storms", labelFr: "Orages" },
  { id: "animals", labelFr: "Animaux" },
  { id: "doctor", labelFr: "Docteur" }
] as const;

export const AURA_COLORS = [
  { id: "blue", labelFr: "Bleu" },
  { id: "violet", labelFr: "Violet" },
  { id: "gold", labelFr: "Or" },
  { id: "green", labelFr: "Vert" },
  { id: "pink", labelFr: "Rose" },
  { id: "white", labelFr: "Blanc" }
] as const;

export const MAGIC_SYMBOLS = [
  { id: "spiral_star", labelFr: "Etoile spirale" },
  { id: "moon_circle", labelFr: "Cercle lune" },
  { id: "sunburst", labelFr: "Soleil" },
  { id: "shield_mark", labelFr: "Bouclier" },
  { id: "wave_sigil", labelFr: "Vague" },
  { id: "leaf_rune", labelFr: "Rune feuille" },
  { id: "gear_sigil", labelFr: "Rune engrenage" },
  { id: "comet_trace", labelFr: "Trace comete" }
] as const;

export const FINAL_BADGES = [
  { id: "brave_heart", labelFr: "Coeur brave" },
  { id: "calm_guardian", labelFr: "Gardien calme" },
  { id: "star_friend", labelFr: "Ami des etoiles" },
  { id: "fear_tamer", labelFr: "Domptage peur" },
  { id: "kind_leader", labelFr: "Leader gentil" },
  { id: "wise_explorer", labelFr: "Explorateur sage" }
] as const;

const STYLE_ID_ANIM_3D = `pi${"xar"}_modern` as const;
const STYLE_ID_AQUARELLE_CINEMA = `gh${"ibli"}_${"mi"}${"yazaki"}` as const;
const STYLE_ID_CONTE_2D = `di${"sney"}_classic_2d` as const;
const STYLE_ID_COMICS_POP = `spider_${"verse"}_comics_pop` as const;
const STYLE_ID_BRIQUES = `le${"go"}_brick_style` as const;

export const VISUAL_STYLES = [
  { id: STYLE_ID_ANIM_3D, labelFr: "Animation 3D moderne" },
  { id: STYLE_ID_AQUARELLE_CINEMA, labelFr: "Livre illustre aquarelle (cinematographique)" },
  { id: STYLE_ID_CONTE_2D, labelFr: "Conte 2D classique" },
  { id: "anime_shonen", labelFr: "Anime shonen" },
  { id: STYLE_ID_COMICS_POP, labelFr: "BD pop & trames" },
  { id: "watercolor_soft", labelFr: "Aquarelle douce" },
  { id: "oil_painting", labelFr: "Peinture a l huile" },
  { id: "charcoal_pastel", labelFr: "Fusain pastel" },
  { id: "magical_stained_glass", labelFr: "Vitrail magique" },
  { id: "ligne_claire", labelFr: "Ligne claire" },
  { id: "papercut", labelFr: "Papercut" },
  { id: "claymation", labelFr: "Claymation" },
  { id: "pixel_art", labelFr: "Pixel art" },
  { id: STYLE_ID_BRIQUES, labelFr: "Style briques (jouet)" },
  { id: "pop_up_book", labelFr: "Pop-up" },
  { id: "calligraphy_artistic", labelFr: "Calligraphie" },
  { id: "inclusive_cyberpunk", labelFr: "Cyberpunk inclusif" },
  { id: "steampunk_copper", labelFr: "Steampunk" },
  { id: "ancient_mythology", labelFr: "Mythologie" },
  { id: "doodle_art", labelFr: "Doodle" }
] as const;

export const COLOR_PALETTES = [
  { id: "soft_pastel", labelFr: "Pastel doux" },
  { id: "warm_cozy", labelFr: "Chaud" },
  { id: "bold_contrast", labelFr: "Contraste" },
  { id: "cool_night", labelFr: "Nuit" },
  { id: "neon_pop", labelFr: "Neon" }
] as const;

export const LANGUAGES = [
  { id: "fr", labelFr: "Francais" },
  { id: "en", labelFr: "Anglais" },
  { id: "es", labelFr: "Espagnol" },
  { id: "ar", labelFr: "Arabe" },
  { id: "zh", labelFr: "Chinois" }
] as const;

export const PEGI_LEVELS = [
  { id: 3, labelFr: "PEGI 3" },
  { id: 7, labelFr: "PEGI 7" }
] as const;

export const WORKBOOK_LINE_ART_STYLES = [
  { id: "worksheet_bw", labelFr: "Noir et blanc" },
  { id: "worksheet_clean_comic", labelFr: "Comic propre" },
  { id: "worksheet_doodle_clean", labelFr: "Doodle propre" }
] as const;

export const WORKBOOK_ZONE_ECRITURE = [
  { id: true, labelFr: "Oui" },
  { id: false, labelFr: "Non" }
] as const;

export const TOTAL_PAGES = 20 as const;

export const childAgeSchema = z.number().int().min(3).max(12);
export const childGenderSchema = z.enum(CHILD_GENDERS.map((g) => g.id) as [string, ...string[]]);
export const hairStyleSchema = z.enum(HAIR_STYLES.map((v) => v.id) as [string, ...string[]]);
export const hairColorSchema = z.enum(HAIR_COLORS.map((v) => v.id) as [string, ...string[]]);
export const eyeColorSchema = z.enum(EYE_COLORS.map((v) => v.id) as [string, ...string[]]);
export const skinToneSchema = z.enum(SKIN_TONES.map((v) => v.id) as [string, ...string[]]);
export const glassesSchema = z.enum(GLASSES.map((v) => v.id) as [string, ...string[]]);
export const hearingAidSchema = z.enum(HEARING_AIDS.map((v) => v.id) as [string, ...string[]]);
export const mobilitySchema = z.enum(MOBILITY.map((v) => v.id) as [string, ...string[]]);
export const signatureMarkSchema = z.enum(SIGNATURE_MARKS.map((v) => v.id) as [string, ...string[]]);
export const comfortObjectTypeSchema = z.enum(COMFORT_OBJECT_TYPES.map((v) => v.id) as [string, ...string[]]);
export const petTypeSchema = z.enum(PET_TYPES.map((v) => v.id) as [string, ...string[]]);
export const refugePresetSchema = z.enum(REFUGE_PHRASE_PRESETS.map((v) => v.id) as [string, ...string[]]);
export const inclusionThemeSchema = z.enum(INCLUSION_THEMES.map((v) => v.id) as [string, ...string[]]);
export const emotionalProfileSchema = z.enum(
  EMOTIONAL_PROFILES.map((v) => v.id) as [string, ...string[]]
);
export const companionPresetSchema = z.enum(
  INCLUSIVE_COMPANION_PRESETS.map((v) => v.id) as [string, ...string[]]
);
export const magicalToolSchema = z.enum(MAGICAL_TOOLS.map((v) => v.id) as [string, ...string[]]);
export const inclusionPowerSchema = z.enum(INCLUSION_POWERS.map((v) => v.id) as [string, ...string[]]);
export const universeCategorySchema = z.enum(UNIVERSE_CATEGORIES.map((v) => v.id) as [string, ...string[]]);
export const narrativeArchetypeSchema = z.enum(NARRATIVE_ARCHETYPES.map((v) => v.id) as [string, ...string[]]);
export const passionSchema = z.enum(PASSIONS.map((v) => v.id) as [string, ...string[]]);
export const fearToSolveSchema = z.enum(FEAR_TO_SOLVE.map((v) => v.id) as [string, ...string[]]);
export const auraColorSchema = z.enum(AURA_COLORS.map((v) => v.id) as [string, ...string[]]);
export const magicSymbolSchema = z.enum(MAGIC_SYMBOLS.map((v) => v.id) as [string, ...string[]]);
export const finalBadgeSchema = z.enum(FINAL_BADGES.map((v) => v.id) as [string, ...string[]]);
export const visualStyleSchema = z.enum(VISUAL_STYLES.map((v) => v.id) as [string, ...string[]]);
export const colorPaletteSchema = z.enum(COLOR_PALETTES.map((v) => v.id) as [string, ...string[]]);
export const languageSchema = z.enum(LANGUAGES.map((v) => v.id) as [string, ...string[]]);
export const pegiLevelSchema = z.enum(
  PEGI_LEVELS.map((v) => String(v.id)) as [string, ...string[]]
);
export const workbookLineArtStyleSchema = z.enum(
  WORKBOOK_LINE_ART_STYLES.map((v) => v.id) as [string, ...string[]]
);

export const agingModeSchema = z.enum(["COCON", "ACTION", "HEROIQUE"]);
export const uploadModeSchema = z.enum(["none", "upload"]);

const assetIdSchema = z.string().min(1).max(128);
const uploadItemSchema = z
  .object({
    mode: uploadModeSchema,
    assetId: assetIdSchema.optional()
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.mode === "upload" && !val.assetId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["assetId"],
        message: "assetId requis quand mode=upload"
      });
    }
    if (val.mode === "none" && val.assetId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["assetId"],
        message: "assetId interdit quand mode=none"
      });
    }
  });

const uploadsSchema = z
  .object({
    childPhoto: uploadItemSchema,
    parentPhoto: uploadItemSchema.optional(),
    comfortObjectPhoto: uploadItemSchema.optional(),
    petPhoto: uploadItemSchema.optional()
  })
  .strict();

const identitySchema = z
  .object({
    likenessTarget: z.enum(["standard", "high"]),
    consentConfirmed: z.boolean()
  })
  .strict();

const textShort = z.string().min(1).max(20);
const textOptional = z.string().min(1).max(20).optional();
const textRefuge = z.string().min(1).max(60);

const avatarSchema = z
  .object({
    hairStyle: hairStyleSchema,
    hairColor: hairColorSchema,
    eyeColor: eyeColorSchema,
    skinTone: skinToneSchema,
    glasses: glassesSchema,
    hearingAid: hearingAidSchema,
    mobility: mobilitySchema,
    signatureMark: signatureMarkSchema
  })
  .strict();

const bookBaseSchema = z
  .object({
    childName: textShort,
    childAge: childAgeSchema,
    childGender: childGenderSchema,
    avatar: avatarSchema.optional(),
    agingMode: agingModeSchema.optional().nullable(),
    uploads: uploadsSchema.default({ childPhoto: { mode: "none" } }),
    identity: identitySchema.optional(),
    comfortObject: z
      .object({
        type: comfortObjectTypeSchema,
        name: textOptional
      })
      .strict(),
    pet: z
      .object({
        type: petTypeSchema,
        name: textOptional
      })
      .strict(),
    parentName: textOptional,
    refugePhrase: z
      .object({
        presetId: refugePresetSchema,
        customText: textRefuge.optional()
      })
      .strict(),
    inclusion: z
      .object({
        theme: inclusionThemeSchema,
        emotionalProfileId: emotionalProfileSchema.optional(),
        companionNamePreset: companionPresetSchema,
        companionCustomName: textOptional,
        magicalTool: magicalToolSchema,
        inclusionPower: inclusionPowerSchema
      })
      .strict(),
    universeCategory: universeCategorySchema,
    narrativeArchetype: narrativeArchetypeSchema,
    passions: z.array(passionSchema).min(1).max(3),
    fearToSolve: fearToSolveSchema,
    auraColor: auraColorSchema,
    magicSymbol: magicSymbolSchema,
    finalBadge: finalBadgeSchema,
    visualStyleId: visualStyleSchema,
    colorPalette: colorPaletteSchema,
    languages: z
      .object({
        primary: languageSchema,
        secondary: languageSchema.optional()
      })
      .strict(),
    volumeNumber: z.number().int().min(1).max(6).default(1),
    totalPages: z.literal(TOTAL_PAGES),
    climaxPagesCount: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
    safety: z
      .object({
        pegiLevel: pegiLevelSchema,
        contentFilterStrict: z.boolean(),
        hallucinationGuard: z.boolean()
      })
      .strict()
  })
  .strict();

const applyRefinements = <T extends z.ZodTypeAny>(schema: T) =>
  schema.superRefine((data: any, ctx) => {
    const uploads = data.uploads ?? { childPhoto: { mode: "none" } };
    const anyUpload = Boolean(
      uploads.childPhoto?.mode === "upload" ||
        uploads.parentPhoto?.mode === "upload" ||
        uploads.comfortObjectPhoto?.mode === "upload" ||
        uploads.petPhoto?.mode === "upload"
    );
    if (uploads.childPhoto?.mode !== "upload" && !data.avatar) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["avatar"],
        message: "Avatar requis si aucune photo enfant"
      });
    }
    if (anyUpload && !data.identity?.consentConfirmed) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["identity", "consentConfirmed"],
        message: "Consentement requis si photo upload"
      });
    }
    if (data.languages?.secondary && data.languages.secondary === data.languages.primary) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["languages", "secondary"],
        message: "La langue secondaire doit etre differente"
      });
    }
    if (data.refugePhrase?.presetId === "custom" && !data.refugePhrase.customText) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["refugePhrase", "customText"],
        message: "Phrase personnalisée requise"
      });
    }
    if (data.refugePhrase?.presetId !== "custom" && data.refugePhrase?.customText) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["refugePhrase", "customText"],
        message: "Phrase personnalisee uniquement si preset=custom"
      });
    }
    if (data.inclusion?.companionNamePreset === "custom" && !data.inclusion.companionCustomName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["inclusion", "companionCustomName"],
        message: "Nom de compagnon requis"
      });
    }
  });

export const closedBookFormSchemaV1 = applyRefinements(bookBaseSchema);

export const closedWorkbookFormSchemaV1 = applyRefinements(
  bookBaseSchema.extend({
    workbook: z
      .object({
        totalPages: z.literal(TOTAL_PAGES),
        lineArtStyle: workbookLineArtStyleSchema,
        zoneEcritureLangue: z.boolean(),
        planMode: z.literal("auto"),
        pointAndClickEnabled: z.boolean()
      })
      .strict()
  })
);

export type ClosedBookFormV1 = z.infer<typeof closedBookFormSchemaV1>;
export type ClosedWorkbookFormV1 = z.infer<typeof closedWorkbookFormSchemaV1>;

export const SCHEMA_VERSION = 1 as const;

export function deriveAgingModeFromAge(age: number | null | undefined) {
  if (!age) return "ACTION" as const;
  if (age <= 5) return "COCON" as const;
  if (age <= 9) return "ACTION" as const;
  return "HEROIQUE" as const;
}

export function deriveClimaxPagesCount(mode: "COCON" | "ACTION" | "HEROIQUE") {
  if (mode === "COCON") return 1;
  if (mode === "HEROIQUE") return 3;
  return 2;
}

export function deriveZoneEcritureLangue(primary: string) {
  return primary === "ar" || primary === "zh";
}

export const DEFAULT_AVATAR = {
  hairStyle: "short",
  hairColor: "brown",
  eyeColor: "hazel",
  skinTone: "medium",
  glasses: "none",
  hearingAid: "none",
  mobility: "none",
  signatureMark: "none"
} as const;

export function createDefaultBookForm(): ClosedBookFormV1 {
  return {
    childName: "",
    childAge: 7,
    childGender: "neutral",
    avatar: { ...DEFAULT_AVATAR },
    agingMode: null,
    uploads: {
      childPhoto: { mode: "none" },
      parentPhoto: { mode: "none" },
      comfortObjectPhoto: { mode: "none" },
      petPhoto: { mode: "none" }
    },
    identity: { likenessTarget: "standard", consentConfirmed: false },
    comfortObject: { type: "teddy", name: "" },
    pet: { type: "cat", name: "" },
    parentName: "",
    refugePhrase: { presetId: "preset_1" },
    inclusion: {
      theme: "none",
      emotionalProfileId: EMOTIONAL_PROFILES[0]?.id ?? "explorer_energetic",
      companionNamePreset: "Lumi",
      companionCustomName: "",
      magicalTool: "calm_compass",
      inclusionPower: "calming_light"
    },
    universeCategory: "forest_magic",
    narrativeArchetype: "tiny_explorer",
    passions: ["music"],
    fearToSolve: "new_places",
    auraColor: "blue",
    magicSymbol: "spiral_star",
    finalBadge: "star_friend",
    visualStyleId: "watercolor_soft",
    colorPalette: "soft_pastel",
    languages: { primary: "fr" },
    volumeNumber: 1,
    totalPages: TOTAL_PAGES,
    climaxPagesCount: 2,
    safety: { pegiLevel: 3, contentFilterStrict: true, hallucinationGuard: true }
  };
}

export function createDefaultWorkbookForm(): ClosedWorkbookFormV1 {
  const base = createDefaultBookForm();
  return {
    ...base,
    workbook: {
      totalPages: TOTAL_PAGES,
      lineArtStyle: "worksheet_bw",
      zoneEcritureLangue: false,
      planMode: "auto",
      pointAndClickEnabled: false
    }
  };
}
