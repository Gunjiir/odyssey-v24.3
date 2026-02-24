import { type UniverseId, UNIVERSE_IDS } from "../../catalogs/universe.js";

export type SymbolField = {
  obstacle: string[];
  direction: string[];
  forbidden?: string[];
};

function normalizeUniverseId(universeId: string | null | undefined): string {
  const raw = String(universeId ?? "").trim().toUpperCase();
  if (raw && (UNIVERSE_IDS as readonly string[]).includes(raw)) return raw;
  return "FALLBACK";
}

function normalizeLocale(locale: string | null | undefined): string {
  const raw = String(locale ?? "fr").trim().toLowerCase();
  if (raw.startsWith("en")) return "en";
  if (raw.startsWith("de")) return "de";
  if (raw.startsWith("es")) return "es";
  return "fr";
}

const FIELDS_FR: Record<string, SymbolField> = {
  FOREST: {
    obstacle: [
      "ombre sous les arbres",
      "brume",
      "racines",
      "ronces",
      "silence epais"
    ],
    direction: [
      "clairiere",
      "lumiere filtree",
      "sentier",
      "mousse lumineuse",
      "chant lointain"
    ]
  },
  OCEAN: {
    obstacle: ["profondeur", "courant", "brouillard sale", "vague sombre", "eau froide"],
    direction: ["phare", "surface", "souffle", "eclat sur l'eau", "rivage"]
  },
  SPACE: {
    obstacle: ["vide", "froid", "silence", "gravite", "ombre des astres"],
    direction: ["etoile lointaine", "orbite", "lueur", "constellation", "horizon noir-bleu"]
  },
  CASTLE: {
    obstacle: ["couloir", "porte close", "echo", "ombre des tours", "froid de pierre"],
    direction: ["clef", "flamme", "fenetre haute", "escalier", "lueur de torche"]
  },
  DINOSAUR: {
    obstacle: ["brume ancienne", "empreintes profondes", "roche instable", "grondement lointain"],
    direction: ["passage de fougeres", "clartes d'aube", "creux de pierre", "rive calme"]
  },
  ROBOTS: {
    obstacle: ["signal brouille", "metal froid", "couloir magnetique", "grincement sec"],
    direction: ["balise douce", "route lumineuse", "point de charge", "cadence stable"]
  },
  DRAGONS: {
    obstacle: ["souffle de cendre", "falaise sombre", "nuage bas", "caverne etroite"],
    direction: ["braise claire", "passage aerien", "creux du nid", "ligne de vent"]
  },
  FARM: {
    obstacle: ["boue epaisse", "pluie basse", "barriere bloquee", "vent de grange"],
    direction: ["lanterne de grange", "sentier sec", "paille chaude", "chant du coq"]
  },
  CITY: {
    obstacle: ["rumeur de rue", "carrefour serre", "neon fatigue", "mur de pluie"],
    direction: ["fenetre eclairee", "passage pieton", "vitrine claire", "platanes alignes"]
  },
  MOUNTAINS: {
    obstacle: ["brouillard de crete", "pente raide", "vent coupe", "eboulis"],
    direction: ["cairn", "corde fixe", "replat clair", "lumiere de sommet"]
  },
  JUNGLE: {
    obstacle: ["lianes serrees", "humidite lourde", "ombre verte", "bruit masque"],
    direction: ["trouee de canopee", "rive claire", "fleur-guide", "sentier battu"]
  },
  DESERT: {
    obstacle: ["chaleur fixe", "mirage", "poussiere levee", "dune aveugle"],
    direction: ["etoffe d'ombre", "source fine", "ligne de pierre", "vent regulier"]
  },
  PIRATES: {
    obstacle: ["mer courte", "bois qui craque", "brouillard du large", "cordage tendu"],
    direction: ["fanal", "cap visible", "etoile de quart", "havre discret"]
  },
  FAIRYTALE: {
    obstacle: ["haie fermee", "silence de clair-obscur", "ruelle tordue", "horloge lente"],
    direction: ["ruban clair", "porte ajouree", "lueur de fenetre", "chemin dore"]
  },
  CIRCUS: {
    obstacle: ["toile qui bat", "ombre de gradins", "corde haute", "brouhaha"],
    direction: ["spot doux", "piste centrale", "ruban de securite", "battement regulier"]
  },
  MUSIC: {
    obstacle: ["accord suspendu", "echo serre", "silence tendu", "tempo casse"],
    direction: ["note tenue", "mesure claire", "souffle de flute", "cadence stable"]
  },
  SPORT: {
    obstacle: ["ligne bloquee", "rythme coupe", "terrain glissant", "pression du score"],
    direction: ["repere de ligne", "rebond juste", "souffle cadence", "point d'appui"]
  },
  SCIENCE_LAB: {
    obstacle: ["verre embue", "equation opaque", "alarme douce", "circuit bloque"],
    direction: ["voyant vert", "schema net", "trace lumineuse", "borne de mesure"]
  },
  MAGIC_SCHOOL: {
    obstacle: ["escalier mobile", "salle muette", "porte scellee", "ombre de couloir"],
    direction: ["rune claire", "lampe de pupitre", "parchemin ouvert", "passage lateral"]
  },
  FAMILY_HOME: {
    obstacle: ["couloir sombre", "silence de porte", "coin froid", "escalier long"],
    direction: ["lampe du salon", "voix familiere", "cadre rassurant", "tapis du palier"]
  },
  FALLBACK: {
    obstacle: ["ombre", "silence dense", "seuil ferme", "chemin brouille"],
    direction: ["repere doux", "lueur", "chemin ouvert", "point d'appui"]
  }
};

const FIELDS_EN: Record<string, SymbolField> = {
  FOREST: {
    obstacle: ["understory shadow", "mist", "roots", "brambles", "heavy hush"],
    direction: ["clearing", "filtered light", "trail", "soft moss glow", "distant birdsong"]
  },
  OCEAN: {
    obstacle: ["deep water", "current", "salt fog", "dark swell", "cold water"],
    direction: ["lighthouse", "surface line", "steady breath", "glint on water", "shore"]
  },
  SPACE: {
    obstacle: ["void", "cold drift", "silent dark", "pull of gravity", "star shade"],
    direction: ["far star", "orbit line", "soft glow", "constellation", "midnight horizon"]
  },
  CASTLE: {
    obstacle: ["stone corridor", "locked door", "echo", "tower shadow", "cold wall"],
    direction: ["key", "torch flame", "high window", "stairway", "lantern glow"]
  },
  FALLBACK: {
    obstacle: ["shadowed threshold", "quiet pressure", "narrow turn", "thick air"],
    direction: ["small beacon", "clear path", "warm light", "steady landmark"]
  }
};

const FIELDS_DE: Record<string, SymbolField> = {
  FOREST: {
    obstacle: ["waldschatten", "nebel", "wurzeln", "dornen", "dichte stille"],
    direction: ["lichtung", "gefiltertes licht", "pfad", "leuchtendes moos", "ferner gesang"]
  },
  OCEAN: {
    obstacle: ["tiefe", "stromung", "salznebel", "dunkle welle", "kaltes wasser"],
    direction: ["leuchtturm", "oberflaeche", "ruhiger atem", "licht auf dem wasser", "ufer"]
  },
  SPACE: {
    obstacle: ["leere", "kaelte", "stille", "gravitation", "schatten der sterne"],
    direction: ["ferner stern", "umlaufbahn", "schimmer", "sternbild", "horizont"]
  },
  CASTLE: {
    obstacle: ["gang", "verschlossene tuer", "echo", "turmschatten", "steinkaelte"],
    direction: ["schluessel", "flamme", "hohes fenster", "treppe", "fackellicht"]
  },
  FALLBACK: {
    obstacle: ["schatten", "stille", "enger weg", "schwere luft"],
    direction: ["leiser wegweiser", "lichtpunkt", "offener weg", "halt"]
  }
};

const FIELDS_ES: Record<string, SymbolField> = {
  FOREST: {
    obstacle: ["sombra del bosque", "niebla", "raices", "zarzas", "silencio espeso"],
    direction: ["claro", "luz filtrada", "sendero", "musgo de luz", "canto lejano"]
  },
  OCEAN: {
    obstacle: ["profundidad", "corriente", "bruma salada", "ola oscura", "agua fria"],
    direction: ["faro", "superficie", "aliento", "brillo en el agua", "orilla"]
  },
  SPACE: {
    obstacle: ["vacio", "frio", "silencio", "gravedad", "sombra de astros"],
    direction: ["estrella lejana", "orbita", "destello", "constelacion", "horizonte"]
  },
  CASTLE: {
    obstacle: ["pasillo", "puerta cerrada", "eco", "sombra de torres", "piedra fria"],
    direction: ["llave", "llama", "ventana alta", "escalera", "luz de antorcha"]
  },
  FALLBACK: {
    obstacle: ["sombra", "silencio denso", "umbral cerrado", "camino borroso"],
    direction: ["guia suave", "luz", "camino abierto", "punto de apoyo"]
  }
};

function getLocaleMap(locale: string): Record<string, SymbolField> {
  if (locale === "en") return FIELDS_EN;
  if (locale === "de") return FIELDS_DE;
  if (locale === "es") return FIELDS_ES;
  return FIELDS_FR;
}

function fieldForUniverse(
  map: Record<string, SymbolField>,
  universeId: string
): SymbolField {
  const match = map[universeId];
  if (match) return match;
  return map.FALLBACK ?? FIELDS_FR.FALLBACK;
}

export function getUniverseSymbolField(
  universeId: UniverseId | string | null | undefined,
  locale: string | null | undefined
): SymbolField {
  const safeUniverse = normalizeUniverseId(universeId);
  const safeLocale = normalizeLocale(locale);
  const localeMap = getLocaleMap(safeLocale);
  return fieldForUniverse(localeMap, safeUniverse);
}

