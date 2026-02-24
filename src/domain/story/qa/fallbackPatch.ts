import type { GenerationInputV1 } from "../../generation/generationInput.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import { generateCentralSymbol } from "../centralSymbol.js";
import { normalizeAnchorsFromGenerationInput } from "../inputs/normalizeAnchors.js";
import { countLiteralOccurrences } from "../refuge.js";
import { sanitizeNarrativeText } from "../sanitize/sanitizePageText.js";
import {
  getArchetypeBehaviorProfile,
  getUniverseCohesionProfile
} from "../universeArchetypeBinding.js";
import type { StoryQaIssue } from "./validators.js";

const REASSURANCE_PATTERNS = [
  /\btout ira bien\b/gi,
  /\bn'?aie pas peur\b/gi,
  /\bca va aller\b/gi,
  /\beverything will be fine\b/gi
];

function clampPage(page: number): number {
  return Math.max(1, Math.min(24, Math.trunc(page)));
}

function ensurePunctuation(text: string): string {
  const next = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!next) return next;
  return /[.!?]$/.test(next) ? next : `${next}.`;
}

function removeReassuranceSentences(text: string): string {
  const sentences = String(text ?? "")
    .split(/(?<=[.!?])\s+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  const filtered = sentences.filter(
    (sentence) => !REASSURANCE_PATTERNS.some((pattern) => pattern.test(sentence))
  );
  return ensurePunctuation(filtered.join(" "));
}

function truncateItalicSpans(text: string): string {
  return String(text ?? "").replace(/\*([^*\n]+)\*/g, (_match, content) => {
    const words = String(content ?? "")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    if (!words.length) return "";
    return `*${words.join(" ")}*`;
  });
}

function removeExtraLiteralMentions(
  pages: Array<{ page: number; text: string }>,
  literal: string,
  keep: number,
  replacement: string
): number[] {
  const token = String(literal ?? "").trim();
  if (!token) return [];
  const changed: number[] = [];
  let seen = 0;
  const regex = new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
  for (const page of pages) {
    const before = page.text;
    page.text = page.text.replace(regex, (match) => {
      seen += 1;
      if (seen <= keep) return match;
      return replacement;
    });
    page.text = ensurePunctuation(page.text);
    if (before !== page.text) changed.push(page.page);
  }
  return changed;
}

function hasIssue(issues: StoryQaIssue[], code: StoryQaIssue["code"]): boolean {
  return issues.some((issue) => issue.code === code);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function removeConsecutiveSymbolMentions(params: {
  pages: Array<{ page: number; text: string }>;
  token: string;
}): number[] {
  const clean = String(params.token ?? "").trim();
  if (!clean) return [];
  const testRegex = new RegExp(escapeRegex(clean), "i");
  const regex = new RegExp(escapeRegex(clean), "gi");
  const pagesWithToken = params.pages
    .filter((page) => testRegex.test(page.text))
    .map((page) => page.page)
    .sort((a, b) => a - b);
  const patched: number[] = [];
  for (let idx = 1; idx < pagesWithToken.length; idx += 1) {
    if (pagesWithToken[idx] !== pagesWithToken[idx - 1] + 1) continue;
    const page = params.pages.find((entry) => entry.page === pagesWithToken[idx]);
    if (!page) continue;
    const before = page.text;
    page.text = ensurePunctuation(page.text.replace(regex, "").replace(/\s+/g, " ").trim());
    if (page.text !== before) patched.push(page.page);
  }
  return patched;
}

export function applyDeterministicFallbackPatches(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  issues: StoryQaIssue[];
}): { story: StoryOutput; patchedPages: number[] } {
  if (!params.issues.length) return { story: params.story, patchedPages: [] };
  const locale = String(params.generationInput.languages.primary ?? "fr").toLowerCase();
  const anchors = normalizeAnchorsFromGenerationInput({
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

  const nextPages = params.story.pages.map((page) => ({ ...page, text: String(page.text ?? "") }));
  const patched = new Set<number>();
  const byPage = new Map(nextPages.map((page) => [page.page, page]));
  const symbol = generateCentralSymbol({
    universeId: params.generationInput.narrative.universeCategory,
    challengeId: params.generationInput.fear.toSolve,
    passions: [params.generationInput.passions.p1, params.generationInput.passions.p2],
    age: params.generationInput.child.age,
    locale
  });
  const obstacleSymbol = String(symbol.obstacleSymbol ?? symbol.symbolName).trim() || symbol.symbolName;
  const directionSymbol = String(symbol.directionSymbol ?? symbol.symbolName).trim() || symbol.symbolName;
  const universeProfile = getUniverseCohesionProfile({
    universeId: params.generationInput.narrative.universeCategory,
    locale
  });
  const archetypeProfile = getArchetypeBehaviorProfile({
    archetypeId: params.generationInput.narrative.archetype,
    locale
  });
  const endingEcho = String(symbol.allowedAlternates?.[0] ?? directionSymbol)
    .replace(/[*!?.]+/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(" ");

  if (
    anchors.refugePhrase &&
    (hasIssue(params.issues, "REFUGE_SEGMENT_MISSING") ||
      hasIssue(params.issues, "REFUGE_PHRASE_COUNT_INVALID"))
  ) {
    const targetPage = byPage.get(18) ?? byPage.get(17) ?? byPage.get(14);
    if (targetPage && !targetPage.text.toLowerCase().includes(anchors.refugePhrase.toLowerCase())) {
      const line = locale.startsWith("fr")
        ? `"${anchors.refugePhrase}" revient en memoire, puis le heros avance d'un pas.`
        : `"${anchors.refugePhrase}" returns in memory, and the hero takes one step.`;
      targetPage.text = ensurePunctuation(`${targetPage.text} ${line}`);
      patched.add(targetPage.page);
    }
  }

  if (anchors.parentName && hasIssue(params.issues, "PARENT_NAME_COUNT_INVALID")) {
    const changed = removeExtraLiteralMentions(
      nextPages,
      anchors.parentName,
      2,
      locale.startsWith("fr") ? "son parent" : "their parent"
    );
    changed.forEach((page) => patched.add(page));
  }

  if (
    hasIssue(params.issues, "ANCHOR_ITALIC_TOO_LONG") ||
    hasIssue(params.issues, "ANCHOR_ITALICS_COUNT_INVALID")
  ) {
    for (const issue of params.issues) {
      const page = byPage.get(clampPage(issue.page));
      if (!page) continue;
      const before = page.text;
      page.text = truncateItalicSpans(page.text);
      if (before !== page.text) patched.add(page.page);
    }
  }

  if (hasIssue(params.issues, "BANNED_REASSURANCE")) {
    for (const issue of params.issues.filter((entry) => entry.code === "BANNED_REASSURANCE")) {
      const page = byPage.get(clampPage(issue.page));
      if (!page) continue;
      const cleaned = removeReassuranceSentences(page.text);
      if (cleaned !== page.text) {
        page.text = cleaned;
        patched.add(page.page);
      }
    }
  }

  if (
    hasIssue(params.issues, "META_TEXT_LEAK") ||
    hasIssue(params.issues, "LANGUAGE_LEAK_FR") ||
    hasIssue(params.issues, "BADGE_REWARD_LEAK")
  ) {
    for (const issue of params.issues.filter((entry) =>
      entry.code === "META_TEXT_LEAK" ||
      entry.code === "LANGUAGE_LEAK_FR" ||
      entry.code === "BADGE_REWARD_LEAK"
    )) {
      const page = byPage.get(clampPage(issue.page));
      if (!page) continue;
      const before = page.text;
      const cleaned = sanitizeNarrativeText(before, locale).text;
      if (cleaned) {
        page.text = ensurePunctuation(cleaned);
      } else {
        page.text = locale.startsWith("fr")
          ? "Le heros observe, respire, puis avance d'un pas choisi."
          : "The hero watches, breathes, then takes one chosen step.";
      }
      if (before !== page.text) patched.add(page.page);
    }
  }

  if (hasIssue(params.issues, "SYMBOL_EXPLAINED")) {
    for (const issue of params.issues.filter((entry) => entry.code === "SYMBOL_EXPLAINED")) {
      const page = byPage.get(clampPage(issue.page));
      if (!page) continue;
      const before = page.text;
      page.text = ensurePunctuation(
        page.text.replace(/\bsymbolise|symbolize|represente|represents|signifie|means\b/gi, "")
      );
      if (page.text !== before) patched.add(page.page);
    }
  }

  if (
    hasIssue(params.issues, "SYMBOL_MISSING_EARLY") ||
    hasIssue(params.issues, "SYMBOL_LOW_OCCURRENCE") ||
    hasIssue(params.issues, "SYMBOL_DIRECTION_LATE_MISSING")
  ) {
    const targetEarly = byPage.get(4) ?? byPage.get(3) ?? byPage.get(2);
    if (targetEarly && !targetEarly.text.toLowerCase().includes(directionSymbol.toLowerCase())) {
      targetEarly.text = ensurePunctuation(`${targetEarly.text} ${directionSymbol} reste un repere discret.`);
      patched.add(targetEarly.page);
    }
    const targetLate = byPage.get(18) ?? byPage.get(24) ?? byPage.get(20);
    if (targetLate && !targetLate.text.toLowerCase().includes(directionSymbol.toLowerCase())) {
      targetLate.text = ensurePunctuation(`${targetLate.text} ${directionSymbol} guide encore le pas.`);
      patched.add(targetLate.page);
    }
  }

  if (hasIssue(params.issues, "SYMBOL_ENDING_ECHO_MISSING")) {
    const page = byPage.get(24);
    if (page) {
      const withoutExisting = page.text.replace(/\*([^*\n]+)\*/g, "").trim();
      page.text = ensurePunctuation(`${withoutExisting} *${endingEcho || directionSymbol}*`);
      patched.add(page.page);
    }
  }

  if (hasIssue(params.issues, "SYMBOL_CONSECUTIVE")) {
    for (const pageNumber of removeConsecutiveSymbolMentions({ pages: nextPages, token: obstacleSymbol })) {
      patched.add(pageNumber);
    }
    for (const pageNumber of removeConsecutiveSymbolMentions({ pages: nextPages, token: directionSymbol })) {
      patched.add(pageNumber);
    }
  }

  if (hasIssue(params.issues, "UNIVERSE_COHESION_WEAK")) {
    const target = byPage.get(8) ?? byPage.get(14) ?? byPage.get(20);
    if (target) {
      const cue = universeProfile.sensoryCues[0] ?? universeProfile.recurringObject;
      const append = locale.startsWith("fr")
        ? `Le monde garde sa matiere: ${cue}.`
        : `The world keeps its texture: ${cue}.`;
      target.text = ensurePunctuation(`${target.text} ${append}`);
      patched.add(target.page);
    }
  }

  if (hasIssue(params.issues, "ARCHETYPE_BEHAVIOR_GENERIC")) {
    const target = byPage.get(18) ?? byPage.get(17) ?? byPage.get(21);
    if (target) {
      const action = archetypeProfile.decisionAction || archetypeProfile.microActions[0];
      const append = locale.startsWith("fr")
        ? `Le heros choisit ${action}.`
        : `The hero chooses to ${action}.`;
      target.text = ensurePunctuation(`${target.text} ${append}`);
      patched.add(target.page);
    }
  }

  if (anchors.refugePhrase) {
    const total = countLiteralOccurrences(nextPages.map((page) => page.text).join(" "), anchors.refugePhrase);
    if (total > 3) {
      const changed = removeExtraLiteralMentions(nextPages, anchors.refugePhrase, 3, "");
      changed.forEach((page) => patched.add(page));
    }
  }

  return {
    story: { ...params.story, pages: nextPages },
    patchedPages: [...patched].sort((a, b) => a - b)
  };
}
