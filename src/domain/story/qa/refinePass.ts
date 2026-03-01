import type { GenerationInputV1 } from "../../generation/generationInput.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import { syncCompatTextIntoScenes } from "../../generation/storyOutput.schema.js";
import type { LLMProvider } from "../../../providers/llm/factory.js";
import { ageProfile } from "../ageProfile.js";
import { normalizeAnchors, normalizeFear, normalizePassions } from "../motifs/normalize.js";
import { planMotifs } from "../motifs/plan.js";
import { planAnchors } from "../motifs/anchorsPlan.js";
import { normalizeAnchorsFromGenerationInput } from "../inputs/normalizeAnchors.js";
import { buildRefugeInsertionLine } from "../refuge.js";
import {
  QA_MAX_PAGE_CHARS,
  QA_MAX_PAGES_TO_FIX,
  QA_REFINE_MAX_OUTPUT_TOKENS,
  QA_REFINE_MODEL,
  QA_MAX_TOTAL_CHARS,
  QA_REFINE_MAX_DELTA_PERCENT
} from "./config.js";
import type { AuditIssue } from "./auditPass.js";
import { countWords, replaceBannedPhrases, type StoryQaIssue } from "./validators.js";
import { sanitizeNarrativeText } from "../sanitize/sanitizePageText.js";
import {
  getArchetypeBehaviorProfile,
  getUniverseCohesionProfile
} from "../universeArchetypeBinding.js";
import { buildStagePrompt } from "../../../lib/prompting/stagePrompt.js";
import { applyDeterministicFallbackPatches } from "./fallbackPatch.js";

function isLocalProseExpansionEnabled(): boolean {
  const explicit = String(process.env.LOCAL_PROSE_EXPANSION_ENABLED ?? "")
    .trim()
    .toLowerCase();
  if (explicit === "true" || explicit === "1" || explicit === "yes" || explicit === "on") {
    return true;
  }
  return String(process.env.ODYSSEY_SIM_MODE ?? "")
    .trim()
    .toLowerCase() === "true";
}

function clampPage(page: number): number {
  return Math.max(1, Math.min(24, Math.trunc(page)));
}

function normalizePageToStory(page: number, storyPageCount: number): number {
  const total = Math.max(1, Math.min(24, Math.trunc(storyPageCount || 12)));
  const safe = clampPage(page);
  if (safe <= total) return safe;
  return Math.max(1, Math.min(total, Math.ceil((safe * total) / 24)));
}

function normalizeText(text: string): string {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

function ensureEndPunctuation(text: string): string {
  const next = normalizeText(text);
  if (!next) return next;
  if (/[.!?]$/.test(next)) return next;
  return `${next}.`;
}

function splitSentences(text: string): string[] {
  return normalizeText(text)
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function removeLiteral(text: string, literal: string): string {
  const needle = String(literal ?? "").trim();
  if (!needle) return text;
  return normalizeText(String(text ?? "").replace(new RegExp(escapeRegex(needle), "gi"), ""));
}

function trimToWords(text: string, maxWords: number): string {
  if (maxWords <= 0) return "";
  const sentences = splitSentences(text);
  if (!sentences.length) return "";
  const kept: string[] = [];
  let total = 0;
  for (const sentence of sentences) {
    const words = countWords(sentence);
    if (total + words <= maxWords || kept.length === 0) {
      kept.push(sentence);
      total += words;
    } else {
      break;
    }
  }
  const merged = ensureEndPunctuation(kept.join(" "));
  if (countWords(merged) <= maxWords) return merged;
  const tokens = normalizeText(merged).split(/\s+/).filter(Boolean);
  const hardCapped: string[] = [];
  let words = 0;
  for (const token of tokens) {
    const tokenWords = countWords(token);
    if (tokenWords > 0 && words + tokenWords > maxWords) break;
    hardCapped.push(token);
    words += tokenWords;
  }
  return ensureEndPunctuation(hardCapped.join(" "));
}

function localePack(locale: string): {
  uncertaintyLine: string;
  symbolLine: (symbolName: string) => string;
  failureLine: string;
  decisionLine: string;
  nuancedEndingLine: string;
  subtleOpeningLine: string;
} {
  if (locale.startsWith("fr")) {
    return {
      uncertaintyLine: "La peur reste presente, mais l'enfant avance avec attention.",
      symbolLine: (symbolName: string) => `${symbolName} revient comme un repere discret dans la scene.`,
      failureLine: "La premiere tentative echoue, et l'enfant hesite un instant.",
      decisionLine: "L'enfant decide d'agir, sans attendre un sauvetage exterieur.",
      nuancedEndingLine: "La peur ne disparait pas: elle change de forme et devient gerable.",
      subtleOpeningLine: "Au loin, une autre aube laisse encore quelque chose a apprendre."
    };
  }
  return {
    uncertaintyLine: "Fear remains present, but the child keeps moving with care.",
    symbolLine: (symbolName: string) => `${symbolName} returns as a quiet landmark in the scene.`,
    failureLine: "The first attempt fails, and the child pauses in hesitation.",
    decisionLine: "The child decides to act, without waiting for outside rescue.",
    nuancedEndingLine: "Fear does not vanish; it changes shape and becomes navigable.",
    subtleOpeningLine: "Another dawn waits quietly, with more still to learn."
  };
}

function buildFearLine(
  locale: string,
  moment: "failure" | "decision" | "climax" | "resolution",
  trigger: string,
  action: string
): string {
  if (locale.startsWith("fr")) {
    if (moment === "failure") return `Le declencheur revient: ${trigger}. L'enfant hesite et veut s'arreter, puis choisit ${action}.`;
    if (moment === "decision") return `L'enfant decide d'agir et ${action}, sans promesse facile.`;
    if (moment === "climax") return `Sous pression, ${action} reste un geste concret et utile.`;
    return `La peur reste presente, mais ${action} aide a avancer.`;
  }
  if (moment === "failure") return `The trigger returns: ${trigger}. The child wants to stop for a moment, then chooses to ${action}.`;
  if (moment === "decision") return `The child decides to act and ${action}, without easy promises.`;
  if (moment === "climax") return `Under pressure, ${action} stays concrete and useful.`;
  return `Fear remains present, but ${action} helps the child keep moving.`;
}

function buildPassionLine(
  locale: string,
  moment: "intro" | "utility" | "callback",
  motif: { objects: [string, string]; microActions: [string, string]; metaphors: [string, string] }
): string {
  if (locale.startsWith("fr")) {
    if (moment === "intro") return `Un objet discret apparait: ${motif.objects[0]}.`;
    if (moment === "utility") return `Au bon moment, l'enfant ${motif.microActions[0]} avec ${motif.objects[1]}.`;
    return `En echo final, ${motif.metaphors[0]}.`;
  }
  if (moment === "intro") return `A subtle object appears: ${motif.objects[0]}.`;
  if (moment === "utility") return `At the key moment, the child ${motif.microActions[0]} with ${motif.objects[1]}.`;
  return `As a final echo, ${motif.metaphors[0]}.`;
}

function buildAnchorVoiceIntervention(locale: string, line: string): string {
  if (locale.startsWith("fr")) return `Dans son imagination, *${line}*.`;
  return `In imagination, *${line}*.`;
}

function trimItalicLines(text: string, maxItalics: number): string {
  let count = 0;
  return String(text ?? "").replace(/\*([^*\n]+)\*/g, (_match, content) => {
    count += 1;
    if (count <= maxItalics) return `*${String(content).trim()}*`;
    return String(content).trim();
  });
}

function buildBudget(params: {
  originalWords: number;
  profileMin: number;
  profileMax: number;
  deltaPercent: number;
}): { minWords: number; maxWords: number } {
  const delta = Math.max(0, params.deltaPercent) / 100;
  const deltaMin = Math.max(1, Math.floor(params.originalWords * (1 - delta)));
  const deltaMax = Math.max(deltaMin, Math.ceil(params.originalWords * (1 + delta)));
  if (params.originalWords < params.profileMin) {
    return { minWords: params.profileMin, maxWords: params.profileMax };
  }
  if (params.originalWords > params.profileMax) {
    return { minWords: params.profileMin, maxWords: params.profileMax };
  }
  const minWords = Math.max(params.profileMin, deltaMin);
  const maxWords = Math.min(params.profileMax, deltaMax);
  if (minWords <= maxWords) return { minWords, maxWords };
  return { minWords: params.profileMin, maxWords: params.profileMax };
}

function expandText(
  text: string,
  minWords: number,
  addSentence: (index: number) => string
): string {
  let next = ensureEndPunctuation(text);
  let words = countWords(next);
  let index = 0;
  while (words < minWords && index < 20) {
    next = ensureEndPunctuation(`${next} ${addSentence(index)}`);
    words = countWords(next);
    index += 1;
  }
  return next;
}

function applyWordBudget(
  text: string,
  minWords: number,
  maxWords: number,
  addSentence: (index: number) => string
): string {
  let next = ensureEndPunctuation(text);
  if (countWords(next) > maxWords) {
    next = trimToWords(next, maxWords);
  }
  if (countWords(next) < minWords) {
    next = expandText(next, minWords, addSentence);
  }
  if (countWords(next) > maxWords) {
    next = trimToWords(next, maxWords);
  }
  return next;
}

function buildContextualBudgetPadder(params: {
  locale: string;
  page: number;
  storyPageCount: number;
  symbolName: string;
  fearAction?: string | null;
  refugePhrase?: string | null;
  parentName?: string | null;
  doudouName?: string | null;
  animalName?: string | null;
  universeCue?: string;
  archetypeAction?: string;
  passionLines?: { intro: string; utility: string; callback: string }[];
}): (index: number) => string {
  const pack = localePack(params.locale);
  const candidates: string[] = [];
  const localeFr = params.locale.startsWith("fr");
  const symbolName = String(params.symbolName ?? "").trim();
  const fearAction = String(params.fearAction ?? "").trim();
  const refugePhrase = String(params.refugePhrase ?? "").trim();
  const universeCue = String(params.universeCue ?? "").trim();
  const archetypeAction = String(params.archetypeAction ?? "").trim();
  const hasCompanionCue = Boolean(
    String(params.doudouName ?? "").trim() ||
      String(params.animalName ?? "").trim() ||
      String(params.parentName ?? "").trim()
  );
  const stage = (() => {
    const last = Math.max(1, params.storyPageCount);
    if (params.page >= normalizePageToStory(23, last)) return "ending";
    if (params.page >= normalizePageToStory(19, last)) return "climax";
    if (params.page >= normalizePageToStory(17, last)) return "decision";
    if (params.page >= normalizePageToStory(11, last)) return "challenge";
    return "early";
  })();

  if (fearAction && (stage === "challenge" || stage === "decision" || stage === "climax" || stage === "ending")) {
    candidates.push(
      localeFr
        ? `L'enfant choisit de ${fearAction}, sans se presser.`
        : `The child chooses to ${fearAction} without rushing.`
    );
  }
  if (archetypeAction) {
    candidates.push(
      localeFr
        ? `Le geste reste concret: l'enfant choisit ${archetypeAction}.`
        : `The action stays concrete: the child chooses to ${archetypeAction}.`
    );
  }
  if (universeCue) {
    candidates.push(
      localeFr
        ? `Le decor repond par un detail utile: ${universeCue}.`
        : `The scene answers with a useful detail: ${universeCue}.`
    );
  }
  if (symbolName) {
    candidates.push(pack.symbolLine(symbolName));
  }
  if (hasCompanionCue) {
    candidates.push(
      localeFr
        ? "Un compagnon discret reste present dans la scene, sans prendre toute la place."
        : "A gentle companion cue stays visible in the scene without taking over the frame."
    );
  }
  if (refugePhrase) {
    candidates.push(
      localeFr
        ? "La phrase de refuge revient en memoire, sans effacer la peur."
        : "The refuge phrase returns to mind without erasing the fear."
    );
  }
  if (params.passionLines?.length) {
    const first = params.passionLines[0];
    if (stage === "early" && first.intro) candidates.push(first.intro);
    if ((stage === "challenge" || stage === "decision") && first.utility) candidates.push(first.utility);
    if ((stage === "climax" || stage === "ending") && first.callback) candidates.push(first.callback);
  }
  if (stage === "ending") {
    candidates.push(pack.nuancedEndingLine, pack.subtleOpeningLine);
  } else if (stage === "decision" || stage === "climax") {
    candidates.push(pack.decisionLine);
  } else if (stage === "challenge") {
    candidates.push(pack.failureLine);
  }
  candidates.push(pack.uncertaintyLine);

  const deduped = [...new Set(candidates.map((entry) => ensureEndPunctuation(entry)).filter(Boolean))];
  const offset = deduped.length ? params.page % deduped.length : 0;
  return (index: number) =>
    deduped[(index + offset) % Math.max(1, deduped.length)] ?? pack.uncertaintyLine;
}

function mergePageEdits(story: StoryOutput, edits: Array<{ page: number; text: string }>): StoryOutput {
  const editMap = new Map<number, string>();
  for (const edit of edits) {
    editMap.set(clampPage(edit.page), String(edit.text ?? ""));
  }
  const pages = story.pages.map((page) => {
    const nextText = editMap.get(page.page);
    if (!nextText) return page;
    return { ...page, text: nextText };
  });
  return syncCompatTextIntoScenes({ ...story, pages } as StoryOutput);
}

function applyPostRefineQaGuard(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  localIssues: StoryQaIssue[];
  scopePages?: number[];
}): { story: StoryOutput; patchedPages: number[] } {
  if (!params.localIssues.length) {
    return { story: params.story, patchedPages: [] };
  }
  const storyPageCount = params.story.pages.length;
  const normalizedIssues = params.localIssues.map((issue) => ({
    ...issue,
    page: normalizePageToStory(issue.page, storyPageCount)
  }));
  const scopedSet = Array.isArray(params.scopePages)
    ? new Set(
        params.scopePages
          .map((page) => normalizePageToStory(page, storyPageCount))
          .filter((page) => Number.isFinite(page))
      )
    : null;
  const crossPageCodes = new Set<StoryQaIssue["code"]>([
    "SYMBOL_MISSING_EARLY",
    "SYMBOL_LOW_OCCURRENCE",
    "SYMBOL_CONSECUTIVE",
    "SYMBOL_DIRECTION_LATE_MISSING",
    "SYMBOL_ENDING_ECHO_MISSING",
    "SYMBOL_EXPLAINED",
    "REFUGE_SEGMENT_MISSING",
    "REFUGE_PHRASE_COUNT_INVALID",
    "REFUGE_PHRASE_OVERUSED",
    "REFUGE_CONSECUTIVE",
    "PASSION_MOTIF_MISSING",
    "PASSION_LABEL_OVERUSED",
    "ANCHOR_ITALICS_COUNT_INVALID",
    "ANCHOR_ITALIC_TOO_LONG",
    "ANCHOR_ITALIC_TONE_DRIFT",
    "ANCHOR_ITALIC_SOLVING_VERB"
  ]);
  const scopedIssues = scopedSet
    ? normalizedIssues.filter((issue) => scopedSet.has(issue.page) || crossPageCodes.has(issue.code))
    : normalizedIssues;
  if (!scopedIssues.length) {
    return { story: params.story, patchedPages: [] };
  }
  const patched = applyDeterministicFallbackPatches({
    story: params.story,
    generationInput: params.generationInput,
    issues: scopedIssues
  });
  return {
    story: syncCompatTextIntoScenes(patched.story),
    patchedPages: patched.patchedPages
  };
}

function deterministicRefinePage(params: {
  page: number;
  text: string;
  profileMin: number;
  profileMax: number;
  locale: string;
  symbolName: string;
  localIssues: StoryQaIssue[];
  deltaPercent: number;
  fearTrigger?: string | null;
  fearAction?: string | null;
  passionLabels?: string[];
  passionLines?: { intro: string; utility: string; callback: string }[];
  refugePhrase?: string | null;
  parentName?: string | null;
  doudouName?: string | null;
  animalName?: string | null;
  refugePlanPages?: number[] | null;
  anchorName?: string | null;
  anchorVoiceLines?: string[];
  anchorVoicePages?: number[];
  anchorIntroPage?: number;
  anchorCallbackPage?: number;
  storyPageCount?: number;
  universeCue?: string;
  archetypeAction?: string;
}): string {
  const pack = localePack(params.locale);
  const storyPageCount = Math.max(1, Math.min(24, Math.trunc(params.storyPageCount ?? 24)));
  const codes = new Set(params.localIssues.map((issue) => issue.code));
  const symbolMustBePresent =
    codes.has("SYMBOL_MISSING_EARLY") ||
    codes.has("SYMBOL_LOW_OCCURRENCE") ||
    codes.has("SYMBOL_DIRECTION_LATE_MISSING");
  const refugePhrase = String(params.refugePhrase ?? "").trim();
  const parentName = String(params.parentName ?? "").trim();
  const doudouName = String(params.doudouName ?? "").trim();
  const animalName = String(params.animalName ?? "").trim();
  const anchorName = String(params.anchorName ?? "").trim();
  const anchorVoiceLines = Array.isArray(params.anchorVoiceLines) ? params.anchorVoiceLines : [];
  let next = replaceBannedPhrases(params.text, params.locale);
  if (
    codes.has("META_TEXT_LEAK") ||
    codes.has("LANGUAGE_LEAK_FR") ||
    codes.has("BADGE_REWARD_LEAK")
  ) {
    const sanitized = sanitizeNarrativeText(next, params.locale).text;
    next = sanitized || next;
  }
  if (codes.has("SYMBOL_EXPLAINED")) {
    next = next.replace(/\bsymbolise|symbolize|represente|represents|signifie|means\b/gi, "");
  }
  if (codes.has("SYMBOL_CONSECUTIVE")) {
    next = removeLiteral(next, params.symbolName);
  }
  if (codes.has("BANNED_REASSURANCE")) {
    next = ensureEndPunctuation(`${next} ${pack.uncertaintyLine}`);
  }
  if (codes.has("MISSING_FAILED_ATTEMPT")) {
    next = ensureEndPunctuation(`${next} ${pack.failureLine}`);
  }
  if (codes.has("MISSING_DECISION")) {
    next = ensureEndPunctuation(`${pack.decisionLine} ${next}`);
  }
  if (
    codes.has("SYMBOL_MISSING_EARLY") ||
    codes.has("SYMBOL_LOW_OCCURRENCE") ||
    codes.has("SYMBOL_DIRECTION_LATE_MISSING")
  ) {
    if (!next.toLowerCase().includes(params.symbolName.toLowerCase())) {
      next = ensureEndPunctuation(`${next} ${pack.symbolLine(params.symbolName)}`);
    }
  }
  if (codes.has("SYMBOL_ENDING_ECHO_MISSING") && params.page === storyPageCount) {
    const echo = params.symbolName.split(/\s+/).slice(0, 6).join(" ");
    next = ensureEndPunctuation(`${next} *${echo}*`);
  }
  if (codes.has("ENDING_FEAR_ERASED")) {
    next = ensureEndPunctuation(`${next} ${pack.nuancedEndingLine}`);
  }
  if (codes.has("ENDING_SUBTLE_OPENING_MISSING")) {
    next = ensureEndPunctuation(`${next} ${pack.subtleOpeningLine}`);
  }
  if (codes.has("FEAR_TRIGGER_MISSING")) {
    const fallbackFearAction = params.locale.startsWith("fr")
      ? "compter trois respirations"
      : "count three calm breaths";
    next = ensureEndPunctuation(
      `${buildFearLine(
        params.locale,
        "failure",
        params.fearTrigger ?? "the scene narrows",
        params.fearAction ?? fallbackFearAction
      )} ${next}`
    );
  }
  if (codes.has("FEAR_DECISION_ACTION_MISSING")) {
    const fallbackFearAction = params.locale.startsWith("fr")
      ? "compter trois respirations"
      : "count three calm breaths";
    const moment =
      params.page >= normalizePageToStory(19, storyPageCount) &&
      params.page <= normalizePageToStory(22, storyPageCount)
        ? "climax"
        : params.page >= normalizePageToStory(23, storyPageCount)
        ? "resolution"
        : "decision";
    next = ensureEndPunctuation(
      `${buildFearLine(
        params.locale,
        moment,
        params.fearTrigger ?? "the scene narrows",
        params.fearAction ?? fallbackFearAction
      )} ${next}`
    );
  }
  if (codes.has("PASSION_MOTIF_MISSING") && params.passionLines?.length) {
    const lineSet = params.passionLines[0];
    const line =
      params.page >= 23 ? lineSet.callback : params.page >= 13 ? lineSet.utility : lineSet.intro;
    next = ensureEndPunctuation(`${next} ${line}`);
  }
  if (codes.has("PASSION_LABEL_OVERUSED") && params.passionLabels?.length) {
    for (const label of params.passionLabels) {
      next = removeLiteral(next, label);
    }
  }
  if (codes.has("UNIVERSE_COHESION_WEAK") && params.universeCue) {
    if (params.locale.startsWith("fr")) {
      next = ensureEndPunctuation(`${next} Le decor reste concret: ${params.universeCue}.`);
    } else {
      next = ensureEndPunctuation(`${next} The world stays concrete: ${params.universeCue}.`);
    }
  }
  if (codes.has("ARCHETYPE_BEHAVIOR_GENERIC") && params.archetypeAction) {
    if (params.locale.startsWith("fr")) {
      next = ensureEndPunctuation(`${next} L'enfant choisit ${params.archetypeAction}.`);
    } else {
      next = ensureEndPunctuation(`${next} The child chooses to ${params.archetypeAction}.`);
    }
  }
  if (
    refugePhrase &&
    (codes.has("REFUGE_PHRASE_OVERUSED") ||
      codes.has("REFUGE_CONSECUTIVE") ||
      codes.has("REFUGE_PHRASE_COUNT_INVALID"))
  ) {
    next = removeLiteral(next, refugePhrase);
  }
  if (parentName && codes.has("PARENT_NAME_OVERUSED")) {
    next = removeLiteral(next, parentName);
  }
  if (doudouName && (codes.has("ANCHOR_NAME_OVERUSED") || codes.has("ANCHOR_NAME_CONSECUTIVE"))) {
    next = removeLiteral(next, doudouName);
  }
  if (animalName && (codes.has("ANCHOR_NAME_OVERUSED") || codes.has("ANCHOR_NAME_CONSECUTIVE"))) {
    next = removeLiteral(next, animalName);
  }
  if (refugePhrase && codes.has("REFUGE_SEGMENT_MISSING")) {
    const targetPages = Array.isArray(params.refugePlanPages) ? params.refugePlanPages : [];
    const isFailure =
      params.page >= normalizePageToStory(13, storyPageCount) &&
      params.page <= normalizePageToStory(16, storyPageCount);
    const isDecision =
      params.page >= normalizePageToStory(17, storyPageCount) &&
      params.page <= normalizePageToStory(18, storyPageCount);
    const isResolution =
      params.page >= normalizePageToStory(23, storyPageCount) &&
      params.page <= storyPageCount;
    let kind: "failure" | "decision" | "resolution" | null = null;
    if (isFailure) kind = "failure";
    else if (isDecision) kind = "decision";
    else if (isResolution) kind = "resolution";
    else if (targetPages[0] === params.page) kind = "failure";
    else if (targetPages[1] === params.page) kind = "decision";
    else if (targetPages[2] === params.page) kind = "resolution";
    if (kind) {
      const refugeLine = buildRefugeInsertionLine({
        kind,
        locale: params.locale,
        refugePhrase,
        parentDisplayName: kind === "decision" ? parentName : null
      });
      next = ensureEndPunctuation(`${next} ${refugeLine}`);
    }
  }
  if (
    parentName &&
    codes.has("PARENT_NAME_COUNT_INVALID") &&
    ((params.page >= 9 && params.page <= 11) ||
      (params.page >= normalizePageToStory(17, storyPageCount) &&
        params.page <= normalizePageToStory(18, storyPageCount))) &&
    !new RegExp(escapeRegex(parentName), "i").test(next)
  ) {
    if (params.locale.startsWith("fr")) {
      next = ensureEndPunctuation(`${parentName} reste un point de repere simple. ${next}`);
    } else {
      next = ensureEndPunctuation(`${parentName} remains a simple point of reference. ${next}`);
    }
  }
  if (anchorName && (codes.has("ANCHOR_NAME_OVERUSED") || codes.has("ANCHOR_NAME_CONSECUTIVE"))) {
    next = removeLiteral(next, anchorName);
  }
  if (
    anchorName &&
    (codes.has("ANCHOR_ITALICS_COUNT_INVALID") ||
      codes.has("ANCHOR_ITALIC_TOO_LONG") ||
      codes.has("ANCHOR_ITALIC_TONE_DRIFT") ||
      codes.has("ANCHOR_ITALIC_SOLVING_VERB"))
  ) {
    next = trimItalicLines(next, 0);
    const voiceLine = anchorVoiceLines[0] ?? (params.locale.startsWith("fr") ? "un pas doux suffit" : "one gentle step is enough");
    if ((params.anchorVoicePages ?? []).includes(params.page)) {
      next = ensureEndPunctuation(`${next} ${buildAnchorVoiceIntervention(params.locale, voiceLine)}`);
    }
  }
  if (anchorName && params.anchorIntroPage === params.page) {
    if (params.locale.startsWith("fr")) {
      next = ensureEndPunctuation(`${next} ${anchorName} reste pres de la main, discret.`);
    } else {
      next = ensureEndPunctuation(`${next} ${anchorName} stays close to the hand, quiet and steady.`);
    }
  }
  if (anchorName && params.anchorCallbackPage === params.page) {
    if (params.locale.startsWith("fr")) {
      next = ensureEndPunctuation(`${next} ${anchorName} reste la, sans un mot.`);
    } else {
      next = ensureEndPunctuation(`${next} ${anchorName} remains there, without words.`);
    }
  }

  const originalWords = Math.max(1, countWords(params.text));
  const budget = buildBudget({
    originalWords,
    profileMin: params.profileMin,
    profileMax: params.profileMax,
    deltaPercent: params.deltaPercent
  });
  const budgetPad = buildContextualBudgetPadder({
    locale: params.locale,
    page: params.page,
    storyPageCount,
    symbolName: params.symbolName,
    fearAction: params.fearAction,
    refugePhrase,
    parentName,
    doudouName,
    animalName,
    universeCue: params.universeCue,
    archetypeAction: params.archetypeAction,
    passionLines: params.passionLines
  });
  next = applyWordBudget(next, budget.minWords, budget.maxWords, budgetPad);

  if (symbolMustBePresent && !next.toLowerCase().includes(params.symbolName.toLowerCase())) {
    next = ensureEndPunctuation(`${pack.symbolLine(params.symbolName)} ${next}`);
    if (countWords(next) > budget.maxWords) {
      next = trimToWords(next, budget.maxWords);
    }
  }
  if (!next || countWords(next) < Math.min(12, budget.minWords)) {
    const fallbackNarrative = params.locale.startsWith("fr")
      ? "L'enfant observe, respire, puis choisit un geste concret pour avancer."
      : "The child watches, breathes, and chooses one concrete action to continue.";
    next = ensureEndPunctuation(`${fallbackNarrative} ${next}`);
    next = applyWordBudget(next, budget.minWords, budget.maxWords, (idx) =>
      idx === 0 ? fallbackNarrative : budgetPad(idx)
    );
  }
  return next;
}

function parseRefineResponse(raw: string): Array<{ page: number; text: string }> | null {
  try {
    const parsed = JSON.parse(raw.trim()) as any;
    const pages = Array.isArray(parsed?.pages) ? parsed.pages : null;
    if (!pages) return null;
    const clean = pages
      .map((entry: any) => ({
        page: clampPage(Number(entry?.page ?? 0)),
        text: normalizeText(String(entry?.text ?? ""))
      }))
      .filter((entry: { page: number; text: string }) => entry.page > 0 && entry.text.length > 0);
    return clean.length ? clean : null;
  } catch {
    return null;
  }
}

function truncateInputText(text: string): string {
  return normalizeText(text).slice(0, QA_MAX_PAGE_CHARS);
}

export async function runRefinePass(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  symbolName?: string;
  pagesToFix: number[];
  localIssues: StoryQaIssue[];
  auditIssues: AuditIssue[];
  mode: "sim" | "live";
  llm?: LLMProvider;
  deltaPercent?: number;
  maxOutputTokens?: number;
  maxPagesToFix?: number;
  maxTotalChars?: number;
  model?: string;
  temperature?: number;
  extraConstraints?: string[];
}): Promise<{ story: StoryOutput; editedPages: number[]; mode: "deterministic" | "llm" }> {
  const allowLocalProseExpansion = isLocalProseExpansionEnabled();
  const maxPagesToFix = Math.max(
    1,
    Math.min(24, Math.trunc(params.maxPagesToFix ?? QA_MAX_PAGES_TO_FIX))
  );
  const storyPageCount = Math.max(1, Math.min(24, Math.trunc(params.story.pages.length || 12)));
  const cappedPages = [
    ...new Set(
      params.pagesToFix
        .slice(0, maxPagesToFix)
        .map((page) => normalizePageToStory(page, storyPageCount))
    )
  ];
  if (!cappedPages.length) {
    return { story: params.story, editedPages: [], mode: "deterministic" };
  }
  const profile = ageProfile(params.generationInput.child.age);
  const locale = String(params.generationInput.languages.primary ?? "fr").toLowerCase();
  const fearMotif = normalizeFear(params.generationInput.fear.toSolve, locale);
  const passionMotifs = normalizePassions(
    [params.generationInput.passions.p1, params.generationInput.passions.p2],
    locale
  );
  const anchorMotif = normalizeAnchors({
    parentDisplayName: params.generationInput.anchors.parent.name,
    refugePhrase: params.generationInput.anchors.parent.phraseRefuge,
    anchorName:
      params.generationInput.anchors.comfortObject.name ??
      params.generationInput.anchors.pet.name ??
      null,
    anchorKind: params.generationInput.anchors.comfortObject.name
      ? String(params.generationInput.anchors.comfortObject.type ?? "")
      : String(params.generationInput.anchors.pet.type ?? ""),
    locale
  });
  const motifPlan = planMotifs(null, fearMotif, passionMotifs, anchorMotif);
  const normalizedAnchors = normalizeAnchorsFromGenerationInput({
    anchors: {
      parent: {
        name: params.generationInput.anchors.parent.name,
        phraseRefuge: params.generationInput.anchors.parent.phraseRefuge
      },
      comfortObject: { name: params.generationInput.anchors.comfortObject.name },
      pet: { name: params.generationInput.anchors.pet.name }
    },
    languages: { primary: locale }
  });
  const anchorsPlan = planAnchors(null);
  const refugePlanPages = anchorsPlan.refugePages.pages;
  const symbolName =
    String(params.symbolName ?? params.generationInput.symbolism.magicSymbol ?? "symbol").trim() ||
    "symbol";
  const universeProfile = getUniverseCohesionProfile({
    universeId: params.generationInput.narrative.universeCategory,
    locale
  });
  const archetypeProfile = getArchetypeBehaviorProfile({
    archetypeId: params.generationInput.narrative.archetype,
    locale
  });
  const deltaPercent = params.deltaPercent ?? QA_REFINE_MAX_DELTA_PERCENT;
  const passionLines = passionMotifs.map((motif) => ({
    intro: buildPassionLine(locale, "intro", motif),
    utility: buildPassionLine(locale, "utility", motif),
    callback: buildPassionLine(locale, "callback", motif)
  }));
  const passionLabels = passionMotifs.map((motif) => motif.label);

  const normalizedLocalIssues = params.localIssues.map((issue) => ({
    ...issue,
    page: normalizePageToStory(issue.page, storyPageCount)
  }));
  const normalizedAuditIssues = params.auditIssues.map((issue) => ({
    ...issue,
    page: normalizePageToStory(issue.page, storyPageCount)
  }));

  const issuesByPage = new Map<number, StoryQaIssue[]>();
  for (const issue of normalizedLocalIssues) {
    const page = normalizePageToStory(issue.page, storyPageCount);
    if (!issuesByPage.has(page)) issuesByPage.set(page, []);
    issuesByPage.get(page)!.push(issue);
  }

  if (params.mode === "sim" || !params.llm) {
    if (!allowLocalProseExpansion) {
      return { story: params.story, editedPages: [], mode: "deterministic" };
    }
    const edits = cappedPages.map((page) => {
      const original = params.story.pages.find((item) => item.page === page)?.text ?? "";
      const refined = deterministicRefinePage({
        page,
        text: original,
        profileMin: profile.minWordsPerSpread,
        profileMax: profile.maxWordsPerSpread,
        locale,
        symbolName,
        localIssues: issuesByPage.get(page) ?? [],
        deltaPercent,
        fearTrigger: fearMotif.triggers[0],
        fearAction: fearMotif.microActions[0],
        passionLines,
        passionLabels,
        refugePhrase: normalizedAnchors.refugePhrase ?? null,
        parentName: normalizedAnchors.parentName ?? null,
        doudouName: normalizedAnchors.doudouName ?? null,
        animalName: normalizedAnchors.animalName ?? null,
        refugePlanPages,
        anchorName: anchorMotif.anchorName,
        anchorVoiceLines: anchorMotif.anchorVoiceLines,
        anchorVoicePages: anchorsPlan.imaginaryVoice.pages.map((page) =>
          normalizePageToStory(page, storyPageCount)
        ),
        anchorIntroPage: normalizePageToStory(anchorsPlan.doudouNamePages[0] ?? 2, storyPageCount),
        anchorCallbackPage: normalizePageToStory(
          anchorsPlan.doudouNamePages[2] ?? storyPageCount,
          storyPageCount
        ),
        storyPageCount,
        universeCue: universeProfile.sensoryCues[0] ?? universeProfile.recurringObject,
        archetypeAction: archetypeProfile.microActions[0] ?? archetypeProfile.decisionAction
      });
      return { page, text: refined };
    });
    const merged = mergePageEdits(params.story, edits);
    const qaGuard = applyPostRefineQaGuard({
      story: merged,
      generationInput: params.generationInput,
      localIssues: normalizedLocalIssues,
      scopePages: cappedPages
    });
    return {
      story: qaGuard.story,
      editedPages: [...new Set([...edits.map((edit) => edit.page), ...qaGuard.patchedPages])],
      mode: "deterministic"
    };
  }

  const pagesPayload: Array<{ page: number; text: string }> = [];
  let totalChars = 0;
  const maxTotalChars = Math.max(1000, Math.trunc(params.maxTotalChars ?? QA_MAX_TOTAL_CHARS));
  for (const page of cappedPages) {
    const text = truncateInputText(params.story.pages.find((item) => item.page === page)?.text ?? "");
    totalChars += text.length;
    if (totalChars > maxTotalChars) break;
    pagesPayload.push({ page, text });
  }

  const auditPayload = normalizedAuditIssues
    .filter((issue) => cappedPages.includes(clampPage(issue.page)))
    .map((issue) => ({
      page: clampPage(issue.page),
      type: issue.type,
      note: issue.note,
      fixHint: issue.fixHint
    }));

  const prompt = buildStagePrompt("refine", {
    locale,
    universeCategory: params.generationInput.narrative.universeCategory,
    childAge: params.generationInput.child.age,
    agingMode: params.generationInput.aging.mode,
    stagePayloadJson: JSON.stringify(pagesPayload),
    stageIssuesJson: JSON.stringify(
      normalizedLocalIssues
        .filter((issue) => cappedPages.includes(clampPage(issue.page)))
        .map((issue) => ({ page: issue.page, code: issue.code, suggestion: issue.suggestion ?? "" }))
    ),
    stageAuditJson: JSON.stringify(auditPayload),
    extraConstraints: [
      "Output schema: {\"pages\":[{\"page\":12,\"text\":\"...\"}]}",
      `Locale: ${locale}`,
      locale.startsWith("fr")
        ? "French locale constraint: output page text must be entirely in French."
        : "Locale constraint: keep all text in the requested locale.",
      `Age: ${params.generationInput.child.age}`,
      `Symbol: ${symbolName}`,
      `Parent name (optional): ${normalizedAnchors.parentName ?? ""}`,
      `Refuge phrase (optional): ${normalizedAnchors.refugePhrase ?? ""}`,
      `Refuge target pages: ${JSON.stringify(refugePlanPages)}`,
      "Refuge constraints: max 3 phrase mentions, max 2 parent-name mentions, never on consecutive pages.",
      `Doudou name (optional): ${normalizedAnchors.doudouName ?? ""}`,
      `Animal name (optional): ${normalizedAnchors.animalName ?? ""}`,
      `Anchor name (optional): ${anchorMotif.anchorName ?? ""}`,
      `Anchor voice lines (approved): ${JSON.stringify(anchorMotif.anchorVoiceLines)}`,
      `Anchor pages: intro=${anchorsPlan.doudouNamePages[0] ?? 0}, voice=${JSON.stringify(
        anchorsPlan.imaginaryVoice.pages
      )}, callback=${anchorsPlan.doudouNamePages[2] ?? 0}`,
      "Anchor constraints: italic voice lines use *...*, 2-3 lines total, <=8 words each, imagination-only tone.",
      `Fear motif trigger: ${fearMotif.triggers.join(" | ")}`,
      `Fear micro-actions: ${fearMotif.microActions.join(" | ")}`,
      `Fear target pages: ${JSON.stringify([
        motifPlan.fear.failurePage,
        motifPlan.fear.decisionPage,
        motifPlan.fear.climaxPage,
        motifPlan.fear.resolutionPage
      ])}`,
      `Universe cohesion cues: ${universeProfile.sensoryCues.slice(0, 10).join(" | ")}`,
      `Recurring universe object: ${universeProfile.recurringObject}`,
      `Archetype action cues: ${archetypeProfile.microActions.join(" | ")}`,
      `Archetype decision cue: ${archetypeProfile.decisionAction}`,
      `Passion motifs: ${JSON.stringify(
        passionMotifs.map((motif, index) => ({
          label: motif.label,
          objects: motif.objects,
          microActions: motif.microActions,
          metaphors: motif.metaphors,
          introPage: motifPlan.passions[index]?.introPage ?? 6,
          utilityPage: motifPlan.passions[index]?.utilityPage ?? 14,
          callbackPage: motifPlan.passions[index]?.callbackPage ?? 24
        }))
      )}`,
      ...(Array.isArray(params.extraConstraints) ? params.extraConstraints.filter(Boolean) : [])
    ]
  }).prompt;

  try {
    const raw = await params.llm.generate({
      system: "You are a precision narrative editor. Return valid JSON only.",
      user: prompt,
      model: params.model ?? QA_REFINE_MODEL,
      temperature: typeof params.temperature === "number" ? params.temperature : 0.5,
      maxOutputTokens: params.maxOutputTokens ?? QA_REFINE_MAX_OUTPUT_TOKENS
    });
    const parsed = parseRefineResponse(raw);
    if (!parsed) {
      throw new Error("REFINE_INVALID_JSON");
    }
    const sanitized = parsed
      .filter((entry) => cappedPages.includes(entry.page))
      .map((entry) => {
        const original = params.story.pages.find((page) => page.page === entry.page)?.text ?? "";
        const originalWords = Math.max(1, countWords(original));
        const budget = buildBudget({
          originalWords,
          profileMin: profile.minWordsPerSpread,
          profileMax: profile.maxWordsPerSpread,
          deltaPercent
        });
        const packed = localePack(locale);
        const budgetPad = buildContextualBudgetPadder({
          locale,
          page: entry.page,
          storyPageCount,
          symbolName,
          fearAction: fearMotif.microActions[0],
          refugePhrase: normalizedAnchors.refugePhrase ?? null,
          parentName: normalizedAnchors.parentName ?? null,
          doudouName: normalizedAnchors.doudouName ?? null,
          animalName: normalizedAnchors.animalName ?? null,
          universeCue: universeProfile.sensoryCues[0] ?? universeProfile.recurringObject,
          archetypeAction: archetypeProfile.microActions[0] ?? archetypeProfile.decisionAction,
          passionLines
        });
        const noMeta = sanitizeNarrativeText(replaceBannedPhrases(entry.text, locale), locale).text;
        const baseText = noMeta || replaceBannedPhrases(entry.text, locale);
        const bounded = allowLocalProseExpansion
          ? applyWordBudget(baseText, budget.minWords, budget.maxWords, budgetPad)
          : trimToWords(ensureEndPunctuation(baseText), budget.maxWords);
        const localPageIssues = issuesByPage.get(entry.page) ?? [];
        const reinforced =
          allowLocalProseExpansion && localPageIssues.length > 0
            ? deterministicRefinePage({
                page: entry.page,
                text: bounded,
                profileMin: profile.minWordsPerSpread,
                profileMax: profile.maxWordsPerSpread,
                locale,
                symbolName,
                localIssues: localPageIssues,
                deltaPercent,
                fearTrigger: fearMotif.triggers[0],
                fearAction: fearMotif.microActions[0],
                passionLines,
                passionLabels,
                refugePhrase: normalizedAnchors.refugePhrase ?? null,
                parentName: normalizedAnchors.parentName ?? null,
                doudouName: normalizedAnchors.doudouName ?? null,
                animalName: normalizedAnchors.animalName ?? null,
                refugePlanPages,
                anchorName: anchorMotif.anchorName,
                anchorVoiceLines: anchorMotif.anchorVoiceLines,
                anchorVoicePages: anchorsPlan.imaginaryVoice.pages.map((page) =>
                  normalizePageToStory(page, storyPageCount)
                ),
                anchorIntroPage: normalizePageToStory(
                  anchorsPlan.doudouNamePages[0] ?? 2,
                  storyPageCount
                ),
                anchorCallbackPage: normalizePageToStory(
                  anchorsPlan.doudouNamePages[2] ?? storyPageCount,
                  storyPageCount
                ),
                storyPageCount,
                universeCue: universeProfile.sensoryCues[0] ?? universeProfile.recurringObject,
                archetypeAction: archetypeProfile.microActions[0] ?? archetypeProfile.decisionAction
              })
            : bounded;
        return { page: entry.page, text: reinforced };
      });
    const sanitizedPageSet = new Set(sanitized.map((entry) => entry.page));
    const deterministicMissing = allowLocalProseExpansion
      ? cappedPages
          .filter((page) => !sanitizedPageSet.has(page))
          .filter((page) => (issuesByPage.get(page) ?? []).length > 0)
          .map((page) => {
            const original = params.story.pages.find((item) => item.page === page)?.text ?? "";
            return {
              page,
              text: deterministicRefinePage({
                page,
                text: original,
                profileMin: profile.minWordsPerSpread,
                profileMax: profile.maxWordsPerSpread,
                locale,
                symbolName,
                localIssues: issuesByPage.get(page) ?? [],
                deltaPercent,
                fearTrigger: fearMotif.triggers[0],
                fearAction: fearMotif.microActions[0],
                passionLines,
                passionLabels,
                refugePhrase: normalizedAnchors.refugePhrase ?? null,
                parentName: normalizedAnchors.parentName ?? null,
                doudouName: normalizedAnchors.doudouName ?? null,
                animalName: normalizedAnchors.animalName ?? null,
                refugePlanPages,
                anchorName: anchorMotif.anchorName,
                anchorVoiceLines: anchorMotif.anchorVoiceLines,
                anchorVoicePages: anchorsPlan.imaginaryVoice.pages.map((entry) =>
                  normalizePageToStory(entry, storyPageCount)
                ),
                anchorIntroPage: normalizePageToStory(anchorsPlan.doudouNamePages[0] ?? 2, storyPageCount),
                anchorCallbackPage: normalizePageToStory(
                  anchorsPlan.doudouNamePages[2] ?? storyPageCount,
                  storyPageCount
                ),
                storyPageCount,
                universeCue: universeProfile.sensoryCues[0] ?? universeProfile.recurringObject,
                archetypeAction: archetypeProfile.microActions[0] ?? archetypeProfile.decisionAction
              })
            };
          })
      : [];
    const merged = mergePageEdits(params.story, [...sanitized, ...deterministicMissing]);
    const qaGuard = applyPostRefineQaGuard({
      story: merged,
      generationInput: params.generationInput,
      localIssues: normalizedLocalIssues,
      scopePages: cappedPages
    });
    return {
      story: qaGuard.story,
      editedPages: [
        ...new Set([
          ...sanitized.map((entry) => entry.page),
          ...deterministicMissing.map((entry) => entry.page),
          ...qaGuard.patchedPages
        ])
      ],
      mode: "llm"
    };
  } catch {
    if (!allowLocalProseExpansion) {
      return {
        story: params.story,
        editedPages: [],
        mode: "deterministic"
      };
    }
    const fallback = cappedPages.map((page) => {
      const original = params.story.pages.find((item) => item.page === page)?.text ?? "";
      return {
        page,
        text: deterministicRefinePage({
          page,
          text: original,
          profileMin: profile.minWordsPerSpread,
          profileMax: profile.maxWordsPerSpread,
          locale,
          symbolName,
          localIssues: issuesByPage.get(page) ?? [],
          deltaPercent,
          fearTrigger: fearMotif.triggers[0],
          fearAction: fearMotif.microActions[0],
          passionLines,
          passionLabels,
          refugePhrase: normalizedAnchors.refugePhrase ?? null,
          parentName: normalizedAnchors.parentName ?? null,
          doudouName: normalizedAnchors.doudouName ?? null,
          animalName: normalizedAnchors.animalName ?? null,
          refugePlanPages,
          anchorName: anchorMotif.anchorName,
          anchorVoiceLines: anchorMotif.anchorVoiceLines,
          anchorVoicePages: anchorsPlan.imaginaryVoice.pages.map((entry) =>
            normalizePageToStory(entry, storyPageCount)
          ),
          anchorIntroPage: normalizePageToStory(anchorsPlan.doudouNamePages[0] ?? 2, storyPageCount),
          anchorCallbackPage: normalizePageToStory(
            anchorsPlan.doudouNamePages[2] ?? storyPageCount,
            storyPageCount
          ),
          storyPageCount,
          universeCue: universeProfile.sensoryCues[0] ?? universeProfile.recurringObject,
          archetypeAction: archetypeProfile.microActions[0] ?? archetypeProfile.decisionAction
        })
      };
    });
    const merged = mergePageEdits(params.story, fallback);
    const qaGuard = applyPostRefineQaGuard({
      story: merged,
      generationInput: params.generationInput,
      localIssues: normalizedLocalIssues,
      scopePages: cappedPages
    });
    return {
      story: qaGuard.story,
      editedPages: [...new Set([...fallback.map((entry) => entry.page), ...qaGuard.patchedPages])],
      mode: "deterministic"
    };
  }
}
