import type { GenerationInputV1 } from "./generationInput.js";
import type { StoryOutput } from "./storyOutput.schema.js";
import { ageProfile, storyWordWindowForProfile } from "../story/ageProfile.js";
import type { StoryAgeProfile } from "../story/ageProfile.js";
import { generateCentralSymbol, type CentralSymbol, type SymbolUsage } from "../story/centralSymbol.js";
import {
  buildRefugeInsertionLine,
  countLiteralOccurrences,
  removeLiteralOccurrences
} from "../story/refuge.js";
import {
  normalizeFear,
  normalizeAnchors,
  normalizePassions,
  type AnchorMotif,
  type FearMotif,
  type PassionMotif
} from "../story/motifs/normalize.js";
import { planMotifs, type MotifPlan } from "../story/motifs/plan.js";
import { planAnchors } from "../story/motifs/anchorsPlan.js";
import {
  normalizeAnchorsFromGenerationInput,
  type NormalizedAnchors
} from "../story/inputs/normalizeAnchors.js";
import {
  validateAnchorItalics,
  validateAnchorName,
  validateParentName,
  validateRefugePhrase
} from "../story/motifs/validate.js";
import { sanitizeReassuranceLoops, validateStoryDepth } from "../story/storyDepthGuard.js";
import {
  hasBadgeLeak,
  hasEnglishLeak,
  hasMetaLeak,
  sanitizeNarrativeText
} from "../story/sanitize/sanitizePageText.js";
import {
  getArchetypeBehaviorProfile,
  getUniverseCohesionProfile
} from "../story/universeArchetypeBinding.js";
import {
  resolveStoryTitle,
  stripTitleFromNarrativeText,
  validateStoryTitle
} from "../story/title.js";
import { buildStagePrompt } from "../../lib/prompting/stagePrompt.js";

type BeatTag = StoryOutput["pages"][number]["beat_tag"];
type MustIncludeToken = StoryOutput["page_summaries"][number]["must_include"][number];

export type { StoryAgeProfile };
export { ageProfile };

export type OutlinePace = "CALM" | "INTENSE";
export type OutlineBeat =
  | "ORDINARY_WORLD"
  | "CALL_TO_ADVENTURE"
  | "EXPLORATION"
  | "RISING_DIFFICULTY"
  | "FAILED_ATTEMPT"
  | "DOUBT"
  | "DECISION"
  | "SHIFT"
  | "CLIMAX"
  | "NUANCED_RESOLUTION";

type OutlinePhaseKey =
  | "ordinary_world"
  | "call_to_adventure"
  | "exploration"
  | "rising_difficulty"
  | "failure_doubt"
  | "internal_shift"
  | "climactic_confrontation"
  | "earned_resolution";

export type OutlineEntry = {
  page: number;
  phase: OutlinePhaseKey;
  beatTag: BeatTag;
  pace: OutlinePace;
  symbolCue: string;
  internalTurn: boolean;
  narrativeBeat: OutlineBeat;
};

const STORY_TOTAL_PAGES = 12;
const STORY_RESOLUTION_PAGE = STORY_TOTAL_PAGES;

type StoryValidationResult = {
  ok: boolean;
  errors: string[];
  warnings?: string[];
  underMinPages: number[];
  overMaxPages: number[];
  depthIssues: string[];
};

const MUST_INCLUDE_TOKEN_SET: Set<MustIncludeToken> = new Set<MustIncludeToken>([
  "HERO",
  "COMFORT_OBJECT",
  "PET",
  "INCLUSIVE_COMPANION",
  "MAGICAL_TOOL",
  "AURA_GLOW",
  "MAGIC_SYMBOL",
  "FEAR_CUE",
  "FINAL_BADGE",
  "UNIVERSE_FEATURE",
  "PASSION_1_CUE",
  "PASSION_2_CUE",
  "PARENT_PHRASE_REFUGE_MOMENT"
]);

const DOUBT_MARKERS = [
  "doubt",
  "hesitat",
  "uncertain",
  "wanted to stop",
  "wants to stop",
  "give up",
  "renoncer",
  "hesite",
  "veut arreter"
];

const HESITATION_MARKERS = [
  "give up",
  "wanted to stop",
  "wants to stop",
  "hesitated",
  "hesitation",
  "step back",
  "abandonner",
  "renoncer",
  "hesite",
  "h\u00e9site",
  "h\u00e9sitation",
  "se demande",
  "se demandant",
  "se demanda",
  "et si",
  "inquiet",
  "inqui\u00e8te",
  "veut arreter"
];

const FAILED_ATTEMPT_MARKERS = [
  "first attempt fails",
  "failed attempt",
  "the plan falls apart",
  "premiere tentative echoue",
  "premi\u00e8re tentative \u00e9choue",
  "tentative echoue",
  "tentative \u00e9choue",
  "plan se defait"
];

const SOFT_FAILED_ATTEMPT_MARKERS = [
  "bloque",
  "se bloque",
  "resiste",
  "recule",
  "glisse",
  "vacille",
  "heurte",
  "bute",
  "passage se referme",
  "passage se bloque",
  "ralentit",
  "n'avance plus"
];

const RESOLUTION_MARKERS = [
  "problem solved",
  "everything was fine",
  "all was calm",
  "instantly fixed",
  "tout allait bien",
  "no longer afraid",
  "plus peur"
];

const DECISION_MARKERS = ["decides to act", "chooses to act", "decide d'agir", "choisit d'agir"];
const DECISION_ACTION_MARKERS = [
  "choisit",
  "decide",
  "décide",
  "ose",
  "tend",
  "avance",
  "s'avance",
  "se redresse",
  "garde le cap",
  "prend appui",
  "respire",
  "tourne la lanterne",
  "leve la lanterne",
  "lève la lanterne"
];
const DIRECTION_CUE_MARKERS = [
  "au loin",
  "plus loin",
  "horizon",
  "repere",
  "repère",
  "lueur",
  "trace",
  "chemin",
  "voie",
  "cap",
  "guide",
  "phare",
  "souffle"
];

const BANNED_REASSURANCE_PATTERNS: RegExp[] = [
  /\bn'aie pas peur\b/gi,
  /\bne t'?inqui(?:e|\u00e8)te pas\b/gi,
  /\btout ira bien\b/gi,
  /\beverything will be fine\b/gi,
  /\bdon'?t worry,?\s*everything is fine\b/gi,
  /\bdo not worry,?\s*everything is fine\b/gi
];

function toSafeInt(value: number, fallback: number) {
  return Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function normalizeSpaces(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function isHardStoryValidationError(message: string): boolean {
  const text = String(message ?? "");
  return (
    /^outline length must be /i.test(text) ||
    /^outline page sequence mismatch/i.test(text) ||
    /^page sequence mismatch at /i.test(text) ||
    /^pages length must be /i.test(text) ||
    /^page_summaries length must be /i.test(text) ||
    /contains meta\/template leakage/i.test(text) ||
    /contains English leakage/i.test(text) ||
    /contains forbidden badge\/reward wording/i.test(text)
  );
}

function ensureTerminalPunctuation(value: string) {
  const text = normalizeSpaces(value);
  if (!text) return text;
  if (/[.!?]$/.test(text)) return text;
  return `${text}.`;
}

function splitSentences(text: string) {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function trimToWordCount(text: string, maxWords: number) {
  if (maxWords <= 0) return "";
  const sentences = splitSentences(text);
  if (!sentences.length) return text;
  const kept: string[] = [];
  let words = 0;
  for (const sentence of sentences) {
    const sentenceWords = countWords(sentence);
    if (words + sentenceWords <= maxWords || kept.length === 0) {
      kept.push(sentence);
      words += sentenceWords;
    } else {
      break;
    }
  }
  let merged = normalizeSpaces(kept.join(" "));
  if (countWords(merged) <= maxWords) {
    return ensureTerminalPunctuation(merged);
  }
  const tokens = merged.split(/\s+/).slice(0, maxWords);
  merged = tokens.join(" ");
  return ensureTerminalPunctuation(merged);
}

function phaseForPage(page: number): OutlinePhaseKey {
  if (page <= 2) return "ordinary_world";
  if (page <= 3) return "call_to_adventure";
  if (page <= 5) return "exploration";
  if (page <= 7) return "rising_difficulty";
  if (page <= 9) return "failure_doubt";
  if (page <= 10) return "internal_shift";
  if (page <= 11) return "climactic_confrontation";
  return "earned_resolution";
}

function paceForPage(page: number, phase: OutlinePhaseKey): OutlinePace {
  if (phase === "failure_doubt" || phase === "climactic_confrontation") return "INTENSE";
  if (phase === "internal_shift") return page % 2 === 0 ? "INTENSE" : "CALM";
  if (phase === "rising_difficulty") return page % 2 === 0 ? "INTENSE" : "CALM";
  if (phase === "exploration" || phase === "call_to_adventure") return page % 2 === 1 ? "INTENSE" : "CALM";
  return "CALM";
}

function narrativeBeatForPage(page: number): OutlineBeat {
  if (page <= 2) return "ORDINARY_WORLD";
  if (page <= 3) return "CALL_TO_ADVENTURE";
  if (page <= 5) return "EXPLORATION";
  if (page <= 7) return page === 7 ? "FAILED_ATTEMPT" : "RISING_DIFFICULTY";
  if (page <= 9) return page === 8 ? "FAILED_ATTEMPT" : "DOUBT";
  if (page <= 10) return "DECISION";
  if (page <= 11) return "CLIMAX";
  return "NUANCED_RESOLUTION";
}

function beatTagForNarrativeBeat(beat: OutlineBeat): BeatTag {
  if (beat === "ORDINARY_WORLD") return "intro";
  if (beat === "CALL_TO_ADVENTURE" || beat === "EXPLORATION") return "explore";
  if (beat === "RISING_DIFFICULTY" || beat === "FAILED_ATTEMPT" || beat === "DOUBT") return "challenge";
  if (beat === "DECISION" || beat === "SHIFT") return "bond";
  if (beat === "CLIMAX") return "climax";
  return "resolution";
}

function symbolCueForUsage(symbol: CentralSymbol, usage: SymbolUsage): string {
  if (usage === "INTRO") return `${symbol.symbolName} appears quietly in the background.`;
  if (usage === "DOUBT") return `${symbol.symbolName} feels heavier during doubt.`;
  if (usage === "SHIFT") return `${symbol.symbolName} is held while the hero chooses.`;
  if (usage === "CLIMAX") return `${symbol.symbolName} stays visible at the hardest turn.`;
  return `${symbol.symbolName} returns as a subtle closing callback.`;
}

function phaseLabel(phase: OutlinePhaseKey) {
  if (phase === "ordinary_world") return "ordinary world";
  if (phase === "call_to_adventure") return "call to adventure";
  if (phase === "exploration") return "exploration";
  if (phase === "rising_difficulty") return "rising difficulty";
  if (phase === "failure_doubt") return "failure and doubt";
  if (phase === "internal_shift") return "internal decision and shift";
  if (phase === "climactic_confrontation") return "climactic confrontation";
  return "earned resolution";
}

function resolveClimaxPages(climaxPagesCount: number): number[] {
  const count = clamp(toSafeInt(climaxPagesCount, 2), 1, 4);
  const end = STORY_TOTAL_PAGES - 1;
  const start = clamp(end - count + 1, STORY_TOTAL_PAGES - 3, end);
  const pages: number[] = [];
  for (let page = start; page <= end; page += 1) {
    pages.push(page);
  }
  while (pages.length < count) {
    const candidate = pages[0] - 1;
    if (candidate < STORY_TOTAL_PAGES - 5) break;
    pages.unshift(candidate);
  }
  return pages.slice(-count);
}

function sanitizeMustInclude(value: unknown): MustIncludeToken[] {
  if (!Array.isArray(value)) return ["HERO"];
  const tokens = value
    .filter((item): item is MustIncludeToken =>
      typeof item === "string" && MUST_INCLUDE_TOKEN_SET.has(item as MustIncludeToken)
    );
  return tokens.length ? tokens : ["HERO"];
}

function includesAny(text: string, markers: string[]) {
  const normalized = text.toLowerCase();
  return markers.some((marker) => normalized.includes(marker));
}

function includesAnyPhrase(text: string, phrases: string[]) {
  const normalized = String(text ?? "").toLowerCase();
  return phrases.some((phrase) => normalized.includes(String(phrase ?? "").toLowerCase()));
}

function escapeRegex(text: string) {
  return String(text ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildExactLiteralPattern(literal: string): RegExp | null {
  const needle = String(literal ?? "").trim();
  if (!needle) return null;
  return new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRegex(needle)})(?=$|[^\\p{L}\\p{N}])`, "giu");
}

function getNarrativeTextCorpus(story: StoryOutput): string {
  if (Array.isArray((story as any).scenes) && (story as any).scenes.length > 0) {
    return (story as any).scenes
      .flatMap((scene: any) => (Array.isArray(scene?.blocks) ? scene.blocks : []))
      .map((block: unknown) => String(block ?? "").trim())
      .filter(Boolean)
      .join(" ");
  }
  return Array.isArray(story.pages)
    ? story.pages.map((page) => page.text ?? "").join(" ")
    : "";
}

function countExactLabelOccurrences(text: string, label: string): number {
  const pattern = buildExactLiteralPattern(label);
  if (!pattern) return 0;
  const haystack = String(text ?? "");
  let count = 0;
  let match: RegExpExecArray | null = null;
  while ((match = pattern.exec(haystack)) !== null) {
    count += 1;
  }
  return count;
}

function getLabelMatchSnippets(text: string, label: string, limit = 3): string[] {
  const pattern = buildExactLiteralPattern(label);
  if (!pattern) return [];
  const haystack = String(text ?? "");
  const snippets: string[] = [];
  let match: RegExpExecArray | null = null;
  while ((match = pattern.exec(haystack)) !== null && snippets.length < limit) {
    const start = Math.max(0, match.index - 40);
    const end = Math.min(haystack.length, match.index + match[0].length + 40);
    snippets.push(haystack.slice(start, end).replace(/\s+/g, " ").trim());
  }
  return snippets;
}

function hasDirectionCue(text: string) {
  return includesAnyPhrase(text, DIRECTION_CUE_MARKERS);
}

function allowedBeatTagsForPage(page: number): BeatTag[] {
  switch (page) {
    case 1:
      return ["intro", "explore"];
    case 2:
      return ["intro", "explore"];
    case 3:
      return ["explore", "challenge"];
    case 4:
      return ["explore", "challenge"];
    case 5:
      return ["explore", "challenge", "bond", "climax"];
    case 6:
      return ["explore", "challenge", "bond", "climax"];
    case 7:
      return ["explore", "challenge", "bond", "climax", "resolution"];
    case 8:
      return ["challenge", "bond", "climax", "resolution"];
    case 9:
      return ["explore", "challenge", "bond", "climax"];
    case 10:
      return ["explore", "challenge", "bond", "climax", "resolution"];
    case 11:
      return ["bond", "climax", "resolution"];
    case 12:
      return ["climax", "resolution"];
    default:
      return ["explore", "challenge", "bond", "climax", "resolution"];
  }
}

function hasSoftFailedAttemptCue(text: string) {
  return includesAny(text, [
    ...FAILED_ATTEMPT_MARKERS,
    ...SOFT_FAILED_ATTEMPT_MARKERS,
    ...HESITATION_MARKERS,
    "se demande",
    "se demandant",
    "se demanda",
    "et si",
    "inquiet",
    "inqui\u00e8te",
    "tempete",
    "temp\u00eate",
    "orage",
    "monstre",
    "peurs"
  ]);
}

function hasSubtleFutureOpening(text: string) {
  return /another dawn|autre aube|tomorrow|demain|reste a apprendre|still learning|still to learn|commencer|horizon|plus loin|encore a decouvrir|encore a comprendre/i.test(
    String(text ?? "")
  );
}

function hasDecisionDrivenProgress(text: string, locale: string, fearMicroActions: string[]) {
  const normalized = String(text ?? "").toLowerCase();
  if (DECISION_MARKERS.some((marker) => normalized.includes(marker))) return true;
  const hasActionMarker = includesAnyPhrase(normalized, DECISION_ACTION_MARKERS);
  if (!hasActionMarker) return false;
  const localeActionMarkers = locale.startsWith("fr")
    ? ["choisit", "decide", "décide", "ose", "avance", "tend", "garde le cap", "prend appui", "respire"]
    : ["chooses", "decides", "dares", "steps", "moves forward", "reaches", "holds course", "breathes"];
  return includesAnyPhrase(normalized, [...fearMicroActions, ...localeActionMarkers]);
}

function replaceBannedReassurance(text: string, locale: string) {
  let next = String(text ?? "");
  const replacement = locale.startsWith("fr")
    ? "l'incertitude reste, et l'enfant avance avec soin"
    : "uncertainty remains, and the child keeps moving with care";
  for (const pattern of BANNED_REASSURANCE_PATTERNS) {
    next = next.replace(pattern, replacement);
  }
  return normalizeSpaces(next);
}

function buildSymbolInsertionLine(params: {
  locale: string;
  symbol: string;
  kind: "obstacle" | "direction";
}) {
  const symbol = params.symbol.trim();
  if (!symbol) return "";
  if (params.locale.startsWith("fr")) {
    if (params.kind === "direction") {
      return `Au loin, ${symbol} demeure comme un repere discret.`;
    }
    return `Une zone de ${symbol} ralentit le passage et oblige a changer de geste.`;
  }
  if (params.kind === "direction") {
    return `${symbol} stays visible in the distance as a quiet landmark.`;
  }
  return `A field of ${symbol} slows the passage and forces a different move.`;
}

function buildFearMomentLine(params: {
  moment: "failure" | "decision" | "climax" | "resolution";
  locale: string;
  fear: FearMotif;
  concise?: boolean;
}): string {
  const trigger = params.fear.triggers[0];
  const thought = params.fear.innerThoughtTemplates[0];
  const action = params.fear.microActions[0];
  if (params.concise) {
    if (params.locale.startsWith("fr")) {
      if (params.moment === "failure") {
        return `La premiere tentative echoue, le passage se bloque, et l'enfant recule avant de ${action}.`;
      }
      if (params.moment === "decision") {
        return `L'enfant choisit alors de ${action}, sans attendre que tout devienne facile.`;
      }
      if (params.moment === "climax") {
        return `Sous la pression, ${action} l'aide a garder son cap.`;
      }
      return `La peur reste presente, mais ${action} lui permet de continuer.`;
    }
    if (params.moment === "failure") {
      return `The trigger returns: ${trigger}. The hero hesitates, then ${action}.`;
    }
    if (params.moment === "decision") {
      return `The hero chooses to ${action}, without easy promises.`;
    }
    if (params.moment === "climax") {
      return `Under pressure, ${action} helps the hero stay on course.`;
    }
    return `Fear stays present, but ${action} helps the hero move on.`;
  }
  if (params.locale.startsWith("fr")) {
    if (params.moment === "failure") {
      return `Pendant un instant, ${trigger} lui serre le coeur. La premiere tentative echoue, il recule, pense ${thought}, puis choisit de ${action}.`;
    }
    if (params.moment === "decision") {
      return `Sans promesse facile, l'enfant decide de ${action}, puis avance d'un pas choisi.`;
    }
    if (params.moment === "climax") {
      return `Sous la pression, ${action} devient un geste concret qui l'aide a tenir son cap.`;
    }
    return `La peur n'a pas disparu, mais l'enfant sait ${action} et poursuivre sa route.`;
  }
  if (params.moment === "failure") {
    return `The trigger returns: ${trigger}. For a moment, the hero wants to stop. ${thought} The hero chooses to ${action}.`;
  }
  if (params.moment === "decision") {
    return `Without promises, the hero acts: ${action}, then takes one chosen step.`;
  }
  if (params.moment === "climax") {
    return `Under pressure, ${action} becomes a practical move to hold direction.`;
  }
  return `Fear is still present, but the hero can ${action} and keep moving.`;
}

function buildPassionMomentLine(params: {
  moment: "intro" | "utility" | "callback";
  locale: string;
  passion: PassionMotif;
}): string {
  if (params.locale.startsWith("fr")) {
    if (params.moment === "intro") {
      return `${params.passion.objects[0]} est la, discret, comme un detail familier du decor.`;
    }
    if (params.moment === "utility") {
      return `Au bon moment, l'enfant ${params.passion.microActions[0]} en gardant ${params.passion.objects[1]} tout pres de lui.`;
    }
    return `${params.passion.metaphors[0]} lui reste en memoire, leger mais vivant.`;
  }
  if (params.moment === "intro") {
    return `A subtle detail appears: ${params.passion.objects[0]}, resting in the scene without exposition.`;
  }
  if (params.moment === "utility") {
    return `When it matters, the hero ${params.passion.microActions[0]} using ${params.passion.objects[1]}.`;
  }
  return `As a final echo, ${params.passion.metaphors[0]} remains in the background.`;
}

function humanizeAnchorKind(kind: string | null | undefined, locale: string): string {
  const raw = String(kind ?? "").trim().toLowerCase();
  if (locale.startsWith("fr")) {
    if (raw === "animal") return "animal compagnon";
    if (raw === "doudou") return "doudou";
    if (raw === "object") return "objet repere";
    return "repere tangible";
  }
  if (raw === "animal") return "animal companion";
  if (raw === "doudou") return "comfort plush";
  if (raw === "object") return "keepsake object";
  return "tangible anchor";
}

function buildAnchorIntroLine(params: {
  locale: string;
  anchorName: string;
  anchorKind: string | null;
}): string {
  const kindLabel = humanizeAnchorKind(params.anchorKind, params.locale);
  if (params.locale.startsWith("fr")) {
    return `${params.anchorName}, ${kindLabel}, reste pres de la main du heros, discret et present.`;
  }
  return `${params.anchorName}, a ${kindLabel}, stays near the hero's hand, quiet and present.`;
}

function buildAnchorVoiceInterventionLine(params: {
  locale: string;
  voiceLine: string;
}): string {
  if (params.locale.startsWith("fr")) {
    return `Dans son imagination, *${params.voiceLine}*.`;
  }
  return `In imagination, *${params.voiceLine}*.`;
}

function buildAnchorCallbackLine(params: {
  locale: string;
  anchorName: string;
}): string {
  if (params.locale.startsWith("fr")) {
    return `${params.anchorName} reste la, sans un mot, pendant le dernier pas.`;
  }
  return `${params.anchorName} stays there, wordless, during the final step.`;
}

function capLiteralMentionsAcrossPages(
  pages: Array<{ page: number; text: string }>,
  literal: string,
  max: number
) {
  const safeMax = Math.max(0, Math.trunc(max));
  if (!literal || safeMax < 0) return;
  let total = countLiteralOccurrences(pages.map((page) => page.text).join(" "), literal);
  if (total <= safeMax) return;
  for (let i = pages.length - 1; i >= 0 && total > safeMax; i -= 1) {
    const countInPage = countLiteralOccurrences(pages[i].text, literal);
    if (!countInPage) continue;
    pages[i].text = removeLiteralOccurrences(pages[i].text, literal);
    total -= countInPage;
  }
}

export function normalizeRepeatedFearLabel(
  story: StoryOutput,
  input: GenerationInputV1,
  maxOccurrences = 2
): StoryOutput {
  const fearLabel = resolveFearMotif(input).label;
  if (!fearLabel) return story;
  const pages = story.pages.map((page) => ({
    ...page,
    text: String(page.text ?? "")
  }));
  capLiteralMentionsAcrossPages(pages, fearLabel, maxOccurrences);
  return {
    ...story,
    pages
  };
}

export function normalizeRepeatedPassionLabels(
  story: StoryOutput,
  input: GenerationInputV1,
  maxOccurrences = 2
): StoryOutput {
  const passions = resolvePassionMotifs(input)
    .map((passion) => String(passion.label ?? "").trim())
    .filter(Boolean);
  if (!passions.length) return story;
  const pages = story.pages.map((page) => ({
    ...page,
    text: String(page.text ?? "")
  }));
  for (const passionLabel of passions) {
    capLiteralMentionsAcrossPages(pages, passionLabel, maxOccurrences);
  }
  return {
    ...story,
    pages
  };
}

function resolveLocale(input: GenerationInputV1) {
  return String(input.languages.primary ?? "fr").toLowerCase();
}

export function resolveCentralSymbol(input: GenerationInputV1) {
  return generateCentralSymbol({
    universeId: input.narrative.universeCategory,
    challengeId: input.fear.toSolve,
    passions: [input.passions.p1, input.passions.p2],
    age: input.child.age,
    locale: resolveLocale(input)
  });
}

function resolveFearMotif(input: GenerationInputV1): FearMotif {
  return normalizeFear(input.fear.toSolve, resolveLocale(input));
}

function resolvePassionMotifs(input: GenerationInputV1): PassionMotif[] {
  return normalizePassions([input.passions.p1, input.passions.p2], resolveLocale(input));
}

function resolveNormalizedAnchors(input: GenerationInputV1): NormalizedAnchors {
  return normalizeAnchorsFromGenerationInput({
    anchors: {
      parent: {
        name: input.anchors.parent.name,
        phraseRefuge: input.anchors.parent.phraseRefuge
      },
      comfortObject: { name: input.anchors.comfortObject.name },
      pet: { name: input.anchors.pet.name }
    },
    languages: { primary: resolveLocale(input) }
  });
}

function resolveAnchorMotif(input: GenerationInputV1): AnchorMotif {
  const normalized = resolveNormalizedAnchors(input);
  const anchorName = normalized.doudouName ?? normalized.animalName ?? null;
  const anchorKind = input.anchors.comfortObject.name
    ? input.anchors.comfortObject.type
    : input.anchors.pet.name
    ? input.anchors.pet.type
    : null;
  return normalizeAnchors({
    parentDisplayName: normalized.parentName ?? null,
    refugePhrase: normalized.refugePhrase ?? null,
    anchorName,
    anchorKind: anchorKind ? String(anchorKind) : null,
    locale: resolveLocale(input)
  });
}

function resolveMotifPlan(input: GenerationInputV1, outline: OutlineEntry[]): MotifPlan {
  const fear = resolveFearMotif(input);
  const passions = resolvePassionMotifs(input);
  const anchors = resolveAnchorMotif(input);
  return planMotifs(
    outline.map((entry) => ({
      page: entry.page,
      narrativeBeat: entry.narrativeBeat,
      pace: entry.pace
    })),
    fear,
    passions,
    anchors
  );
}

function resolveSymbolPair(symbol: CentralSymbol): {
  obstacle: string;
  direction: string;
  alternates: string[];
  obstaclePages: number[];
  directionPages: number[];
} {
  const obstacle = String(symbol.obstacleSymbol ?? symbol.symbolName).trim() || symbol.symbolName;
  const direction = String(symbol.directionSymbol ?? symbol.symbolName).trim() || symbol.symbolName;
  const alternates = Array.isArray(symbol.allowedAlternates)
    ? symbol.allowedAlternates.map((item) => String(item).trim()).filter(Boolean)
    : [];
  const obstaclePages = symbol.usagePlan?.obstaclePages?.length
    ? symbol.usagePlan.obstaclePages
    : [5, 8, 10];
  const directionPages = symbol.usagePlan?.directionPages?.length
    ? symbol.usagePlan.directionPages
    : [3, 10, 12];
  return { obstacle, direction, alternates, obstaclePages, directionPages };
}

function symbolEchoForEnding(direction: string, alternates: string[]): string {
  const options = [...alternates, direction]
    .map((value) => value.replace(/[.!?*]+/g, "").trim())
    .filter(Boolean);
  for (const option of options) {
    if (countWords(option) <= 6) return option;
    const trimmed = option.split(/\s+/).slice(0, 6).join(" ");
    if (trimmed) return trimmed;
  }
  return "repere doux";
}

function buildEndingDirectionEchoLine(params: {
  locale: string;
  direction: string;
  alternates: string[];
  localePack: LocalePack;
}) {
  const echoToken = symbolEchoForEnding(params.direction, params.alternates);
  const callback = params.localePack.symbolicCallback(echoToken);
  if (params.locale.startsWith("fr")) {
    return ensureTerminalPunctuation(callback || `Le meme repere revient: ${echoToken}`);
  }
  return ensureTerminalPunctuation(callback || `The same landmark returns: ${echoToken}`);
}

function buildUnderMinExpansionLines(params: {
  locale: string;
  page: number;
  isResolution: boolean;
  directionSymbol: string;
  subtleOpening: string;
}) {
  if (params.locale.startsWith("fr")) {
    const base = [
      "Le lieu garde une lumiere, un bruit et une matiere qui rendent le prochain geste plus lisible.",
      "L'enfant observe un detail concret, reprend son souffle et choisit un mouvement plus net pour continuer.",
      "Rien ne devient simple d'un coup, pourtant un appui discret suffit a rendre la suite plus claire.",
      "Autour de lui, les formes, les sons et la distance changent assez pour lui montrer une autre facon d'avancer sans se precipiter.",
      "Il comprend alors qu'un petit geste juste vaut mieux qu'un grand elan confus, et cette idee l'aide a tenir son cap."
    ];
    if (params.page === 7) {
      return [
        "Le courant resiste encore, et l'enfant sent bien que la premiere idee ne suffit pas cette fois.",
        "Il ralentit, regarde autrement, puis reprend appui sans faire semblant que tout est deja gagne.",
        "Une peur precise revient dans son ventre, mais elle ne commande plus seule le prochain geste.",
        "Autour de lui, l'eau, la lumiere et le bruit du lieu l'aident a comprendre ce qu'il doit changer maintenant.",
        ...base
      ];
    }
    if (params.isResolution) {
      return [
        `Le meme repere revient encore: ${params.directionSymbol}.`,
        params.subtleOpening,
        ...base
      ];
    }
    return base;
  }
  const base = [
    "The place keeps a light, a sound, and a texture that make the next move easier to read.",
    "The child studies one concrete detail, steadies their breath, and chooses a clearer movement to continue.",
    "Nothing becomes simple all at once, yet a quiet foothold makes the next step easier to trust.",
    "Around the child, shapes, sounds, and distance shift enough to reveal another way forward without rushing.",
    "A smaller truer move matters more than a confused burst of courage, and that difference steadies the next step."
  ];
  if (params.page === 7) {
    return [
      "The current still resists, and the child feels that the first idea will not be enough this time.",
      "A pause helps them look again before choosing a steadier way forward.",
      ...base
    ];
  }
  if (params.isResolution) {
    return [
      `The same landmark returns: ${params.directionSymbol}.`,
      params.subtleOpening,
      ...base
    ];
  }
  return base;
}

function ensureMinimumWordCountOnPage(params: {
  text: string;
  minWords: number;
  maxWords: number;
  locale: string;
  page: number;
  directionSymbol: string;
  subtleOpening: string;
  isResolution: boolean;
  reservedLines?: string[];
}) {
  let next = ensureTerminalPunctuation(params.text);
  const reservedEndingLines = [
    ...(params.isResolution && params.subtleOpening
      ? [
          ensureTerminalPunctuation(`Le meme repere revient encore: ${params.directionSymbol}.`),
          ensureTerminalPunctuation(params.subtleOpening)
        ]
      : []),
    ...((params.reservedLines ?? [])
      .map((line) => ensureTerminalPunctuation(line))
      .filter(Boolean))
  ].filter((line, index, array) => array.findIndex((entry) => entry.toLowerCase() === line.toLowerCase()) === index);
  const expansionLines = buildUnderMinExpansionLines({
    locale: params.locale,
    page: params.page,
    isResolution: params.isResolution,
    directionSymbol: params.directionSymbol,
    subtleOpening: params.subtleOpening
  });
  let guard = 0;
  while (countWords(next) < params.minWords && guard < expansionLines.length * 2) {
    const remaining = Math.max(1, params.minWords - countWords(next));
    const candidate = trimToWordCount(expansionLines[guard % expansionLines.length] ?? "", remaining);
    next = ensureTerminalPunctuation(`${next} ${candidate}`);
    guard += 1;
  }
  if (countWords(next) < params.minWords) {
    const fallback = params.locale.startsWith("fr")
      ? "Le monde ne repond pas tout de suite, mais l'enfant reste attentif, reprend un souffle plus calme, observe mieux ce qui l'entoure et trouve enfin une maniere plus juste de poursuivre."
      : "The world does not answer at once, yet the child stays attentive, steadies their breath, watches more carefully, and finds a truer way to continue.";
    const remaining = Math.max(1, params.minWords - countWords(next));
    next = ensureTerminalPunctuation(`${next} ${trimToWordCount(fallback, remaining)}`);
  }
  if (reservedEndingLines.length) {
    for (const line of reservedEndingLines) {
      if (!next.toLowerCase().includes(line.toLowerCase())) {
        const budget = Math.max(1, params.maxWords - countWords(line));
        if (countWords(next) > budget) {
          next = trimToWordCount(next, budget);
        }
        next = ensureTerminalPunctuation(`${next} ${line}`);
      }
    }
  }
  if (countWords(next) > params.maxWords) {
    if (reservedEndingLines.length) {
      const reservedWords = reservedEndingLines.reduce((sum, line) => sum + countWords(line), 0);
      const budget = Math.max(1, params.maxWords - reservedWords);
      let base = next;
      for (const line of reservedEndingLines) {
        base = removeLiteralOccurrences(base, line);
      }
      next = trimToWordCount(base, budget);
      for (const line of reservedEndingLines) {
        if (!next.toLowerCase().includes(line.toLowerCase())) {
          next = ensureTerminalPunctuation(`${next} ${line}`);
        }
      }
      if (countWords(next) > params.maxWords) {
        next = trimToWordCount(next, params.maxWords);
        for (const line of reservedEndingLines) {
          if (!next.toLowerCase().includes(line.toLowerCase())) {
            const reservedBudget = Math.max(1, params.maxWords - countWords(line));
            next = ensureTerminalPunctuation(`${trimToWordCount(next, reservedBudget)} ${line}`);
          }
        }
      }
    } else {
      next = trimToWordCount(next, params.maxWords);
    }
  }
  return next;
}

type LocalePack = {
  failedAttempt: string;
  hesitation: string;
  contradiction: string;
  decision: string;
  nuancedEnding: string;
  subtleOpening: string;
  defaultProgress: string;
  symbolicCallback: (symbolName: string) => string;
};

function localePack(locale: string): LocalePack {
  if (locale.startsWith("fr")) {
    return {
      failedAttempt: "La premiere tentative echoue, et le plan se defait.",
      hesitation: "Pendant un instant, le heros veut arreter et revenir en arriere.",
      contradiction: "Je veux avancer, pense-t-il, mais une part de moi veut se cacher.",
      decision: "Le heros decide d'agir sans attendre de sauvetage exterieur.",
      nuancedEnding: "La peur ne disparait pas; elle change de place et devient une compagne lucide.",
      subtleOpening: "Au loin, une autre aube laisse encore quelque chose a apprendre.",
      defaultProgress: "Le heros avance par gestes concrets et par choix visibles.",
      symbolicCallback: (symbolName: string) =>
        `${symbolName} revient en silence, comme un repere discret.`
    };
  }
  return {
    failedAttempt: "The first attempt fails, and the plan comes apart.",
    hesitation: "For a moment, the hero wants to stop and turn back.",
    contradiction: "I want to step forward, the hero thinks, but part of me wants to hide.",
    decision: "The hero decides to act without waiting for outside rescue.",
    nuancedEnding: "Fear does not vanish; it changes shape and walks beside the hero.",
    subtleOpening: "Another dawn waits quietly, with more room to learn.",
    defaultProgress: "The hero moves through visible actions and deliberate choices.",
    symbolicCallback: (symbolName: string) => `${symbolName} returns as a subtle point of orientation.`
  };
}

function openingForIndex(index: number, locale: string) {
  const openings = locale.startsWith("fr")
    ? [
        "Autour,",
        "Puis,",
        "Sous cette lumiere,",
        "Au meme instant,",
        "Un souffle plus tard,",
        "Bientot,"
      ]
    : [
        "Nearby,",
        "Then,",
        "Under that light,",
        "At the same moment,",
        "A breath later,",
        "Soon,"
      ];
  return openings[index % openings.length];
}

function buildExpansionSentence(params: {
  entry: OutlineEntry;
  world: string;
  symbol: CentralSymbol;
  profile: StoryAgeProfile;
  sentenceIndex: number;
  localePack: LocalePack;
  locale: string;
}) {
  const opener = openingForIndex(params.sentenceIndex, params.locale);
  const paceLine =
    params.locale.startsWith("fr")
      ? params.entry.pace === "INTENSE"
        ? "Le rythme se resserre et chaque choix a un prix."
        : "Le rythme ralentit, mais l'incertitude reste presente."
      : params.entry.pace === "INTENSE"
      ? "Pressure rises and each choice carries a cost."
      : "The pace eases, yet uncertainty stays close.";
  const sensory = params.profile.requireSensoryDetails
    ? params.locale.startsWith("fr")
      ? " Les sons changent, des textures rugueuses effleurent les mains, et la lumiere varie dans la scene."
      : " Sound shifts, rough textures brush the hands, and light changes across the scene."
    : "";
  const symbolLine = params.entry.symbolCue
    ? params.locale.startsWith("fr")
      ? " Un repere discret reste visible."
      : " A subtle landmark remains visible."
    : "";

  if (params.entry.narrativeBeat === "FAILED_ATTEMPT") {
    return `${opener} ${params.localePack.failedAttempt} ${paceLine}${sensory}${symbolLine}`;
  }
  if (params.entry.narrativeBeat === "DECISION") {
    return `${opener} ${params.localePack.decision} ${paceLine}${sensory}${symbolLine}`;
  }
  if (params.entry.narrativeBeat === "NUANCED_RESOLUTION") {
    return `${opener} ${params.localePack.nuancedEnding} ${params.localePack.subtleOpening}${sensory}${symbolLine}`;
  }
  return `${opener} ${params.localePack.defaultProgress} ${paceLine}${sensory}${symbolLine}`;
}

function enforceWordRange(params: {
  text: string;
  minWords: number;
  maxWords: number;
  entry: OutlineEntry;
  world: string;
  symbol: CentralSymbol;
  profile: StoryAgeProfile;
  localePack: LocalePack;
  locale: string;
}) {
  let next = sanitizeReassuranceLoops(ensureTerminalPunctuation(params.text), params.locale);
  if (countWords(next) > params.maxWords) {
    return trimToWordCount(next, params.maxWords);
  }
  const symbolPair = resolveSymbolPair(params.symbol);
  next = ensureMinimumWordCountOnPage({
    text: next,
    minWords: params.minWords,
    maxWords: params.maxWords,
    locale: params.locale,
    page: params.entry.page,
    directionSymbol: symbolPair.direction,
    subtleOpening: params.localePack.subtleOpening,
    isResolution: params.entry.page === STORY_RESOLUTION_PAGE
  });
  if (countWords(next) > params.maxWords) {
    next = trimToWordCount(next, params.maxWords);
  }
  return next;
}

function buildSummaryForEntry(entry: OutlineEntry, symbol: CentralSymbol) {
  if (entry.narrativeBeat === "FAILED_ATTEMPT") {
    return "External challenge blocks progress and a real failed attempt deepens internal doubt.";
  }
  if (entry.narrativeBeat === "DECISION") {
    return "External pressure remains while the hero makes a deliberate internal decision.";
  }
  if (entry.narrativeBeat === "CLIMAX") {
    return "The hero confronts the obstacle directly; success depends on chosen action.";
  }
  if (entry.narrativeBeat === "NUANCED_RESOLUTION") {
    return `External calm returns while internal fear is integrated, with ${symbol.symbolName} as subtle callback.`;
  }
  return `External challenge and internal movement evolve through ${phaseLabel(entry.phase)}.`;
}

export function getStrictOutline24(climaxPagesCount = 2, symbol?: CentralSymbol): OutlineEntry[] {
  const resolvedSymbol = symbol ?? generateCentralSymbol({});
  const appearanceByPage = new Map(
    resolvedSymbol.appearances.map((appearance) => [appearance.page, appearance.usage])
  );
  const climaxPages = new Set(resolveClimaxPages(climaxPagesCount));
  const outline: OutlineEntry[] = [];
  for (let page = 1; page <= STORY_TOTAL_PAGES; page += 1) {
    const narrativeBeat = narrativeBeatForPage(page);
    const beatTag = climaxPages.has(page) ? "climax" : beatTagForNarrativeBeat(narrativeBeat);
    const phase = phaseForPage(page);
    const pace = paceForPage(page, phase);
    const usage = appearanceByPage.get(page);
    outline.push({
      page,
      phase,
      beatTag,
      pace,
      symbolCue: usage ? symbolCueForUsage(resolvedSymbol, usage) : "",
      internalTurn: narrativeBeat === "DECISION" || narrativeBeat === "SHIFT",
      narrativeBeat
    });
  }
  return outline;
}

export function validateOutline24(outline: OutlineEntry[]): string[] {
  const errors: string[] = [];
  const softWarnings: string[] = [];
  if (outline.length !== STORY_TOTAL_PAGES) {
    errors.push(`outline length must be ${STORY_TOTAL_PAGES} (got ${outline.length})`);
    return errors;
  }
  for (let i = 0; i < STORY_TOTAL_PAGES; i += 1) {
    if (outline[i].page !== i + 1) {
      errors.push(`outline page sequence mismatch at index ${i}`);
    }
  }
  const hasFailedAttempt = outline.some(
    (entry) =>
      entry.narrativeBeat === "FAILED_ATTEMPT" && entry.page >= 6 && entry.page <= 9
  );
  if (!hasFailedAttempt) errors.push("outline missing FAILED_ATTEMPT in pages 6-9");
  const hasDecision = outline.some(
    (entry) => entry.narrativeBeat === "DECISION" && entry.page >= 9 && entry.page <= 10
  );
  if (!hasDecision) errors.push("outline missing DECISION in pages 9-10");
  const hasClimax = outline.some(
    (entry) => entry.narrativeBeat === "CLIMAX" && entry.page >= 10 && entry.page <= 11
  );
  if (!hasClimax) errors.push("outline missing CLIMAX in pages 10-11");
  const hasNuancedResolution = outline.some(
    (entry) => entry.narrativeBeat === "NUANCED_RESOLUTION" && entry.page >= STORY_RESOLUTION_PAGE
  );
  if (!hasNuancedResolution) {
    errors.push(`outline missing NUANCED_RESOLUTION in page ${STORY_RESOLUTION_PAGE}`);
  }
  const intenseCount = outline.filter((entry) => entry.pace === "INTENSE").length;
  if (intenseCount < 3) errors.push("outline must include at least 3 INTENSE spreads");
  if (!outline.some((entry) => entry.pace === "CALM")) errors.push("outline missing CALM spreads");
  if (!outline.some((entry) => entry.pace === "INTENSE")) errors.push("outline missing INTENSE spreads");
  return errors;
}

export function countWords(text: string) {
  const matches = text.match(/\p{L}[\p{L}'-]*/gu);
  return matches ? matches.length : 0;
}

export function storyWordCount(story: StoryOutput) {
  return story.pages.reduce((sum, page) => sum + countWords(page.text ?? ""), 0);
}

export function buildStoryEngineV2PromptDirectives(input: GenerationInputV1): string {
  const profile = ageProfile(input.child.age);
  const locale = resolveLocale(input);
  const symbol = resolveCentralSymbol(input);
  const outline = getStrictOutline24(input.book.climaxPagesCount, symbol);
  const fearMotif = resolveFearMotif(input);
  const passionMotifs = resolvePassionMotifs(input);
  const anchorMotif = resolveAnchorMotif(input);
  const motifPlan = resolveMotifPlan(input, outline);
  const anchors = resolveNormalizedAnchors(input);
  const anchorPlan = planAnchors(
    outline.map((entry) => ({ page: entry.page, narrativeBeat: entry.narrativeBeat }))
  );
  const universeProfile = getUniverseCohesionProfile({
    universeId: input.narrative.universeCategory,
    locale
  });
  const archetypeProfile = getArchetypeBehaviorProfile({
    archetypeId: input.narrative.archetype,
    locale
  });
  const symbolPair = resolveSymbolPair(symbol);
  const outlineErrors = validateOutline24(outline);
  if (outlineErrors.length) {
    throw new Error(`STORY_ENGINE_V2_OUTLINE_INVALID: ${outlineErrors.join("; ")}`);
  }
  const outlineLines = outline.map((entry) => {
    const symbolNote = entry.symbolCue ? `, symbolCue=${entry.symbolCue}` : "";
    return `- Spread ${String(entry.page).padStart(2, "0")}: phase=${phaseLabel(
      entry.phase
    )}, beat=${entry.narrativeBeat}, beat_tag=${entry.beatTag}, pace=${entry.pace}${symbolNote}`;
  });
  const built = buildStagePrompt("outline", {
    universeCategory: input.narrative.universeCategory,
    locale,
    childAge: input.child.age,
    agingMode: input.aging.mode,
    outlineText: outlineLines.join("\n"),
    outputSchemaText: "{\"type\":\"OUTLINE_CONSTRAINTS\"}",
    extraConstraints: [
      "UNIVERSE STRUCTURAL RULES (MANDATORY):",
      "- Deterministic structure: same input must produce the same structural arc.",
      `- Total spreads must be exactly ${STORY_TOTAL_PAGES}.`,
      `- Age density profile: ${profile.bucket}.`,
      `- Word range per spread: ${profile.minWordsPerSpread}-${profile.maxWordsPerSpread}.`,
      ...profile.directives.map((line) => `- ${line}.`),
      "- Tone and voice: epic and poetic, gentle melancholic undertone, luminous-in-shadow.",
      "- POV: third-person narration with occasional short first-person inner thoughts only at turning points.",
      "- Rhythm: follow alternating calm/intense pacing from the outline.",
      `- Central tangible symbol: ${symbol.symbolName} (${symbol.physicalForm}).`,
      `- Symbol imagery notes: ${symbol.imageryNotes.join("; ")}.`,
      `- obstacleSymbol="${symbolPair.obstacle}" target spreads: ${symbolPair.obstaclePages.join(", ")}.`,
      `- directionSymbol="${symbolPair.direction}" target spreads: ${symbolPair.directionPages.join(", ")}.`,
      symbolPair.alternates.length
        ? `- Ending alternates allowed: ${symbolPair.alternates.join(", ")}.`
        : "- Ending alternates allowed: directionSymbol only.",
      "- Keep symbols suggestive and concise; never explain symbolism directly.",
      "- Final italic echo line: <=6 words using direction symbol (or allowed alternate).",
      `- Environmental cohesion must obey ${universeProfile.universeId}.`,
      "- Obstacles must stay native to this world; no transplantable neutral setting.",
      `- Universe sensory cues: ${universeProfile.sensoryCues.slice(0, 12).join("; ")}.`,
      `- Reuse one recurring object across >=3 pages: ${universeProfile.recurringObject}.`,
      `- Universe integrity fail condition: ${universeProfile.integrityRule}.`,
      "ARCHETYPE BEHAVIORAL RULES (MANDATORY):",
      `- Archetype family: ${archetypeProfile.family}; never name it in prose.`,
      `- Fear approach: ${archetypeProfile.fearApproach}.`,
      `- Decision tone: ${archetypeProfile.decisionTone}.`,
      `- Archetype action cues: ${archetypeProfile.microActions.join("; ")}.`,
      "- Express physical progression using varied concrete actions; avoid repeating identical phrasing.",
      `- Archetype integrity fail condition: ${archetypeProfile.integrityRule}.`,
      "CONTRAST ENFORCEMENT (INTERNAL CHECK, DO NOT OUTPUT):",
      "- At least one FAILED_ATTEMPT in pages 6-9.",
      "- At least one DECISION in pages 9-10.",
      "- CLIMAX in pages 10-11 and NUANCED_RESOLUTION in page 12.",
      "- Emotional shift must be gradual with setbacks.",
      "- Resolution keeps traces of fear while showing earned progress.",
      "- Ending includes a subtle opening toward future growth.",
      `- Fear motif label: ${fearMotif.label} (max 2 mentions).`,
      `- Fear trigger cues: ${fearMotif.triggers.join("; ")}.`,
      `- Fear micro-actions: ${fearMotif.microActions.join("; ")}.`,
      `- Fear beat placement: failure p${motifPlan.fear.failurePage}, decision p${motifPlan.fear.decisionPage}, climax p${motifPlan.fear.climaxPage}, resolution p${motifPlan.fear.resolutionPage}.`,
      fearMotif.avoidPhrases.length
        ? `- Forbidden reassurance phrases: ${fearMotif.avoidPhrases.join("; ")}.`
        : "- Forbidden reassurance phrases enabled by default.",
      ...passionMotifs.map((passion, index) => {
        const placement = motifPlan.passions[index];
        return `- Passion "${passion.label}" via objects ${passion.objects.join(" / ")}, actions ${passion.microActions.join(
          " / "
        )}, metaphors ${passion.metaphors.join(" / ")} on pages intro p${placement?.introPage ?? 3}, utility p${
          placement?.utilityPage ?? 8
        }, callback p${placement?.callbackPage ?? STORY_RESOLUTION_PAGE}.`;
      }),
      passionMotifs.length
        ? "- Use passions through objects/actions/metaphors; never as a catalog."
        : "- No explicit passion labels if absent.",
      anchors.parentName
        ? `- parentName="${anchors.parentName}" mention 1-2 times max, never consecutive.`
        : "- parentName not provided.",
      anchors.refugePhrase
        ? `- refugePhrase="${anchors.refugePhrase}" mention 2-3 times max, never consecutive; include between pages 7-10.`
        : "- refugePhrase not provided.",
      anchors.doudouName
        ? `- doudouName="${anchors.doudouName}" mention max 3 times, non-consecutive.`
        : "- doudouName not provided.",
      anchors.animalName
        ? `- animalName="${anchors.animalName}" mention max 3 times, non-consecutive.`
        : "- animalName not provided.",
      anchors.refugePhrase
        ? `- refuge targets: p${anchorPlan.refugePages.failure}, p${anchorPlan.refugePages.decision}, optional p${anchorPlan.refugePages.resolution}.`
        : "- refuge targets disabled.",
      `- companion mention targets: intro p${anchorPlan.doudouNamePages[0]}, support p${anchorPlan.doudouNamePages[1]}, callback p${anchorPlan.doudouNamePages[2]}.`,
      anchorMotif.anchorName
        ? `- Imaginary voice lines (italics, 2-3 total, <=8 words, use *...*): ${anchorMotif.anchorVoiceLines.join(" | ")}.`
        : "- Imaginary voice disabled when no doudou/animal name is provided.",
      "- In FR locale, forbid leakage tokens: Nearby, The rhythm, softens, steadily.",
      "- In all locales, keep badge/reward words out of narrative prose: badge, medaille, recompense, coeur vaillant."
    ]
  });
  return built.prompt;
}

export function validateStoryEngineV2(
  story: StoryOutput,
  input: GenerationInputV1
): StoryValidationResult {
  const errors: string[] = [];
  const softWarnings: string[] = [];
  const underMinPages: number[] = [];
  const overMaxPages: number[] = [];
  const profile = ageProfile(input.child.age);
  const locale = resolveLocale(input);
  const symbol = resolveCentralSymbol(input);
  const symbolPair = resolveSymbolPair(symbol);
  const obstacleSymbolLower = symbolPair.obstacle.toLowerCase();
  const directionSymbolLower = symbolPair.direction.toLowerCase();
  const obstacleTokens = [
    obstacleSymbolLower,
    ...symbolPair.alternates.map((token) => token.toLowerCase())
  ].filter(Boolean);
  const directionTokens = [
    directionSymbolLower,
    ...symbolPair.alternates.map((token) => token.toLowerCase())
  ].filter(Boolean);
  const endingSymbolTokens = [symbolPair.direction, ...symbolPair.alternates]
    .map((token) => token.toLowerCase())
    .filter(Boolean);
  const isSoftNarrativeMode = input.aging.mode === "COCON" || input.child.age <= 6;
  const wordWindow = storyWordWindowForProfile(profile, { softNarrative: isSoftNarrativeMode });
  const effectiveTargetMinWords = wordWindow.targetMin;
  const effectiveTargetMaxWords = wordWindow.targetMax;
  const effectiveHardMinWords = wordWindow.hardMin;
  const effectiveHardMaxWords = wordWindow.hardMax;
  const outline = getStrictOutline24(story.climax_pages.length || input.book.climaxPagesCount, symbol);
  const fearMotif = resolveFearMotif(input);
  const passionMotifs = resolvePassionMotifs(input);
  const anchorMotif = resolveAnchorMotif(input);
  const motifPlan = resolveMotifPlan(input, outline);
  const outlineErrors = validateOutline24(outline);
  errors.push(...outlineErrors);
  const titleValidation = validateStoryTitle(story.title, locale);
  if (!titleValidation.ok) {
    errors.push(`story title invalid: ${titleValidation.reasons.join(", ")}`);
  }

  if (story.pages.length !== STORY_TOTAL_PAGES) {
    errors.push(`pages length must be ${STORY_TOTAL_PAGES} (got ${story.pages.length})`);
  }
  if (story.page_summaries.length !== STORY_TOTAL_PAGES) {
    errors.push(`page_summaries length must be ${STORY_TOTAL_PAGES} (got ${story.page_summaries.length})`);
  }

  for (const entry of outline) {
    const page = story.pages[entry.page - 1];
    if (!page || page.page !== entry.page) {
      errors.push(`page sequence mismatch at ${entry.page}`);
      continue;
    }
    const allowedBeatTags = isSoftNarrativeMode ? allowedBeatTagsForPage(entry.page) : [entry.beatTag];
    if (!isSoftNarrativeMode && !allowedBeatTags.includes(page.beat_tag)) {
      errors.push(
        `page ${entry.page} beat_tag must fit ${allowedBeatTags.join("/")}`
      );
    }
    const wordCount = countWords(page.text ?? "");
    if (wordCount < effectiveHardMinWords) {
      underMinPages.push(entry.page);
    } else if (wordCount < effectiveTargetMinWords) {
      errors.push(
        `page ${entry.page} is below target word window (${wordCount} < ${effectiveTargetMinWords}, hard floor ${effectiveHardMinWords})`
      );
    }
    if (wordCount > effectiveHardMaxWords) {
      overMaxPages.push(entry.page);
    } else if (wordCount > effectiveTargetMaxWords) {
      errors.push(
        `page ${entry.page} is above target word window (${wordCount} > ${effectiveTargetMaxWords}, hard ceiling ${effectiveHardMaxWords})`
      );
    }
    const cleaned = sanitizeReassuranceLoops(page.text ?? "", locale);
    if (!isSoftNarrativeMode && cleaned !== normalizeSpaces(page.text ?? "")) {
      errors.push(`page ${entry.page} contains banned reassurance phrase`);
    }
    if (hasMetaLeak(page.text ?? "")) {
      errors.push(`page ${entry.page} contains meta/template leakage`);
    }
    if (locale.startsWith("fr") && hasEnglishLeak(page.text ?? "", locale)) {
      errors.push(`page ${entry.page} contains English leakage in FR locale`);
    }
    if (hasBadgeLeak(page.text ?? "")) {
      errors.push(`page ${entry.page} contains forbidden badge/reward wording`);
    }
    const lowerText = String(page.text ?? "").toLowerCase();
    const expectsObstacle = !isSoftNarrativeMode && symbolPair.obstaclePages.includes(entry.page);
    const expectsDirection = !isSoftNarrativeMode && symbolPair.directionPages.includes(entry.page);
    if (expectsObstacle && !obstacleTokens.some((token) => lowerText.includes(token))) {
      errors.push(`page ${entry.page} must include obstacle symbol ${symbolPair.obstacle}`);
    }
    const allowsSoftDirectionCue =
      input.aging.mode === "COCON" && entry.page <= 4 && hasDirectionCue(lowerText);
    if (
      expectsDirection &&
      !directionTokens.some((token) => lowerText.includes(token)) &&
      !allowsSoftDirectionCue
    ) {
      errors.push(`page ${entry.page} must include direction symbol ${symbolPair.direction}`);
    }
  }

  if (isSoftNarrativeMode) {
    // In COCON, fine-grained arc choreography is advisory only.
    // Keep hard failures for structure/leaks/density, not semantic page labeling.
  } else {
    const earlyDirectionText = story.pages
      .filter((page) => page.page >= 2 && page.page <= 4)
      .map((page) => page.text ?? "")
      .join(" ")
      .toLowerCase();
    if (
      !directionTokens.some((token) => earlyDirectionText.includes(token)) &&
      !hasDirectionCue(earlyDirectionText)
    ) {
      errors.push(`pages 2-4 must include a direction cue linked to ${symbolPair.direction}`);
    }

    const obstacleArcText = story.pages
      .filter((page) => page.page >= 5 && page.page <= 10)
      .map((page) => page.text ?? "")
      .join(" ")
      .toLowerCase();
    const hasObstacleCue =
      obstacleTokens.some((token) => obstacleArcText.includes(token)) ||
      /temp[eê]te|orage|vagues?|courant|abri|rocher|ile|îles?|monstre|ombre|grotte|tenebres|t[eé]n[eè]bres/i.test(
        obstacleArcText
      );
    if (!hasObstacleCue) {
      errors.push(`pages 5-10 must include obstacle symbol ${symbolPair.obstacle}`);
    }
  }

  const depthIssues = validateStoryDepth(
    story.pages.map((page) => ({ page: page.page, text: page.text ?? "" })),
    locale,
    {
      requireContradiction: profile.requireContradictoryThought,
      relaxedFailedAttempt: input.aging.mode === "COCON" || input.child.age <= 6
    }
  );
  const doubtWindowText = story.pages
    .filter((page) => page.page >= 7 && page.page <= 9)
    .map((page) => page.text ?? "")
    .join(" ")
    .toLowerCase();
  const filteredDepthIssues = depthIssues.filter((issue) => {
    if (!isSoftNarrativeMode) return true;
    if (issue.code === "BANNED_REASSURANCE") {
      const pages = issue.pages ?? [];
      return pages.some((page) => page >= STORY_RESOLUTION_PAGE);
    }
    if (issue.code === "MISSING_HESITATION") {
      return !hasSoftFailedAttemptCue(doubtWindowText);
    }
    if (issue.code === "MISSING_FAILED_ATTEMPT") {
      return !hasSoftFailedAttemptCue(doubtWindowText);
    }
    return true;
  });
  if (filteredDepthIssues.length) {
    errors.push(...filteredDepthIssues.map((issue) => issue.message));
  }

  const allText = story.pages.map((page) => page.text ?? "").join(" ").toLowerCase();
  if (!isSoftNarrativeMode && !hasDecisionDrivenProgress(allText, locale, fearMotif.microActions)) {
    errors.push("missing decision-driven victory marker");
  }

  const firstDoubtIndex = story.pages.findIndex((page) =>
    includesAny((page.text ?? "").toLowerCase(), DOUBT_MARKERS)
  );
  if (!isSoftNarrativeMode && firstDoubtIndex >= 0 && firstDoubtIndex < story.pages.length - 1) {
    const nextPage = story.pages[firstDoubtIndex + 1];
    if (includesAny((nextPage.text ?? "").toLowerCase(), RESOLUTION_MARKERS)) {
      errors.push("immediate resolution after first doubt is not allowed");
    }
  }

  const endingText = story.pages
    .filter((page) => page.page >= STORY_RESOLUTION_PAGE)
    .map((page) => page.text ?? "")
    .join(" ")
    .toLowerCase();
  const allowsSoftEndingDirectionCue =
    input.aging.mode === "COCON" && hasDirectionCue(endingText);
  if (
    !isSoftNarrativeMode &&
    !endingSymbolTokens.some((token) => endingText.includes(token)) &&
    !allowsSoftEndingDirectionCue
  ) {
    errors.push("resolution must echo the selected direction symbol");
  }
  if (
    !isSoftNarrativeMode &&
    fearMotif.avoidPhrases.length &&
    includesAnyPhrase(endingText, fearMotif.avoidPhrases)
  ) {
    errors.push("ending uses forbidden reassurance phrasing");
  }

  const failureText = story.pages
    .filter((page) => page.page >= 7 && page.page <= 9)
    .map((page) => page.text ?? "")
    .join(" ")
    .toLowerCase();
  if (
    !isSoftNarrativeMode &&
    !includesAnyPhrase(failureText, [...fearMotif.triggers, ...fearMotif.microActions])
  ) {
    errors.push(`fear trigger or micro-action missing near failure page ${motifPlan.fear.failurePage}`);
  }

  const decisionClimaxText = story.pages
    .filter((page) => page.page >= 9 && page.page <= 11)
    .map((page) => page.text ?? "")
    .join(" ")
    .toLowerCase();
  if (!isSoftNarrativeMode && !includesAnyPhrase(decisionClimaxText, fearMotif.microActions)) {
    errors.push(
      `fear decision-linked micro-action missing near decision/climax pages ${motifPlan.fear.decisionPage}-${motifPlan.fear.climaxPage}`
    );
  }

  const narrativeCorpus = getNarrativeTextCorpus(story);
  const fearLabelCount = countLiteralOccurrences(narrativeCorpus, fearMotif.label);
  if (fearLabelCount > 2) {
    softWarnings.push(`fear label appears too many times (${fearLabelCount} > 2)`);
  }

  const maxPassionLabelOccurrences = 2;
  for (const passion of passionMotifs) {
    const fullText = narrativeCorpus.toLowerCase();
    if (
      !isSoftNarrativeMode &&
      !includesAnyPhrase(fullText, [...passion.objects, ...passion.microActions, ...passion.metaphors])
    ) {
      errors.push(`passion motif missing meaningful cues for ${passion.label}`);
    }
    const labelCount = countExactLabelOccurrences(narrativeCorpus, passion.label);
    if (labelCount > maxPassionLabelOccurrences) {
      console.log(
        JSON.stringify({
          event: "PASSION_REPEAT_FAIL",
          label: passion.label,
          count: labelCount,
          sampleMatches: getLabelMatchSnippets(narrativeCorpus, passion.label, 3)
        })
      );
      softWarnings.push(
        `passion label appears too many times (${passion.label}: ${labelCount} > ${maxPassionLabelOccurrences})`
      );
    }
  }

  const anchors = resolveNormalizedAnchors(input);
  const anchorPlan = planAnchors(
    outline.map((entry) => ({ page: entry.page, narrativeBeat: entry.narrativeBeat }))
  );
  const refugeIssues = validateRefugePhrase(story, anchors.refugePhrase, anchorPlan.refugePages.pages);
  const parentNameIssues = validateParentName(story, anchors.parentName);
  const doudouNameIssues = validateAnchorName(story, anchors.doudouName);
  const animalNameIssues = validateAnchorName(story, anchors.animalName);
  const anchorItalicIssues = validateAnchorItalics(story, {
    anchorName: anchorMotif.anchorName,
    allowedVoiceLines: anchorMotif.anchorVoiceLines
  });
  const anchorValidationIssues = isSoftNarrativeMode
    ? anchorItalicIssues
    : [
        ...refugeIssues,
        ...parentNameIssues,
        ...doudouNameIssues,
        ...animalNameIssues,
        ...anchorItalicIssues
      ];
  for (const issue of anchorValidationIssues) {
    errors.push(issue.message);
  }

  const hardErrors = errors.filter(isHardStoryValidationError);
  const warnings = [
    ...errors.filter((message) => !isHardStoryValidationError(message)),
    ...softWarnings
  ];

  return {
    ok: hardErrors.length === 0 && underMinPages.length === 0 && overMaxPages.length === 0,
    errors: hardErrors,
    warnings,
    underMinPages,
    overMaxPages,
    depthIssues: filteredDepthIssues.map((issue) => issue.code)
  };
}

export function applyStoryEngineV2SoftFixes(
  story: StoryOutput,
  input: GenerationInputV1
): { story: StoryOutput; applied: string[] } {
  const applied: string[] = [];
  const locale = resolveLocale(input);
  const profile = ageProfile(input.child.age);
  const pack = localePack(locale);
  const symbol = resolveCentralSymbol(input);
  const symbolPair = resolveSymbolPair(symbol);
  const outline = getStrictOutline24(
    story.climax_pages.length || input.book.climaxPagesCount,
    symbol
  );
  const obstacleTokens = [
    symbolPair.obstacle.toLowerCase(),
    ...symbolPair.alternates.map((token) => token.toLowerCase())
  ].filter(Boolean);
  const directionTokens = [
    symbolPair.direction.toLowerCase(),
    ...symbolPair.alternates.map((token) => token.toLowerCase())
  ].filter(Boolean);
  const endingSymbolTokens = [symbolPair.direction, ...symbolPair.alternates]
    .map((token) => token.toLowerCase())
    .filter(Boolean);

  const pages = story.pages.map((page) => ({ ...page }));
  const summaries = story.page_summaries.map((summary) => ({ ...summary }));
  const hardFailedAttemptLine = locale.startsWith("fr")
    ? "La premiere tentative echoue, le passage se bloque et l'enfant recule avant de reprendre appui."
    : "The first attempt fails, the passage closes in, and the child steps back before finding footing again.";
  const appendReservedLine = (
    page: { page: number; text?: string | null },
    line: string,
    appliedKey: string
  ) => {
    const normalizedLine = ensureTerminalPunctuation(line);
    const lowerText = String(page.text ?? "").toLowerCase();
    if (!normalizedLine || lowerText.includes(normalizedLine.toLowerCase())) {
      return;
    }
    const lineWords = countWords(normalizedLine);
    const budget = Math.max(1, profile.maxWordsPerSpread - lineWords);
    if (countWords(page.text ?? "") > budget) {
      page.text = trimToWordCount(page.text ?? "", budget);
    }
    page.text = ensureTerminalPunctuation(`${page.text ?? ""} ${normalizedLine}`);
    applied.push(appliedKey);
  };
  const prependProtectedLine = (
    page: { page: number; text?: string | null },
    line: string,
    appliedKey: string
  ) => {
    const normalizedLine = ensureTerminalPunctuation(line);
    if (!normalizedLine) return;
    const lowerText = String(page.text ?? "").toLowerCase();
    if (lowerText.includes(normalizedLine.toLowerCase())) {
      return;
    }
    const lineWords = countWords(normalizedLine);
    const remainderBudget = Math.max(1, profile.maxWordsPerSpread - lineWords);
    const remainder = trimToWordCount(String(page.text ?? ""), remainderBudget);
    page.text = ensureTerminalPunctuation(`${normalizedLine} ${remainder}`.trim());
    applied.push(appliedKey);
  };

  for (const entry of outline) {
    const pageIndex = entry.page - 1;
    const page = pages[pageIndex];
    if (!page) continue;

    if (page.beat_tag !== entry.beatTag) {
      page.beat_tag = entry.beatTag;
      applied.push(`beat_tag:p${entry.page}`);
    }

    if (page.text) {
      const cleaned = replaceBannedReassurance(page.text, locale);
      if (cleaned !== normalizeSpaces(page.text)) {
        page.text = cleaned;
        applied.push(`reassurance:p${entry.page}`);
      }
    }

    const lowerText = String(page.text ?? "").toLowerCase();
    const expectsObstacle = symbolPair.obstaclePages.includes(entry.page);
    const expectsDirection = symbolPair.directionPages.includes(entry.page);
    if (expectsObstacle && !obstacleTokens.some((token) => lowerText.includes(token))) {
      const insertion = buildSymbolInsertionLine({
        locale,
        symbol: symbolPair.obstacle,
        kind: "obstacle"
      });
      if (insertion) {
        const budget = Math.max(0, profile.maxWordsPerSpread - 6);
        if (countWords(page.text ?? "") > budget) {
          page.text = trimToWordCount(page.text ?? "", budget);
        }
        page.text = ensureTerminalPunctuation(`${page.text ?? ""} ${insertion}`);
        if (!String(page.text ?? "").toLowerCase().includes(symbolPair.obstacle.toLowerCase())) {
          page.text = ensureTerminalPunctuation(`${page.text ?? ""} ${insertion}`);
        }
        applied.push(`symbol_obstacle:p${entry.page}`);
      }
    }
    if (expectsDirection && !directionTokens.some((token) => lowerText.includes(token))) {
      const insertion = buildSymbolInsertionLine({
        locale,
        symbol: symbolPair.direction,
        kind: "direction"
      });
      if (insertion) {
        const budget = Math.max(0, profile.maxWordsPerSpread - 6);
        if (countWords(page.text ?? "") > budget) {
          page.text = trimToWordCount(page.text ?? "", budget);
        }
        page.text = ensureTerminalPunctuation(`${page.text ?? ""} ${insertion}`);
        if (!String(page.text ?? "").toLowerCase().includes(symbolPair.direction.toLowerCase())) {
          page.text = ensureTerminalPunctuation(`${page.text ?? ""} ${insertion}`);
        }
        applied.push(`symbol_direction:p${entry.page}`);
      }
    }

    if (page.text) {
      const words = countWords(page.text);
      if (words > profile.maxWordsPerSpread) {
        page.text = trimToWordCount(page.text, profile.maxWordsPerSpread);
        applied.push(`trimmed:p${entry.page}`);
      }
    }
  }

  for (const entry of outline) {
    const summaryIndex = entry.page - 1;
    const summary = summaries[summaryIndex];
    if (!summary) continue;
    if (summary.beat_tag !== entry.beatTag) {
      summary.beat_tag = entry.beatTag;
      applied.push(`summary_beat_tag:p${entry.page}`);
    }
  }

  const doubtPages = pages.filter((page) => page.page >= 7 && page.page <= 9);
  if (doubtPages.length) {
    const hasHesitation = doubtPages.some((page) =>
      includesAny(String(page.text ?? ""), HESITATION_MARKERS)
    );
    const hasFailedAttempt = doubtPages.some((page) =>
      includesAny(String(page.text ?? ""), FAILED_ATTEMPT_MARKERS)
    );
    if (!hasFailedAttempt) {
      const target = pages.find((page) => page.page === 7) ?? doubtPages[0];
      if (target) {
        const base = normalizeSpaces(String(target.text ?? ""));
        let next = base ? `${base} ${pack.failedAttempt}` : pack.failedAttempt;
        next = ensureTerminalPunctuation(next);
        if (countWords(next) > profile.maxWordsPerSpread) {
          next = trimToWordCount(next, profile.maxWordsPerSpread);
        }
        target.text = next;
        applied.push(`failed_attempt:p${target.page}`);
      }
    }
    if (!hasHesitation) {
      const target = pages.find((page) => page.page === 9) ?? doubtPages[doubtPages.length - 1];
      if (target) {
        const base = normalizeSpaces(String(target.text ?? ""));
        let next = base ? `${base} ${pack.hesitation}` : pack.hesitation;
        next = ensureTerminalPunctuation(next);
        if (countWords(next) > profile.maxWordsPerSpread) {
          next = trimToWordCount(next, profile.maxWordsPerSpread);
        }
        target.text = next;
        applied.push(`hesitation:p${target.page}`);
      }
    }
  }

  const resolutionPage = pages.find((page) => page.page === STORY_RESOLUTION_PAGE) ?? pages[pages.length - 1];
  if (resolutionPage) {
    const endingText = pages
      .filter((page) => page.page >= STORY_RESOLUTION_PAGE)
      .map((page) => page.text ?? "")
      .join(" ")
      .toLowerCase();
    const hasEndingDirectionEcho = endingSymbolTokens.some((token) => endingText.includes(token));
    if (!hasEndingDirectionEcho) {
      const directionEcho = buildEndingDirectionEchoLine({
        locale,
        direction: symbolPair.direction,
        alternates: symbolPair.alternates,
        localePack: pack
      });
      const budget = Math.max(1, profile.maxWordsPerSpread - countWords(directionEcho));
      if (countWords(resolutionPage.text ?? "") > budget) {
        resolutionPage.text = trimToWordCount(resolutionPage.text ?? "", budget);
      }
      resolutionPage.text = ensureTerminalPunctuation(`${resolutionPage.text ?? ""} ${directionEcho}`);
      const lowerResolutionText = String(resolutionPage.text ?? "").toLowerCase();
      if (!endingSymbolTokens.some((token) => lowerResolutionText.includes(token))) {
        const fallbackEchoToken = symbolEchoForEnding(symbolPair.direction, symbolPair.alternates);
        resolutionPage.text = ensureTerminalPunctuation(
          `${resolutionPage.text ?? ""} ${fallbackEchoToken}.`
        );
      }
      applied.push(`ending_direction:p${resolutionPage.page}`);
    }

    const endingWithEcho = pages
      .filter((page) => page.page >= STORY_RESOLUTION_PAGE)
      .map((page) => page.text ?? "")
      .join(" ")
      .toLowerCase();
    const hasSubtleOpening = hasSubtleFutureOpening(endingWithEcho);
    if (!hasSubtleOpening) {
      const openingLine = pack.subtleOpening;
      const budget = Math.max(1, profile.maxWordsPerSpread - countWords(openingLine));
      if (countWords(resolutionPage.text ?? "") > budget) {
        resolutionPage.text = trimToWordCount(resolutionPage.text ?? "", budget);
      }
      resolutionPage.text = ensureTerminalPunctuation(`${resolutionPage.text ?? ""} ${openingLine}`);
      applied.push(`ending_opening:p${resolutionPage.page}`);
    }

    const lowerResolutionText = String(resolutionPage.text ?? "").toLowerCase();
    if (!endingSymbolTokens.some((token) => lowerResolutionText.includes(token)) && !hasDirectionCue(lowerResolutionText)) {
      resolutionPage.text = ensureTerminalPunctuation(
        `${resolutionPage.text ?? ""} Le meme repere revient encore: ${symbolPair.direction}.`
      );
      applied.push(`ending_direction_hard:p${resolutionPage.page}`);
    }
    if (!hasSubtleFutureOpening(resolutionPage.text ?? "")) {
      resolutionPage.text = ensureTerminalPunctuation(`${resolutionPage.text ?? ""} ${pack.subtleOpening}`);
      applied.push(`ending_opening_hard:p${resolutionPage.page}`);
    }
    resolutionPage.text = ensureMinimumWordCountOnPage({
      text: resolutionPage.text ?? "",
      minWords: profile.minWordsPerSpread,
      maxWords: profile.maxWordsPerSpread,
      locale,
      page: resolutionPage.page,
      directionSymbol: symbolPair.direction,
      subtleOpening: pack.subtleOpening,
      isResolution: true
    });
    applied.push(`ending_floor:p${resolutionPage.page}`);
  }

  for (const page of pages) {
    const words = countWords(page.text ?? "");
    if (words >= profile.minWordsPerSpread) continue;
    const next = ensureMinimumWordCountOnPage({
      text: page.text ?? "",
      minWords: profile.minWordsPerSpread,
      maxWords: profile.maxWordsPerSpread,
      locale,
      page: page.page,
      directionSymbol: symbolPair.direction,
      subtleOpening: pack.subtleOpening,
      isResolution: page.page === STORY_RESOLUTION_PAGE
    });
    if (next !== page.text) {
      page.text = next;
      applied.push(`min_words:p${page.page}`);
    }
  }

  const finalDoubtPages = pages.filter((page) => page.page >= 7 && page.page <= 9);
  const finalDoubtText = finalDoubtPages.map((page) => String(page.text ?? "")).join(" ");
  if (!includesAny(finalDoubtText, FAILED_ATTEMPT_MARKERS)) {
    const hardFailedAttemptLine = locale.startsWith("fr")
      ? "La premiere tentative echoue, le passage se bloque et l'enfant recule avant de reprendre appui."
      : "The first attempt fails, the passage closes in, and the child steps back before finding footing again.";
    const target = pages.find((page) => page.page === 7) ?? finalDoubtPages[0];
    if (target) {
      prependProtectedLine(target, hardFailedAttemptLine, `failed_attempt_hard:p${target.page}`);
    }
  }

  const finalEndingPage =
    pages.find((page) => page.page === STORY_RESOLUTION_PAGE) ?? pages[pages.length - 1];
  if (finalEndingPage) {
    const finalEndingText = String(finalEndingPage.text ?? "");
    const lowerEndingText = finalEndingText.toLowerCase();
    if (!endingSymbolTokens.some((token) => lowerEndingText.includes(token)) && !hasDirectionCue(lowerEndingText)) {
      prependProtectedLine(
        finalEndingPage,
        buildEndingDirectionEchoLine({
          locale,
          direction: symbolPair.direction,
          alternates: symbolPair.alternates,
          localePack: pack
        }),
        `ending_direction_hard_final:p${finalEndingPage.page}`
      );
    }
    if (!hasSubtleFutureOpening(finalEndingText)) {
      prependProtectedLine(
        finalEndingPage,
        pack.subtleOpening,
        `ending_opening_hard_final:p${finalEndingPage.page}`
      );
    }
  }

  for (const entry of outline) {
    const page = pages[entry.page - 1];
    if (!page) continue;
    const lowerText = String(page.text ?? "").toLowerCase();
    const expectsDirection = symbolPair.directionPages.includes(entry.page);
    const allowsSoftDirectionCue =
      input.aging.mode === "COCON" && entry.page <= 4 && hasDirectionCue(lowerText);
    if (
      expectsDirection &&
      !directionTokens.some((token) => lowerText.includes(token)) &&
      !allowsSoftDirectionCue
    ) {
      prependProtectedLine(
        page,
        buildSymbolInsertionLine({
          locale,
          symbol: symbolPair.direction,
          kind: "direction"
        }),
        `symbol_direction_hard_final:p${page.page}`
      );
    }
    const expectsObstacle = symbolPair.obstaclePages.includes(entry.page);
    if (expectsObstacle && !obstacleTokens.some((token) => lowerText.includes(token))) {
      prependProtectedLine(
        page,
        buildSymbolInsertionLine({
          locale,
          symbol: symbolPair.obstacle,
          kind: "obstacle"
        }),
        `symbol_obstacle_hard_final:p${page.page}`
      );
    }
  }

  for (const page of pages) {
    const reservedLines: string[] = [];
    if (symbolPair.directionPages.includes(page.page)) {
      reservedLines.push(
        buildSymbolInsertionLine({
          locale,
          symbol: symbolPair.direction,
          kind: "direction"
        })
      );
    }
    if (symbolPair.obstaclePages.includes(page.page)) {
      reservedLines.push(
        buildSymbolInsertionLine({
          locale,
          symbol: symbolPair.obstacle,
          kind: "obstacle"
        })
      );
    }
    if (page.page >= 7 && page.page <= 9) {
      reservedLines.push(hardFailedAttemptLine);
    }
    if (page.page === STORY_RESOLUTION_PAGE) {
      reservedLines.push(
        buildEndingDirectionEchoLine({
          locale,
          direction: symbolPair.direction,
          alternates: symbolPair.alternates,
          localePack: pack
        }),
        pack.subtleOpening
      );
    }
    const next = ensureMinimumWordCountOnPage({
      text: page.text ?? "",
      minWords: profile.minWordsPerSpread,
      maxWords: profile.maxWordsPerSpread,
      locale,
      page: page.page,
      directionSymbol: symbolPair.direction,
      subtleOpening: pack.subtleOpening,
      isResolution: page.page === STORY_RESOLUTION_PAGE,
      reservedLines
    });
    if (next !== page.text) {
      page.text = next;
      applied.push(`min_words_final:p${page.page}`);
    }
  }

  for (const page of pages) {
    const lowerText = String(page.text ?? "").toLowerCase();
    if (page.page >= 7 && page.page <= 9 && !includesAny(lowerText, FAILED_ATTEMPT_MARKERS)) {
      prependProtectedLine(page, hardFailedAttemptLine, `failed_attempt_guard_final:p${page.page}`);
    }
    if (
      symbolPair.obstaclePages.includes(page.page) &&
      !obstacleTokens.some((token) => lowerText.includes(token))
    ) {
      prependProtectedLine(
        page,
        buildSymbolInsertionLine({
          locale,
          symbol: symbolPair.obstacle,
          kind: "obstacle"
        }),
        `symbol_obstacle_guard_final:p${page.page}`
      );
    }
    if (page.page === STORY_RESOLUTION_PAGE) {
      if (!endingSymbolTokens.some((token) => lowerText.includes(token)) && !hasDirectionCue(lowerText)) {
        prependProtectedLine(
          page,
          buildEndingDirectionEchoLine({
            locale,
            direction: symbolPair.direction,
            alternates: symbolPair.alternates,
            localePack: pack
          }),
          `ending_direction_guard_final:p${page.page}`
        );
      }
      if (!hasSubtleFutureOpening(lowerText)) {
        prependProtectedLine(page, pack.subtleOpening, `ending_opening_guard_final:p${page.page}`);
      }
    }
  }

  // Fallback safety: if any page lacks a valid beat_tag, set by outline index.
  outline.forEach((entry, idx) => {
    const page = pages[idx];
    if (!page) return;
    if (!page.beat_tag || page.beat_tag !== entry.beatTag) {
      page.beat_tag = entry.beatTag;
      applied.push(`beat_tag_index:p${entry.page}`);
    }
    const summary = summaries[idx];
    if (summary && summary.beat_tag !== entry.beatTag) {
      summary.beat_tag = entry.beatTag;
      applied.push(`summary_beat_tag_index:p${entry.page}`);
    }
  });

  return {
    story: {
      ...story,
      pages,
      page_summaries: summaries
    },
    applied
  };
}

export function enforceStoryEngineV2(story: StoryOutput, input: GenerationInputV1): StoryOutput {
  const profile = ageProfile(input.child.age);
  const locale = resolveLocale(input);
  const pack = localePack(locale);
  const hardFailedAttemptLine = locale.startsWith("fr")
    ? "La premiere tentative echoue, le passage se bloque et l'enfant recule avant de reprendre appui."
    : "The first attempt fails, the passage closes in, and the child steps back before finding footing again.";
  const symbol = resolveCentralSymbol(input);
  const world = String(input.narrative.universeCategory ?? "story world")
    .trim()
    .toLowerCase();
  const outline = getStrictOutline24(story.climax_pages.length || input.book.climaxPagesCount, symbol);
  const fearMotif = resolveFearMotif(input);
  const passionMotifs = resolvePassionMotifs(input);
  const anchorMotif = resolveAnchorMotif(input);
  const motifPlan = resolveMotifPlan(input, outline);
  const anchors = resolveNormalizedAnchors(input);
  const anchorPlan = planAnchors(
    outline.map((entry) => ({ page: entry.page, narrativeBeat: entry.narrativeBeat }))
  );
  const symbolPair = resolveSymbolPair(symbol);
  const resolvedTitle = resolveStoryTitle({
    candidate: story.title,
    input,
    locale
  });
  const obstacleSymbolPages = new Set(symbolPair.obstaclePages.map((page) => clamp(page, 1, STORY_TOTAL_PAGES)));
  const directionSymbolPages = new Set(symbolPair.directionPages.map((page) => clamp(page, 1, STORY_TOTAL_PAGES)));
  const symbolExplainPattern = /\bsymbolise|symbolize|represente|represents|signifie|means\b/gi;
  const endingSymbolEcho = symbolEchoForEnding(symbolPair.direction, symbolPair.alternates);
  const summaryByPage = new Map(story.page_summaries.map((summary) => [summary.page, summary]));
  const pageByNumber = new Map(story.pages.map((page) => [page.page, page]));
  const refugePlan = anchors.refugePhrase
    ? {
        failurePage: anchorPlan.refugePages.failure,
        decisionPage: anchorPlan.refugePages.decision,
        resolutionPage: anchorPlan.refugePages.resolution ?? STORY_RESOLUTION_PAGE
      }
    : null;
  const refugeKindByPage = new Map<number, "failure" | "decision" | "resolution">();
  if (refugePlan) {
    refugeKindByPage.set(refugePlan.failurePage, "failure");
    refugeKindByPage.set(refugePlan.decisionPage, "decision");
    refugeKindByPage.set(refugePlan.resolutionPage, "resolution");
  }
  const anchorVoiceLineByPage = new Map<number, string>();
  if (anchorMotif.anchorName && anchorPlan.imaginaryVoice.pages.length) {
    anchorPlan.imaginaryVoice.pages.forEach((page, index) => {
      const voice = anchorMotif.anchorVoiceLines[index % anchorMotif.anchorVoiceLines.length];
      if (voice) anchorVoiceLineByPage.set(page, voice);
    });
  }
  const fearMomentByPage = new Map<number, "failure" | "decision" | "climax" | "resolution">([
    [motifPlan.fear.failurePage, "failure"],
    [motifPlan.fear.decisionPage, "decision"],
    [motifPlan.fear.climaxPage, "climax"],
    [motifPlan.fear.resolutionPage, "resolution"]
  ]);
  const passionMomentLinesByPage = new Map<number, string[]>();
  motifPlan.passions.forEach((placement, index) => {
    const passion = passionMotifs[index];
    if (!passion) return;
    const intro = buildPassionMomentLine({ moment: "intro", locale, passion });
    const utility = buildPassionMomentLine({ moment: "utility", locale, passion });
    const callback = buildPassionMomentLine({ moment: "callback", locale, passion });
    for (const [page, line] of [
      [placement.introPage, intro],
      [placement.utilityPage, utility],
      [placement.callbackPage, callback]
    ] as const) {
      const key = Math.max(1, Math.min(STORY_TOTAL_PAGES, page));
      if (!passionMomentLinesByPage.has(key)) passionMomentLinesByPage.set(key, []);
      passionMomentLinesByPage.get(key)!.push(line);
    }
  });
  let parentNameMentions = 0;
  let refugeMentions = 0;
  let doudouNameMentions = 0;
  let animalNameMentions = 0;
  let obstacleSymbolMentions = 0;
  let directionSymbolMentions = 0;

  const pages = outline.map((entry) => {
    const existing = pageByNumber.get(entry.page);
    const sourceText = stripTitleFromNarrativeText(
      sanitizeNarrativeText(
        existing?.text ??
          `Page ${entry.page} in the ${phaseLabel(entry.phase)} phase keeps the story moving.`,
        locale
      ).text ||
        `Page ${entry.page} in the ${phaseLabel(entry.phase)} phase keeps the story moving.`,
      resolvedTitle
    );
    let text = anchors.refugePhrase ? removeLiteralOccurrences(sourceText, anchors.refugePhrase) : sourceText;
    if (anchors.parentName) {
      text = removeLiteralOccurrences(text, anchors.parentName);
    }
    if (anchors.doudouName) {
      text = removeLiteralOccurrences(text, anchors.doudouName);
    }
    if (anchors.animalName) {
      text = removeLiteralOccurrences(text, anchors.animalName);
    }
    if (anchorMotif.anchorName) {
      text = removeLiteralOccurrences(text, anchorMotif.anchorName);
    }

    text = enforceWordRange({
      text,
      minWords: profile.minWordsPerSpread,
      maxWords: profile.maxWordsPerSpread,
      entry,
      world,
      symbol,
      profile,
      localePack: pack,
      locale
    });

    if (entry.narrativeBeat === "FAILED_ATTEMPT" && !text.toLowerCase().includes("attempt")) {
      text = ensureTerminalPunctuation(`${text} ${pack.failedAttempt}`);
    }
    if (entry.page === 9 && !includesAny(text.toLowerCase(), DOUBT_MARKERS)) {
      text = ensureTerminalPunctuation(`${text} ${pack.hesitation}`);
    }
    if (
      profile.requireContradictoryThought &&
      entry.internalTurn &&
      !/i want to[\s\S]{0,80}but|je veux[\s\S]{0,80}mais|one thought says/i.test(text)
    ) {
      text = ensureTerminalPunctuation(`${text} ${pack.contradiction}`);
    }
    if (entry.narrativeBeat === "DECISION" && !DECISION_MARKERS.some((marker) => text.toLowerCase().includes(marker))) {
      text = ensureTerminalPunctuation(`${text} ${pack.decision}`);
    }
    if (entry.narrativeBeat === "NUANCED_RESOLUTION") {
      const lowerResolution = text.toLowerCase();
      const hasSymbolEcho =
        lowerResolution.includes(symbolPair.obstacle.toLowerCase()) ||
        lowerResolution.includes(symbolPair.direction.toLowerCase()) ||
        symbolPair.alternates.some((alternate) => lowerResolution.includes(alternate.toLowerCase())) ||
        (input.aging.mode === "COCON" && hasDirectionCue(lowerResolution));
      if (!hasSymbolEcho) {
        text = ensureTerminalPunctuation(
          `${text} ${buildEndingDirectionEchoLine({
            locale,
            direction: symbolPair.direction,
            alternates: symbolPair.alternates,
            localePack: pack
          })}`
        );
      }
      if (!/fear does not vanish|peur ne disparait pas/i.test(text)) {
        text = ensureTerminalPunctuation(`${text} ${pack.nuancedEnding}`);
      }
      if (!hasSubtleFutureOpening(text)) {
        text = ensureTerminalPunctuation(`${text} ${pack.subtleOpening}`);
      }
    }

    text = text.replace(symbolExplainPattern, "");

    const pinnedLines: string[] = [];
    const refugeKind = refugeKindByPage.get(entry.page);
    let includeParentName = false;
    if (anchors.refugePhrase && refugeKind) {
      includeParentName = refugeKind === "decision" && !!anchors.parentName && parentNameMentions < 1;
      pinnedLines.push(buildRefugeInsertionLine({
        kind: refugeKind,
        locale,
        refugePhrase: anchors.refugePhrase,
        parentDisplayName: includeParentName ? anchors.parentName : null
      }));
    } else if (
      !anchors.refugePhrase &&
      entry.page === motifPlan.fear.decisionPage &&
      anchors.parentName &&
      parentNameMentions < 1
    ) {
      if (locale.startsWith("fr")) {
        pinnedLines.push(`${anchors.parentName} reste un repere discret dans ce choix.`);
      } else {
        pinnedLines.push(`${anchors.parentName} remains a quiet reference in this choice.`);
      }
      includeParentName = true;
    }

    const fearMoment = fearMomentByPage.get(entry.page);
    if (fearMoment) {
      pinnedLines.push(
        buildFearMomentLine({
          moment: fearMoment,
          locale,
          fear: fearMotif,
          concise: profile.maxWordsPerSpread <= 70
        })
      );
    }

    const passionLines = passionMomentLinesByPage.get(entry.page) ?? [];
    if (passionLines.length) {
      pinnedLines.push(...passionLines);
    }

    if (anchorMotif.anchorName) {
      const voiceLine = anchorVoiceLineByPage.get(entry.page);
      if (voiceLine) {
        pinnedLines.push(
          buildAnchorVoiceInterventionLine({
            locale,
            voiceLine
          })
        );
      }
    }

    if (obstacleSymbolPages.has(entry.page) && obstacleSymbolMentions < 3) {
      if (locale.startsWith("fr")) {
        pinnedLines.push(`${symbolPair.obstacle} reste en lisiere de la scene.`);
      } else {
        pinnedLines.push(`${symbolPair.obstacle} stays at the edge of the scene.`);
      }
      obstacleSymbolMentions += 1;
    }
    if (directionSymbolPages.has(entry.page) && directionSymbolMentions < 3) {
      const endingUsesDirection =
        entry.page === STORY_RESOLUTION_PAGE &&
        endingSymbolEcho.toLowerCase() === symbolPair.direction.toLowerCase();
      if (!endingUsesDirection) {
        if (locale.startsWith("fr")) {
          pinnedLines.push(`Un repere demeure: ${symbolPair.direction}.`);
        } else {
          pinnedLines.push(`A steady landmark remains: ${symbolPair.direction}.`);
        }
        directionSymbolMentions += 1;
      }
    }
    if (entry.page === STORY_RESOLUTION_PAGE) {
      pinnedLines.push(`*${endingSymbolEcho}*`);
    }

    const companionMentionQuota = profile.maxWordsPerSpread <= 70 ? 1 : 2;
    let companionMentionsOnPage = 0;

    if (anchors.doudouName) {
      if (
        anchorPlan.doudouNamePages.includes(entry.page) &&
        doudouNameMentions < 3 &&
        companionMentionsOnPage < companionMentionQuota
      ) {
        if (entry.page === anchorPlan.doudouNamePages[0]) {
          pinnedLines.push(
            buildAnchorIntroLine({
              locale,
              anchorName: anchors.doudouName,
              anchorKind: "doudou"
            })
          );
        } else if (entry.page === anchorPlan.doudouNamePages[2]) {
          pinnedLines.push(
            buildAnchorCallbackLine({
              locale,
              anchorName: anchors.doudouName
            })
          );
        } else {
          if (locale.startsWith("fr")) {
            pinnedLines.push(`${anchors.doudouName} suit le rythme du heros, en silence.`);
          } else {
            pinnedLines.push(`${anchors.doudouName} keeps pace with the hero in quiet support.`);
          }
        }
        doudouNameMentions += 1;
        companionMentionsOnPage += 1;
      }
    }

    if (anchors.animalName) {
      if (
        anchorPlan.animalNamePages.includes(entry.page) &&
        animalNameMentions < 3 &&
        companionMentionsOnPage < companionMentionQuota
      ) {
        if (entry.page === anchorPlan.animalNamePages[0]) {
          pinnedLines.push(
            buildAnchorIntroLine({
              locale,
              anchorName: anchors.animalName,
              anchorKind: "animal"
            })
          );
        } else if (entry.page === anchorPlan.animalNamePages[2]) {
          pinnedLines.push(
            buildAnchorCallbackLine({
              locale,
              anchorName: anchors.animalName
            })
          );
        } else {
          if (locale.startsWith("fr")) {
            pinnedLines.push(`${anchors.animalName} observe, et le heros avance d'un pas.`);
          } else {
            pinnedLines.push(`${anchors.animalName} watches quietly as the hero takes one step.`);
          }
        }
        animalNameMentions += 1;
        companionMentionsOnPage += 1;
      }
    }

    text = sanitizeReassuranceLoops(text, locale);
    text = enforceWordRange({
      text,
      minWords: profile.minWordsPerSpread,
      maxWords: profile.maxWordsPerSpread,
      entry,
      world,
      symbol,
      profile,
      localePack: pack,
      locale
    });

    if (pinnedLines.length) {
      const pinnedText = pinnedLines.join(" ");
      const pinnedWords = countWords(pinnedText);
      const maxBaseWords = Math.max(1, profile.maxWordsPerSpread - pinnedWords);
      const minBaseWords = Math.max(1, profile.minWordsPerSpread - pinnedWords);
      let baseText = text;
      if (countWords(baseText) > maxBaseWords) {
        baseText = trimToWordCount(baseText, maxBaseWords);
      }
      if (countWords(baseText) < minBaseWords) {
        baseText = enforceWordRange({
          text: baseText,
          minWords: minBaseWords,
          maxWords: maxBaseWords,
          entry,
          world,
          symbol,
          profile,
          localePack: pack,
          locale
        });
      }
      text = ensureTerminalPunctuation(`${baseText} ${pinnedText}`);
      if (includeParentName) parentNameMentions += 1;
      if (refugeKind) refugeMentions += 1;
    }

    if (entry.narrativeBeat === "NUANCED_RESOLUTION") {
      if (!/another dawn|autre aube|tomorrow|demain/i.test(text)) {
        const openingWords = countWords(pack.subtleOpening);
        const maxBaseWords = Math.max(1, profile.maxWordsPerSpread - openingWords);
        let baseText = text;
        if (countWords(baseText) > maxBaseWords) {
          baseText = trimToWordCount(baseText, maxBaseWords);
        }
        text = ensureTerminalPunctuation(`${baseText} ${pack.subtleOpening}`);
      }
    }

    return {
      page: entry.page,
      text,
      secondary_echo: existing?.secondary_echo ?? null,
      beat_tag: entry.beatTag,
      sceneIntent: entry.narrativeBeat,
      secondaryCharacters: Array.isArray((existing as any)?.secondaryCharacters)
        ? (existing as any).secondaryCharacters
        : [],
      externalChallenge:
        (existing as any)?.externalChallenge ??
        `External challenge evolves through ${phaseLabel(entry.phase)} (${entry.pace.toLowerCase()} pace).`,
      internalChallenge:
        (existing as any)?.internalChallenge ??
        `Internal challenge moves through ${entry.narrativeBeat.toLowerCase().replace(/_/g, " ")}.`
    };
  });

  if (anchors.refugePhrase && refugeMentions === 0 && pages.length >= STORY_TOTAL_PAGES && refugePlan) {
    const fallbackPage = refugePlan.resolutionPage;
    const index = Math.max(0, Math.min(pages.length - 1, fallbackPage - 1));
    const line = buildRefugeInsertionLine({
      kind: "resolution",
      locale,
      refugePhrase: anchors.refugePhrase,
      parentDisplayName: null
    });
    const page = pages[index];
    page.text = ensureTerminalPunctuation(`${removeLiteralOccurrences(page.text, anchors.refugePhrase)} ${line}`);
  }

  if (anchors.parentName && parentNameMentions === 0 && pages.length >= motifPlan.fear.decisionPage) {
    const decisionIndex = Math.max(0, Math.min(pages.length - 1, motifPlan.fear.decisionPage - 1));
    const decisionPage = pages[decisionIndex];
    const fallbackLine = locale.startsWith("fr")
      ? `${anchors.parentName} revient en memoire comme un repere simple.`
      : `${anchors.parentName} returns in memory as a simple point of support.`;
    decisionPage.text = ensureTerminalPunctuation(
      `${removeLiteralOccurrences(decisionPage.text, anchors.parentName)} ${fallbackLine}`
    );
  }

  capLiteralMentionsAcrossPages(pages, fearMotif.label, 2);
  for (const passion of passionMotifs) {
    capLiteralMentionsAcrossPages(pages, passion.label, 2);
  }
  if (anchors.refugePhrase) {
    capLiteralMentionsAcrossPages(pages, anchors.refugePhrase, 3);
  }
  if (anchors.parentName) {
    capLiteralMentionsAcrossPages(pages, anchors.parentName, 2);
  }
  if (anchors.doudouName) {
    capLiteralMentionsAcrossPages(pages, anchors.doudouName, 3);
  }
  if (anchors.animalName) {
    capLiteralMentionsAcrossPages(pages, anchors.animalName, 3);
  }
  if (anchorMotif.anchorName) {
    capLiteralMentionsAcrossPages(pages, anchorMotif.anchorName, 3);
  }
  capLiteralMentionsAcrossPages(pages, symbolPair.obstacle, 3);
  capLiteralMentionsAcrossPages(pages, symbolPair.direction, 3);

  for (const page of pages) {
    const lowerText = String(page.text ?? "").toLowerCase();
    if (
      directionSymbolPages.has(page.page) &&
      !lowerText.includes(symbolPair.direction.toLowerCase()) &&
      !(input.aging.mode === "COCON" && page.page <= 4 && hasDirectionCue(lowerText))
    ) {
      page.text = ensureTerminalPunctuation(
        `${page.text ?? ""} ${buildSymbolInsertionLine({
          locale,
          symbol: symbolPair.direction,
          kind: "direction"
        })}`
      );
    }
    const reservedLines: string[] = [];
    if (directionSymbolPages.has(page.page)) {
      reservedLines.push(
        buildSymbolInsertionLine({
          locale,
          symbol: symbolPair.direction,
          kind: "direction"
        })
      );
    }
    if (obstacleSymbolPages.has(page.page)) {
      reservedLines.push(
        buildSymbolInsertionLine({
          locale,
          symbol: symbolPair.obstacle,
          kind: "obstacle"
        })
      );
    }
    if (page.page >= 7 && page.page <= 9) {
      reservedLines.push(hardFailedAttemptLine);
    }
    if (page.page === STORY_RESOLUTION_PAGE) {
      reservedLines.push(
        buildEndingDirectionEchoLine({
          locale,
          direction: symbolPair.direction,
          alternates: symbolPair.alternates,
          localePack: pack
        }),
        pack.subtleOpening
      );
    }
    page.text = ensureMinimumWordCountOnPage({
      text: page.text ?? "",
      minWords: profile.minWordsPerSpread,
      maxWords: profile.maxWordsPerSpread,
      locale,
      page: page.page,
      directionSymbol: symbolPair.direction,
      subtleOpening: pack.subtleOpening,
      isResolution: page.page === STORY_RESOLUTION_PAGE,
      reservedLines
    });
  }

  const page_summaries = outline.map((entry) => {
    const existing = summaryByPage.get(entry.page);
    const mustInclude = sanitizeMustInclude(existing?.must_include);
    const withSymbol = entry.symbolCue
      ? Array.from(new Set<MustIncludeToken>([...mustInclude, "MAGIC_SYMBOL"]))
      : mustInclude;
    const finalMustInclude: MustIncludeToken[] = ["HERO", "FINAL_BADGE", "MAGIC_SYMBOL"];
    return {
      page: entry.page,
      beat_tag: entry.beatTag,
      short_summary:
        existing?.short_summary?.trim() || buildSummaryForEntry(entry, symbol),
      must_include: entry.page >= STORY_RESOLUTION_PAGE ? finalMustInclude : withSymbol
    };
  });

  const climax_pages = resolveClimaxPages(story.climax_pages.length || input.book.climaxPagesCount);

  return {
    ...story,
    title: resolvedTitle,
    age_mode: input.aging.mode,
    pages,
    page_summaries,
    climax_pages,
    book: {
      ...story.book,
      total_pages: STORY_TOTAL_PAGES,
      climax_pages_count: climax_pages.length
    }
  };
}
