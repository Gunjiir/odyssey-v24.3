import { getUniverseSymbolField } from "./symbols/universeSymbols.js";

export type ArchetypeFamily = "EXPLORER" | "GUARDIAN" | "CREATOR" | "OBSERVER";

export type UniverseCohesionProfile = {
  universeId: string;
  sensoryCues: string[];
  obstacleCues: string[];
  directionCues: string[];
  recurringObject: string;
  integrityRule: string;
};

export type ArchetypeBehaviorProfile = {
  archetypeId: string;
  family: ArchetypeFamily;
  fearApproach: string;
  decisionTone: string;
  microActions: string[];
  failureAction: string;
  decisionAction: string;
  climaxAction: string;
  integrityRule: string;
};

type LocalizedArchetypeRule = {
  fearApproach: string;
  decisionTone: string;
  microActions: string[];
  failureAction: string;
  decisionAction: string;
  climaxAction: string;
  integrityRule: string;
};

type ArchetypeRule = {
  family: ArchetypeFamily;
  ids: string[];
  fr: LocalizedArchetypeRule;
  en: LocalizedArchetypeRule;
};

const ARCHETYPE_RULES: ArchetypeRule[] = [
  {
    family: "EXPLORER",
    ids: ["tiny_explorer", "pathfinder", "star_navigator", "mystery_detective", "puzzle_solver"],
    fr: {
      fearApproach: "approche la peur par curiosite concrete",
      decisionTone: "decide en avancant physiquement, meme d'un seul pas",
      microActions: [
        "avance d'un pas",
        "franchit le seuil",
        "s'approche lentement",
        "ouvre un passage",
        "contourne l'obstacle"
      ],
      failureAction: "hesite au bord du passage puis tente un petit pas",
      decisionAction: "choisit d'avancer et pose un pied ferme",
      climaxAction: "continue d'avancer sous pression",
      integrityRule: "Si le personnage n'avance pas physiquement au moins une fois, l'archetype est invalide."
    },
    en: {
      fearApproach: "approaches fear through concrete curiosity",
      decisionTone: "decides by moving forward physically, even one step",
      microActions: [
        "takes one step forward",
        "crosses the threshold",
        "moves closer slowly",
        "opens a passage",
        "goes around the obstacle"
      ],
      failureAction: "pauses at the edge and attempts a small step",
      decisionAction: "chooses to move forward with one steady step",
      climaxAction: "keeps moving under pressure",
      integrityRule: "If the protagonist never moves forward physically, archetype integrity fails."
    }
  },
  {
    family: "GUARDIAN",
    ids: [
      "guardian_of_light",
      "calm_guardian",
      "gentle_knight",
      "light_carrier",
      "bridge_maker",
      "world_helper",
      "friend_of_beasts"
    ],
    fr: {
      fearApproach: "approche la peur par protection et responsabilite",
      decisionTone: "decide en securisant l'espace avant d'agir",
      microActions: [
        "se place en protection",
        "assure un appui stable",
        "ferme une breche",
        "stabilise la route",
        "protege sans brusquer"
      ],
      failureAction: "tente de proteger trop vite puis perd l'equilibre",
      decisionAction: "reprend souffle, stabilise, puis protege en mouvement",
      climaxAction: "maintient la protection sans se figer",
      integrityRule: "Sans geste de protection concret, l'archetype est invalide."
    },
    en: {
      fearApproach: "approaches fear through responsibility and protection",
      decisionTone: "decides by securing the scene before acting",
      microActions: [
        "positions as a shield",
        "sets a stable foothold",
        "closes a gap",
        "stabilizes the route",
        "protects without force"
      ],
      failureAction: "tries to protect too fast and loses balance",
      decisionAction: "takes a breath, stabilizes, then protects in motion",
      climaxAction: "holds protection without freezing",
      integrityRule: "Without a concrete protective move, archetype integrity fails."
    }
  },
  {
    family: "CREATOR",
    ids: [
      "story_weaver",
      "sky_builder",
      "clockwork_tinkerer",
      "emotion_alchemist",
      "doudou_summoner",
      "storm_tamer"
    ],
    fr: {
      fearApproach: "approche la peur en transformant le decor",
      decisionTone: "decide en modifiant l'environnement de facon utile",
      microActions: [
        "recompose l'espace",
        "ajuste un objet",
        "transforme l'obstacle en outil",
        "trace une nouvelle forme",
        "reordonne les elements"
      ],
      failureAction: "essaie une solution imparfaite qui ne tient pas",
      decisionAction: "ajuste sa methode et transforme le terrain avec precision",
      climaxAction: "transforme sous pression sans magie instantanee",
      integrityRule: "Sans transformation concrete du decor, l'archetype est invalide."
    },
    en: {
      fearApproach: "approaches fear by reshaping the environment",
      decisionTone: "decides by making useful changes to the scene",
      microActions: [
        "recomposes the space",
        "adjusts one object",
        "turns the obstacle into a tool",
        "draws a new pattern",
        "reorders the elements"
      ],
      failureAction: "tries an imperfect fix that does not hold",
      decisionAction: "adjusts method and reshapes the terrain with precision",
      climaxAction: "reshapes under pressure without instant magic",
      integrityRule: "Without a concrete environment change, archetype integrity fails."
    }
  },
  {
    family: "OBSERVER",
    ids: [
      "dream_keeper",
      "forest_listener",
      "memory_keeper",
      "shadow_befriender",
      "ocean_whisperer",
      "brave_healer"
    ],
    fr: {
      fearApproach: "approche la peur en observant avant d'agir",
      decisionTone: "decide apres une pause claire puis re-entre dans l'action",
      microActions: [
        "s'arrete pour observer",
        "ecoute le rythme du lieu",
        "reprend son souffle",
        "reevalue la trajectoire",
        "revient dans l'action"
      ],
      failureAction: "reste trop longtemps en retrait et rate une premiere occasion",
      decisionAction: "observe, choisit un angle, puis revient avec un geste net",
      climaxAction: "garde l'attention fine sous pression",
      integrityRule: "Sans phase d'observation visible avant action, l'archetype est invalide."
    },
    en: {
      fearApproach: "approaches fear by pausing and observing first",
      decisionTone: "decides after a clear pause, then re-enters action",
      microActions: [
        "pauses to observe",
        "listens to the place",
        "takes a measured breath",
        "re-evaluates the route",
        "steps back in"
      ],
      failureAction: "waits too long and misses a first opening",
      decisionAction: "observes, picks an angle, then re-enters with one clear move",
      climaxAction: "keeps fine attention under pressure",
      integrityRule: "Without visible pause-before-action, archetype integrity fails."
    }
  }
];

const EXTRA_UNIVERSE_CUES_FR: Record<string, string[]> = {
  FOREST: ["ecorce", "humus", "sous-bois", "feuillage", "flaque de mousse", "craquement"],
  OCEAN: ["embruns", "coque", "marche humide", "ecume", "grondement sourd", "sel sur la peau"],
  SPACE: ["panneau", "hublot", "cabine", "vibrations", "halo froid", "silence orbital"],
  CITY: ["pave mouille", "neon", "passage pieton", "rumeur", "vitrine", "tram"],
  CASTLE: ["pierre froide", "torche", "rampe", "voute", "cour interieure", "clef lourde"],
  DESERT: ["dune", "grain de sable", "toile d'ombre", "air sec", "horizon blanc", "rafale chaude"],
  FALLBACK: ["terrain", "lumiere", "souffle", "passage", "repere", "matiere"]
};

const EXTRA_UNIVERSE_CUES_EN: Record<string, string[]> = {
  FOREST: ["bark", "underbrush", "moss", "leaf litter", "branch crack", "filtered shade"],
  OCEAN: ["salt spray", "wet deck", "foam", "hull", "cold tide", "low swell"],
  SPACE: ["hatch", "viewport", "metal panel", "hull vibration", "cold halo", "orbital silence"],
  CITY: ["wet pavement", "neon glow", "crosswalk", "tramline", "store window", "street hum"],
  CASTLE: ["stone wall", "torch", "vaulted hall", "iron key", "narrow stair", "cold corridor"],
  DESERT: ["dune ridge", "dry wind", "sand grain", "heat haze", "shade cloth", "stone line"],
  FALLBACK: ["terrain", "light", "air", "path", "landmark", "texture"]
};

function normalizeLocale(locale: string | null | undefined): "fr" | "en" {
  return String(locale ?? "fr").toLowerCase().startsWith("fr") ? "fr" : "en";
}

function normalizeArchetype(archetypeId: string | null | undefined): string {
  return String(archetypeId ?? "").trim().toLowerCase();
}

function normalizeUniverse(universeId: string | null | undefined): string {
  const raw = String(universeId ?? "").trim().toUpperCase();
  return raw || "FALLBACK";
}

function normalizeCue(cue: string): string {
  return String(cue ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function uniqueStrings(values: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const cue = String(value ?? "").trim();
    if (!cue) continue;
    const key = cue.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cue);
  }
  return out;
}

function ruleForArchetype(archetypeId: string | null | undefined): ArchetypeRule {
  const normalized = normalizeArchetype(archetypeId);
  return ARCHETYPE_RULES.find((rule) => rule.ids.includes(normalized)) ?? ARCHETYPE_RULES[0];
}

export function getArchetypeBehaviorProfile(params: {
  archetypeId: string | null | undefined;
  locale: string | null | undefined;
}): ArchetypeBehaviorProfile {
  const rule = ruleForArchetype(params.archetypeId);
  const locale = normalizeLocale(params.locale);
  const resolved = locale === "fr" ? rule.fr : rule.en;
  return {
    archetypeId: normalizeArchetype(params.archetypeId) || "tiny_explorer",
    family: rule.family,
    fearApproach: resolved.fearApproach,
    decisionTone: resolved.decisionTone,
    microActions: resolved.microActions,
    failureAction: resolved.failureAction,
    decisionAction: resolved.decisionAction,
    climaxAction: resolved.climaxAction,
    integrityRule: resolved.integrityRule
  };
}

export function getUniverseCohesionProfile(params: {
  universeId: string | null | undefined;
  locale: string | null | undefined;
}): UniverseCohesionProfile {
  const universeId = normalizeUniverse(params.universeId);
  const locale = normalizeLocale(params.locale);
  const field = getUniverseSymbolField(universeId, locale);
  const extrasMap = locale === "fr" ? EXTRA_UNIVERSE_CUES_FR : EXTRA_UNIVERSE_CUES_EN;
  const extras = extrasMap[universeId] ?? extrasMap.FALLBACK;
  const sensoryCues = uniqueStrings([...field.obstacle, ...field.direction, ...extras]);
  const recurringObject = field.direction[0] ?? extras[0] ?? "repere";
  const integrityRule =
    locale === "fr"
      ? "Si l'histoire peut etre deplacee dans un autre univers sans changer les obstacles, elle est invalide."
      : "If the story can be moved to another universe unchanged, universe integrity fails.";
  return {
    universeId,
    sensoryCues,
    obstacleCues: uniqueStrings(field.obstacle),
    directionCues: uniqueStrings(field.direction),
    recurringObject,
    integrityRule
  };
}

export function findUniverseCueMatches(text: string, profile: UniverseCohesionProfile): string[] {
  const normalized = normalizeCue(text);
  const matches: string[] = [];
  for (const cue of profile.sensoryCues) {
    const token = normalizeCue(cue);
    if (!token) continue;
    if (normalized.includes(token)) {
      matches.push(cue);
    }
  }
  return uniqueStrings(matches);
}

export function findArchetypeActionMatches(text: string, profile: ArchetypeBehaviorProfile): string[] {
  const normalized = normalizeCue(text);
  const candidates = [
    ...profile.microActions,
    profile.failureAction,
    profile.decisionAction,
    profile.climaxAction
  ];
  if (profile.family === "EXPLORER") {
    candidates.push(
      "avance",
      "avance plus loin",
      "fait un pas en avant",
      "fait un pas de plus",
      "se rapproche",
      "remonte le courant",
      "nage contre le courant",
      "nagent contre le courant",
      "continue plus loin",
      "poursuit sa route"
    );
  }
  const matches: string[] = [];
  for (const candidate of candidates) {
    const token = normalizeCue(candidate);
    if (!token) continue;
    if (normalized.includes(token)) {
      matches.push(candidate);
    }
  }
  return uniqueStrings(matches);
}
