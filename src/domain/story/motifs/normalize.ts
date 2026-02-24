import { FEAR_TO_SOLVE, PASSIONS } from "../../catalogs/story.js";

export type FearMotif = {
  label: string;
  triggers: [string, string];
  innerThoughtTemplates: [string, string];
  microActions: [string, string, string];
  avoidPhrases: string[];
};

export type PassionMotif = {
  id: string;
  label: string;
  objects: [string, string];
  microActions: [string, string];
  metaphors: [string, string];
  utilityMoments: {
    calmUse: { spreadIndexHint?: number; note: string };
    intenseUse: { spreadIndexHint?: number; note: string };
  };
};

export type AnchorKind = "animal" | "doudou" | "object";

export type AnchorMotif = {
  parentDisplayName: string | null;
  refugePhrase: string | null;
  anchorName: string | null;
  anchorKind: AnchorKind | null;
  anchorVoiceLines: string[];
  voiceStyle: "ITALIC_MARKERS";
};

export const PARENT_DISPLAY_NAME_MAX = 32;
export const REFUGE_PHRASE_MAX = 120;
export const ANCHOR_NAME_MAX = 24;
const VOICE_LINE_WORD_MAX = 8;

function normalizeLocale(value: string | null | undefined): string {
  const locale = String(value ?? "fr").trim().toLowerCase();
  return locale.length ? locale : "fr";
}

function collapseWhitespace(value: string): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
}

function sanitizeName(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const compact = collapseWhitespace(value);
  if (!compact) return null;
  const cleaned = compact.replace(/[^\p{L}\p{N}\s'()-]/gu, "");
  if (!cleaned) return null;
  const sliced = cleaned.slice(0, maxLen).trim();
  return sliced.length ? sliced : null;
}

function sanitizePhrase(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const compact = collapseWhitespace(value);
  if (!compact) return null;
  const cleaned = compact.replace(/[^\p{L}\p{N}\s'".,;:!?()-]/gu, "");
  if (!cleaned) return null;
  const sliced = cleaned.slice(0, maxLen).trim();
  return sliced.length ? sliced : null;
}

function toLabel(value: string | null | undefined, fallback: string): string {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  return raw
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCase(value: string): string {
  return value
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function fearLabel(id: string, locale: string): string {
  const ref = FEAR_TO_SOLVE.find((item) => item.id === id);
  if (locale.startsWith("fr") && ref?.labelFr) return ref.labelFr;
  return titleCase(toLabel(id, "unknown challenge"));
}

function passionLabel(id: string, locale: string): string {
  const ref = PASSIONS.find((item) => item.id === id);
  if (locale.startsWith("fr") && ref?.labelFr) return ref.labelFr;
  return titleCase(toLabel(id, "creative spark"));
}

const FEAR_MOTIF_MAP: Record<
  string,
  {
    triggers: [string, string];
    thoughts: [string, string];
    actions: [string, string, string];
  }
> = {
  darkness: {
    triggers: ["the hallway loses its light", "a corner looks deeper than before"],
    thoughts: ["I want to move, but my chest tightens.", "My steps are small, but they still count."],
    actions: ["count three breaths", "touch the central symbol", "name one thing that glows"]
  },
  separation: {
    triggers: ["the group moves ahead", "the room feels suddenly empty"],
    thoughts: ["I can keep going even when I miss them.", "I am not ready, but I can try once."],
    actions: ["hold the comfort object", "look for a familiar sound", "call a steady plan out loud"]
  },
  new_places: {
    triggers: ["the map changes unexpectedly", "strange paths branch out"],
    thoughts: ["I do not know this place yet.", "I can test one step before the next."],
    actions: ["trace one landmark", "pick a clear direction", "name the next small step"]
  }
};

const PASSION_MOTIF_MAP: Record<
  string,
  {
    objects: [string, string];
    actions: [string, string];
    metaphors: [string, string];
    calmHint: number;
    intenseHint: number;
  }
> = {
  space: {
    objects: ["a folded star map", "a brass pocket telescope"],
    actions: ["align two bright points", "navigate by a patient constellation"],
    metaphors: ["courage like an orbit that holds", "a decision like a new dawn line"],
    calmHint: 4,
    intenseHint: 9
  },
  music: {
    objects: ["a humming tuning fork", "a ribboned songbook"],
    actions: ["follow a steady rhythm", "mark the pace with a quiet tap"],
    metaphors: ["breath like a low drum", "choice like a clear note in mist"],
    calmHint: 3,
    intenseHint: 8
  },
  nature: {
    objects: ["a leaf compass", "a pocket of pine seeds"],
    actions: ["match steps to wind direction", "read bark and moss for orientation"],
    metaphors: ["patience like roots in deep soil", "resolve like sap rising at dawn"],
    calmHint: 5,
    intenseHint: 10
  }
};

function fallbackFear(locale: string, label: string): FearMotif {
  if (locale.startsWith("fr")) {
    return {
      label,
      triggers: ["un passage devient plus silencieux", "un detail familier parait soudain etranger"],
      innerThoughtTemplates: ["Je veux avancer, mais je ralentis.", "Une petite action suffit pour continuer."],
      microActions: ["poser les deux pieds au sol", "respirer en comptant jusqu'a trois", "decrire un point fixe autour de soi"],
      avoidPhrases: ["tout ira bien", "n'aie pas peur", "ne t'inquiete pas"]
    };
  }
  return {
    label,
    triggers: ["a familiar place suddenly feels uncertain", "the path looks narrower than expected"],
    innerThoughtTemplates: ["I want to move, but I hesitate.", "One small action is enough to continue."],
    microActions: ["plant both feet", "count three calm breaths", "name one stable detail nearby"],
    avoidPhrases: ["everything will be fine", "don't worry", "it is all okay now"]
  };
}

export function normalizeFear(
  fearInput: string | null | undefined,
  locale: string | null | undefined
): FearMotif {
  const lang = normalizeLocale(locale);
  const id = String(fearInput ?? "").trim().toLowerCase();
  const label = fearLabel(id, lang);
  const mapped = FEAR_MOTIF_MAP[id];
  const fallback = fallbackFear(lang, label);
  if (!mapped) return fallback;
  return {
    label,
    triggers: mapped.triggers,
    innerThoughtTemplates: mapped.thoughts,
    microActions: mapped.actions,
    avoidPhrases: fallback.avoidPhrases
  };
}

function fallbackPassion(id: string, locale: string): PassionMotif {
  const label = passionLabel(id, locale);
  if (locale.startsWith("fr")) {
    return {
      id,
      label,
      objects: ["un petit objet fetiche", "un accessoire de poche"],
      microActions: ["utiliser un geste appris", "transformer une idee en action simple"],
      metaphors: ["comme une braise qui tient", "comme un fil qui guide sans bruit"],
      utilityMoments: {
        calmUse: { spreadIndexHint: 4, note: "introduire l'objet sans explication lourde" },
        intenseUse: { spreadIndexHint: 9, note: "faire de la passion un levier concret de progression" }
      }
    };
  }
  return {
    id,
    label,
    objects: ["a pocket keepsake", "a familiar small tool"],
    microActions: ["use one learned gesture", "turn one idea into a concrete move"],
    metaphors: ["like an ember that keeps holding", "like a guiding thread in low light"],
    utilityMoments: {
      calmUse: { spreadIndexHint: 4, note: "introduce the object naturally" },
      intenseUse: { spreadIndexHint: 9, note: "turn passion into useful action under pressure" }
    }
  };
}

function normalizePassionIds(
  passionsInput:
    | Array<string | null | undefined>
    | { p1?: string | null | undefined; p2?: string | null | undefined; p3?: string | null | undefined }
): string[] {
  const values = Array.isArray(passionsInput)
    ? passionsInput
    : [passionsInput?.p1, passionsInput?.p2, passionsInput?.p3];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const id = String(value ?? "").trim().toLowerCase();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
    if (unique.length >= 3) break;
  }
  return unique;
}

export function normalizePassions(
  passionsInput:
    | Array<string | null | undefined>
    | { p1?: string | null | undefined; p2?: string | null | undefined; p3?: string | null | undefined },
  locale: string | null | undefined
): PassionMotif[] {
  const lang = normalizeLocale(locale);
  const ids = normalizePassionIds(passionsInput);
  return ids.map((id) => {
    const mapped = PASSION_MOTIF_MAP[id];
    if (!mapped) return fallbackPassion(id, lang);
    const label = passionLabel(id, lang);
    return {
      id,
      label,
      objects: mapped.objects,
      microActions: mapped.actions,
      metaphors: mapped.metaphors,
      utilityMoments: {
        calmUse: {
          spreadIndexHint: mapped.calmHint,
          note: lang.startsWith("fr")
            ? "introduire l'objet passion de maniere organique"
            : "introduce the passion object organically"
        },
        intenseUse: {
          spreadIndexHint: mapped.intenseHint,
          note: lang.startsWith("fr")
            ? "utiliser la passion comme appui concret au moment de tension"
            : "use the passion as practical support during tension"
        }
      }
    };
  });
}

function normalizeAnchorKind(value: unknown): AnchorKind | null {
  const token = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");
  if (!token) return null;
  if (/chat|chien|lapin|oiseau|poisson|animal|cat|dog|pet|bird|hamster/.test(token)) {
    return "animal";
  }
  if (/doudou|peluche|teddy|blanket|comfort/.test(token)) {
    return "doudou";
  }
  return "object";
}

function countWords(text: string): number {
  const matches = String(text ?? "").match(/\p{L}[\p{L}'-]*/gu);
  return matches ? matches.length : 0;
}

function enforceVoiceLineBudget(lines: string[]): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of lines) {
    const clean = collapseWhitespace(raw);
    if (!clean || seen.has(clean)) continue;
    const clipped = clean.split(/\s+/).slice(0, VOICE_LINE_WORD_MAX).join(" ");
    if (!clipped) continue;
    seen.add(clipped);
    unique.push(clipped);
    if (unique.length >= 3) break;
  }
  return unique;
}

function defaultVoiceLines(locale: string): string[] {
  if (locale.startsWith("fr")) {
    return enforceVoiceLineBudget([
      "un pas doux suffit",
      "garde ton rythme, doucement",
      "reste ici, un instant"
    ]);
  }
  return enforceVoiceLineBudget([
    "one gentle step is enough",
    "keep your rhythm, softly",
    "stay here for a moment"
  ]);
}

export function sanitizeParentDisplayName(value: unknown): string | null {
  return sanitizeName(value, PARENT_DISPLAY_NAME_MAX);
}

export function sanitizeRefugePhrase(value: unknown): string | null {
  return sanitizePhrase(value, REFUGE_PHRASE_MAX);
}

export function sanitizeAnchorName(value: unknown): string | null {
  return sanitizeName(value, ANCHOR_NAME_MAX);
}

export function sanitizeAnchorKind(value: unknown): AnchorKind | null {
  return normalizeAnchorKind(value);
}

export function normalizeAnchors(params: {
  parentDisplayName?: string | null;
  refugePhrase?: string | null;
  anchorName?: string | null;
  anchorKind?: string | null;
  locale?: string | null;
}): AnchorMotif {
  const locale = normalizeLocale(params.locale);
  const parentDisplayName = sanitizeParentDisplayName(params.parentDisplayName ?? null);
  const refugePhrase = sanitizeRefugePhrase(params.refugePhrase ?? null);
  const anchorName = sanitizeAnchorName(params.anchorName ?? null);
  const anchorKind = sanitizeAnchorKind(params.anchorKind ?? null);
  const lines = defaultVoiceLines(locale).filter((line) => countWords(line) <= VOICE_LINE_WORD_MAX);
  return {
    parentDisplayName,
    refugePhrase,
    anchorName,
    anchorKind,
    anchorVoiceLines: lines.length ? lines : defaultVoiceLines(locale),
    voiceStyle: "ITALIC_MARKERS"
  };
}
