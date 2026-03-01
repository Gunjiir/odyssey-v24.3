import type { GenerationInputV1 } from "../../generation/generationInput.js";
import type { StoryOutput } from "../../generation/storyOutput.schema.js";
import { generateCentralSymbol } from "../centralSymbol.js";
import { normalizeAnchorsFromGenerationInput } from "../inputs/normalizeAnchors.js";
import {
  normalizeAnchors as normalizeAnchorMotif,
  normalizeFear,
  normalizePassions
} from "../motifs/normalize.js";
import { planAnchors } from "../motifs/anchorsPlan.js";
import {
  buildRefugeInsertionLine,
  countLiteralOccurrences,
  pagesContainingLiteral,
  removeLiteralOccurrences
} from "../refuge.js";
import { sanitizeNarrativeText } from "../sanitize/sanitizePageText.js";
import {
  getArchetypeBehaviorProfile,
  getUniverseCohesionProfile
} from "../universeArchetypeBinding.js";
import { countWords, type StoryQaIssue } from "./validators.js";
import { ageProfile } from "../ageProfile.js";

const REASSURANCE_PATTERNS = [
  /\btout ira bien\b/gi,
  /\bn'?aie pas peur\b/gi,
  /\bca va aller\b/gi,
  /\beverything will be fine\b/gi
];
const ANCHOR_VOICE_CUE_PATTERN = /dans son imagination|in imagination|echo interieur|inner echo/i;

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

function ensurePunctuation(text: string): string {
  const next = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!next) return next;
  return /[.!?]$/.test(next) ? next : `${next}.`;
}

function trimToExactWordBudget(text: string, budget: number): string {
  if (budget <= 0) return "";
  const words = String(text ?? "").match(/\p{L}[\p{L}'-]*/gu) ?? [];
  if (words.length <= budget) return ensurePunctuation(String(text ?? ""));
  return ensurePunctuation(words.slice(0, budget).join(" "));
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

function countItalicSpansInText(text: string): number {
  return (String(text ?? "").match(/\*([^*\n]+)\*/g) ?? []).length;
}

function countItalicSpansAcrossPages(pages: Array<{ page: number; text: string }>): number {
  return pages.reduce((sum, page) => sum + countItalicSpansInText(page.text), 0);
}

function stripExtraItalicSpansAcrossPages(
  pages: Array<{ page: number; text: string }>,
  keep: number
): number[] {
  let total = countItalicSpansAcrossPages(pages);
  if (total <= keep) return [];
  let toStrip = total - keep;
  const changed = new Set<number>();
  for (let idx = pages.length - 1; idx >= 0 && toStrip > 0; idx -= 1) {
    const page = pages[idx];
    if (!page || countItalicSpansInText(page.text) === 0) continue;
    const before = page.text;
    page.text = page.text.replace(/\*([^*\n]+)\*/g, (match, content) => {
      if (toStrip <= 0) return match;
      toStrip -= 1;
      return String(content ?? "").trim();
    });
    page.text = ensurePunctuation(page.text);
    if (page.text !== before) changed.add(page.page);
  }
  total = countItalicSpansAcrossPages(pages);
  if (total > keep) {
    // Emergency pass from the front if the first pass couldn't remove enough.
    for (let idx = 0; idx < pages.length && total > keep; idx += 1) {
      const page = pages[idx];
      if (!page) continue;
      const before = page.text;
      page.text = page.text.replace(/\*([^*\n]+)\*/, (_match, content) => String(content ?? "").trim());
      page.text = ensurePunctuation(page.text);
      if (page.text !== before) {
        changed.add(page.page);
        total = countItalicSpansAcrossPages(pages);
      }
    }
  }
  return [...changed];
}

function buildAnchorVoiceLine(locale: string, voiceLine: string): string {
  if (locale.startsWith("fr")) return `Dans son imagination, *${voiceLine}*.`;
  return `In imagination, *${voiceLine}*.`;
}

function pageHasAnyItalic(page: { page: number; text: string } | undefined): boolean {
  return !!page && /\*([^*\n]+)\*/.test(String(page.text ?? ""));
}

function voiceItalicPages(pages: Array<{ page: number; text: string }>): Array<{ page: number; text: string }> {
  return pages.filter((page) => ANCHOR_VOICE_CUE_PATTERN.test(String(page.text ?? "")));
}

function stripItalicMarkers(text: string): string {
  return ensurePunctuation(
    String(text ?? "")
      .replace(/\*([^*\n]+)\*/g, (_match, content) => String(content ?? "").trim())
      .replace(/\s+/g, " ")
      .trim()
  );
}

function buildPassionFallbackLine(params: {
  locale: string;
  moment: "intro" | "utility" | "callback";
  motif: {
    objects: [string, string];
    microActions: [string, string];
    metaphors: [string, string];
  };
}): string {
  const { locale, moment, motif } = params;
  if (locale.startsWith("fr")) {
    if (moment === "intro") return `${motif.objects[0]} reste visible, discret et familier.`;
    if (moment === "utility") return `Au bon moment, l'enfant ${motif.microActions[0]} en gardant ${motif.objects[1]} tout pres de lui.`;
    return `${motif.metaphors[0]} lui reste en memoire, sans prendre toute la place.`;
  }
  if (moment === "intro") return `A subtle object returns: ${motif.objects[0]}.`;
  if (moment === "utility") return `In action, the child ${motif.microActions[0]} with ${motif.objects[1]}.`;
  return `As an echo, ${motif.metaphors[0]}.`;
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

function sameLiteral(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = String(a ?? "").trim().toLowerCase();
  const right = String(b ?? "").trim().toLowerCase();
  return !!left && left === right;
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
    page.text = cleanupAfterSymbolLiteralRemoval(page.text.replace(regex, ""));
    if (page.text !== before) patched.push(page.page);
  }
  return patched;
}

function cleanupAfterSymbolLiteralRemoval(text: string): string {
  const cleaned = String(text ?? "")
    .replace(/\b(guide encore le pas|guides? (still )?the step)\b\.?/gi, "")
    .replace(/\b(revient comme un obstacle discret|returns as a quiet obstacle)\b\.?/gi, "")
    .replace(/\b(reste un repere discret|stays as a quiet landmark)\b\.?/gi, "")
    .replace(/\b(apparait comme un repere discret|appears as a quiet landmark)\b\.?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return ensurePunctuation(cleaned);
}

function dedupeExactSentences(text: string): string {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const sentence of splitSentencesForFallback(text)) {
    const normalized = sentence
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s'-]/gu, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    kept.push(sentence);
  }
  return ensurePunctuation(kept.join(" "));
}

function stripEndingTemplateArtifacts(text: string): string {
  const cleaned = String(text ?? "")
    .replace(/\bEn echo final,[^.?!]*[.?!]/gi, " ")
    .replace(/\bAs a final echo,[^.?!]*[.?!]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return dedupeExactSentences(cleaned);
}

function ensureLiteralLeadLine(params: {
  page: { page: number; text: string } | undefined;
  literal: string;
  line: string;
  maxWords: number;
}): boolean {
  const page = params.page;
  const literal = String(params.literal ?? "").trim();
  if (!page || !literal) return false;
  if (pagesContainingLiteral([page], literal).length) return false;
  const before = page.text;
  page.text = ensurePunctuation(`${params.line} ${page.text}`);
  if (countWords(page.text) > params.maxWords) {
    page.text = trimToWordLimit(page.text, params.maxWords);
  }
  return page.text !== before;
}

function rebalanceLiteralAcrossTargets(params: {
  pages: Array<{ page: number; text: string }>;
  byPage: Map<number, { page: number; text: string }>;
  literal: string;
  targets: number[];
  maxMentions: number;
  buildLine: (pageNo: number) => string;
  maxWords: number;
}): number[] {
  const literal = String(params.literal ?? "").trim();
  if (!literal) return [];
  const patched = new Set<number>();
  const cleanTargets = [...new Set(params.targets.map((page) => clampPage(page)))].filter(Boolean);

  for (const pageNo of cleanTargets) {
    const page = params.byPage.get(pageNo);
    if (!page) continue;
    if (
      ensureLiteralLeadLine({
        page,
        literal,
        line: params.buildLine(pageNo),
        maxWords: params.maxWords
      })
    ) {
      patched.add(page.page);
    }
  }

  for (const pageNumber of removeConsecutiveLiteralMentions({
    pages: params.pages,
    literal,
    preservePages: cleanTargets
  })) {
    patched.add(pageNumber);
  }

  for (const pageNumber of capSymbolMentionsWithPreserve({
    pages: params.pages,
    literal,
    max: params.maxMentions,
    preservePages: cleanTargets
  })) {
    patched.add(pageNumber);
  }

  return [...patched];
}

function capSymbolMentionsWithPreserve(params: {
  pages: Array<{ page: number; text: string }>;
  literal: string;
  max: number;
  preservePages?: number[];
}): number[] {
  const literal = String(params.literal ?? "").trim();
  if (!literal) return [];
  const preserve = new Set((params.preservePages ?? []).map((page) => clampPage(page)));
  let total = countLiteralOccurrences(params.pages.map((page) => page.text).join(" "), literal);
  if (total <= params.max) return [];
  const patched: number[] = [];
  const removable = [...params.pages].sort((a, b) => b.page - a.page);
  for (const page of removable) {
    if (total <= params.max) break;
    if (!page) continue;
    if (preserve.has(page.page)) continue;
    if (!pagesContainingLiteral([page], literal).length) continue;
    const before = page.text;
    page.text = cleanupAfterSymbolLiteralRemoval(removeLiteralOccurrences(page.text, literal));
    if (page.text !== before) {
      patched.push(page.page);
      total = countLiteralOccurrences(params.pages.map((entry) => entry.text).join(" "), literal);
    }
  }
  if (total > params.max) {
    for (const page of removable) {
      if (total <= params.max) break;
      if (!page) continue;
      if (!pagesContainingLiteral([page], literal).length) continue;
      const before = page.text;
      page.text = cleanupAfterSymbolLiteralRemoval(removeLiteralOccurrences(page.text, literal));
      if (page.text !== before) {
        patched.push(page.page);
        total = countLiteralOccurrences(params.pages.map((entry) => entry.text).join(" "), literal);
      }
    }
  }
  return [...new Set(patched)];
}

function removeConsecutiveLiteralMentions(params: {
  pages: Array<{ page: number; text: string }>;
  literal: string;
  preservePages?: number[];
}): number[] {
  const literal = String(params.literal ?? "").trim();
  if (!literal) return [];
  const preserve = new Set((params.preservePages ?? []).map((page) => clampPage(page)));
  const patched: number[] = [];
  let guard = 0;
  while (guard < 12) {
    const hits = pagesContainingLiteral(params.pages, literal).sort((a, b) => a - b);
    let changed = false;
    for (let idx = 1; idx < hits.length; idx += 1) {
      const prev = hits[idx - 1];
      const curr = hits[idx];
      if (curr !== prev + 1) continue;
      let targetPage = curr;
      if (preserve.has(curr) && !preserve.has(prev)) {
        targetPage = prev;
      }
      const page = params.pages.find((entry) => entry.page === targetPage);
      if (!page) continue;
      const before = page.text;
      page.text = ensurePunctuation(removeLiteralOccurrences(page.text, literal));
      if (page.text !== before) {
        patched.push(page.page);
        changed = true;
        break;
      }
    }
    if (!changed) break;
    guard += 1;
  }
  return patched;
}

function capLiteralMentions(params: {
  pages: Array<{ page: number; text: string }>;
  literal: string;
  max: number;
  replacement: string;
}): number[] {
  const literal = String(params.literal ?? "").trim();
  if (!literal) return [];
  const patched: number[] = [];
  let total = countLiteralOccurrences(
    params.pages.map((page) => page.text).join(" "),
    literal
  );
  if (total <= params.max) return [];
  for (let idx = params.pages.length - 1; idx >= 0 && total > params.max; idx -= 1) {
    const page = params.pages[idx];
    if (!page) continue;
    if (!pagesContainingLiteral([page], literal).length) continue;
    const before = page.text;
    page.text = ensurePunctuation(removeLiteralOccurrences(page.text, literal));
    if (page.text !== before) {
      if (params.replacement.trim()) {
        page.text = ensurePunctuation(`${page.text} ${params.replacement}`);
      }
      patched.push(page.page);
      total = countLiteralOccurrences(params.pages.map((entry) => entry.text).join(" "), literal);
    }
  }
  return patched;
}

function hasLiteralInRange(
  pages: Array<{ page: number; text: string }>,
  literal: string,
  minPage: number,
  maxPage: number
): boolean {
  const literalTrimmed = String(literal ?? "").trim();
  if (!literalTrimmed) return false;
  return pages.some(
    (page) =>
      page.page >= minPage &&
      page.page <= maxPage &&
      pagesContainingLiteral([page], literalTrimmed).length > 0
  );
}

function hasAnyPhraseInRange(
  pages: Array<{ page: number; text: string }>,
  candidates: Array<string | null | undefined>,
  minPage: number,
  maxPage: number
): boolean {
  const normalizedCandidates = candidates
    .map((value) => String(value ?? "").trim().toLowerCase())
    .filter(Boolean);
  if (!normalizedCandidates.length) return false;
  return pages.some((page) => {
    if (page.page < minPage || page.page > maxPage) return false;
    const text = String(page.text ?? "").toLowerCase();
    return normalizedCandidates.some((candidate) => text.includes(candidate));
  });
}

function splitSentencesForFallback(text: string): string[] {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function trimToWordLimit(text: string, maxWords: number): string {
  if (maxWords <= 0) return "";
  const sentences = splitSentencesForFallback(text);
  if (!sentences.length) return ensurePunctuation(text);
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
  const merged = kept.join(" ").trim();
  if (!merged) {
    return ensurePunctuation(
      String(text ?? "")
        .split(/\s+/)
        .slice(0, maxWords)
        .join(" ")
    );
  }
  const punctuated = ensurePunctuation(merged);
  if (countWords(punctuated) <= maxWords) return punctuated;
  const tokens = String(punctuated).split(/\s+/).filter(Boolean);
  const hardCapped: string[] = [];
  let hardWords = 0;
  for (const token of tokens) {
    const tokenWords = countWords(token);
    if (tokenWords > 0 && hardWords + tokenWords > maxWords) break;
    hardCapped.push(token);
    hardWords += tokenWords;
  }
  return ensurePunctuation(hardCapped.join(" "));
}

function enforceWordCapOnPage(
  page: { page: number; text: string } | undefined,
  maxWords: number
): boolean {
  if (!page) return false;
  if (countWords(page.text) <= maxWords) return false;
  const before = page.text;
  page.text = trimToWordLimit(page.text, maxWords);
  return page.text !== before;
}

function ensureMinWordCountOnPage(
  page: { page: number; text: string } | undefined,
  minWords: number,
  maxWords: number,
  locale: string
): boolean {
  if (!page) return false;
  let changed = false;
  const fillerPool = locale.startsWith("fr")
    ? [
        "L'enfant observe mieux ce qui bouge devant lui, puis reprend un geste simple avec plus de calme.",
        "Le lieu reste vivant autour de lui, avec une lumiere, un son et une matiere qui l'aident a comprendre la suite.",
        "Rien ne devient facile d'un coup, pourtant un petit detail concret rend sa prochaine decision plus nette.",
        "A ses cotes, une presence fiable ne parle pas trop et laisse surtout la place a un vrai mouvement.",
        "Le pas suivant reste modeste, mais il change la scene parce qu'il est choisi avec plus d'attention."
      ]
    : [
        "Around the child, light, sound, and movement shift gently, and the scene becomes easier to understand and easier to face.",
        "A quiet detail returns and helps the child choose one clear action instead of staying frozen in uncertainty.",
        "The setting does not erase tension, but it offers a concrete foothold, and the child moves forward with steadier attention.",
        "Nearby, a calm friendly presence remains readable, like silent support that helps the child keep pace without rushing.",
        "The movement stays modest, yet it changes the moment, because the child watches better, breathes better, and acts with more precision."
      ];
  const currentWords = countWords(page.text);
  if (currentWords < minWords) {
    const available = Math.max(0, maxWords - currentWords);
    const target = Math.max(0, Math.min(available, minWords - currentWords));
    let remaining = target;
    let buffer = page.text;
    let guard = 0;
    while (remaining > 0 && guard < fillerPool.length * 2) {
      const filler = fillerPool[(page.page + guard) % fillerPool.length] ?? fillerPool[0]!;
      const candidate = trimToExactWordBudget(filler, remaining);
      const candidateWords = countWords(candidate);
      if (!candidateWords) break;
      const before = buffer;
      buffer = ensurePunctuation(`${buffer} ${candidate}`);
      if (buffer !== before) {
        changed = true;
        remaining = Math.max(0, target - (countWords(buffer) - currentWords));
      } else {
        break;
      }
      guard += 1;
    }
    if (countWords(buffer) < minWords) {
      const fallback = locale.startsWith("fr")
        ? "Le monde ne cede pas d'un coup, pourtant l'enfant observe mieux, reprend son souffle, trouve un appui concret et choisit enfin un geste plus juste pour continuer."
        : "The world does not yield at once, yet the child watches more closely, steadies their breath, finds a concrete foothold, and chooses a truer next move.";
      const missing = Math.max(0, minWords - countWords(buffer));
      const candidate = trimToExactWordBudget(fallback, missing);
      const before = buffer;
      buffer = ensurePunctuation(`${buffer} ${candidate}`);
      if (buffer !== before) {
        changed = true;
      }
    }
    page.text = buffer;
  }
  if (countWords(page.text) > maxWords) {
    const before = page.text;
    page.text = trimToWordLimit(page.text, maxWords);
    if (page.text !== before) changed = true;
  }
  return changed;
}

function shouldNormalizeWordRangeOnPage(issues: StoryQaIssue[], pageNo: number, totalPages: number): boolean {
  return issues.some((issue) => {
    const safePage = clampPage(issue.page);
    return (
      safePage === pageNo &&
      (issue.code === "WORD_UNDER_MIN" ||
        issue.code === "WORD_OVER_MAX" ||
        (issue.code === "ENDING_SUBTLE_OPENING_MISSING" && pageNo === totalPages))
    );
  });
}

function ensureEndingSubtleOpening(
  page: { page: number; text: string } | undefined,
  locale: string,
  maxWords: number
): boolean {
  if (!page) return false;
  const line = locale.startsWith("fr")
    ? "Au loin, une autre aube laisse encore quelque chose a apprendre."
    : "Beyond this moment, another dawn leaves more to learn.";
  const lineWords = countWords(line);
  if (new RegExp(escapeRegex(line), "i").test(page.text)) return false;
  const before = page.text;
  const budgetForBase = Math.max(1, maxWords - lineWords);
  const base = countWords(before) > budgetForBase ? trimToWordLimit(before, budgetForBase) : before;
  page.text = ensurePunctuation(`${base} ${line}`);
  return page.text !== before;
}

export function applyDeterministicFallbackPatches(params: {
  story: StoryOutput;
  generationInput: GenerationInputV1;
  issues: StoryQaIssue[];
}): { story: StoryOutput; patchedPages: number[] } {
  if (!isLocalProseExpansionEnabled()) {
    return { story: params.story, patchedPages: [] };
  }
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
  // QA validates against the generated human-readable central symbol (`symbol.symbolName`),
  // not the raw slug from generationInput (e.g. `spiral_star`).
  const centralSymbolName =
    String(symbol.symbolName ?? "").trim() ||
    String(params.generationInput.symbolism.magicSymbol ?? "").trim() ||
    "symbole";
  const obstacleSymbol = String(symbol.obstacleSymbol ?? symbol.symbolName).trim() || symbol.symbolName;
  const directionSymbol = String(symbol.directionSymbol ?? symbol.symbolName).trim() || symbol.symbolName;
  const centralMatchesDirection = sameLiteral(centralSymbolName, directionSymbol);
  const universeProfile = getUniverseCohesionProfile({
    universeId: params.generationInput.narrative.universeCategory,
    locale
  });
  const archetypeProfile = getArchetypeBehaviorProfile({
    archetypeId: params.generationInput.narrative.archetype,
    locale
  });
  const fearMotif = normalizeFear(params.generationInput.fear.toSolve, locale);
  const passionMotifs = normalizePassions(
    [params.generationInput.passions.p1, params.generationInput.passions.p2],
    locale
  );
  const anchorsPlan = planAnchors(null);
  const totalPages = nextPages.length;
  const is12PageStory = totalPages <= 12;
  const anchorMotif = normalizeAnchorMotif({
    parentDisplayName: anchors.parentName ?? null,
    refugePhrase: anchors.refugePhrase ?? null,
    anchorName: anchors.doudouName ?? anchors.animalName ?? null,
    anchorKind: anchors.doudouName ? "doudou" : anchors.animalName ? "animal" : null,
    locale
  });
  const anchorVoicePages = [
    ...new Set(
      anchorsPlan.imaginaryVoice.pages.map((page) => normalizePageToStory(page, totalPages || 12))
    )
  ].filter((page) => byPage.has(page));
  const issues = params.issues.map((issue) => ({
    ...issue,
    page: normalizePageToStory(issue.page, totalPages || 12)
  }));
  const ageWordProfile = ageProfile(params.generationInput.child.age);
  const endingEcho = String(symbol.allowedAlternates?.[0] ?? directionSymbol)
    .replace(/[*!?.]+/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(" ");
  const normalizedDirectionTargets = (symbol.usagePlan?.directionPages ?? [4, 18, 24])
    .map((page) => normalizePageToStory(page, totalPages))
    .filter((page, index, arr) => page >= 1 && page <= totalPages && arr.indexOf(page) === index);
  const normalizedObstacleTargets = (symbol.usagePlan?.obstaclePages ?? [8, 14, 20])
    .map((page) => normalizePageToStory(page, totalPages))
    .filter((page, index, arr) => page >= 1 && page <= totalPages && arr.indexOf(page) === index);

  if (hasIssue(issues, "WORD_UNDER_MIN")) {
    for (const issue of issues.filter((entry) => entry.code === "WORD_UNDER_MIN")) {
      const page = byPage.get(clampPage(issue.page));
      if (
        ensureMinWordCountOnPage(
          page,
          ageWordProfile.minWordsPerSpread,
          ageWordProfile.maxWordsPerSpread,
          locale
        ) &&
        page
      ) {
        patched.add(page.page);
      }
    }
  }

  if (hasIssue(issues, "MISSING_DECISION")) {
    const targetPage = byPage.get(10) ?? byPage.get(9) ?? byPage.get(clampPage(10));
    if (targetPage) {
      const marker = locale.startsWith("fr")
        ? "L'enfant decide d'agir et fait un geste simple pour continuer."
        : "The child decides to act and chooses one simple move to continue.";
      const decisionPresent = nextPages.some(
        (page) =>
          page.page >= 9 &&
          page.page <= 10 &&
          /decide d'agir|choisit d'agir|decides to act|chooses to act/i.test(page.text)
      );
      if (!decisionPresent) {
        targetPage.text = ensurePunctuation(`${marker} ${targetPage.text}`);
        patched.add(targetPage.page);
      }
    }
  }

  if (hasIssue(issues, "FEAR_TRIGGER_MISSING")) {
    for (const issue of issues.filter((entry) => entry.code === "FEAR_TRIGGER_MISSING")) {
      const preferredPage = clampPage(issue.page);
      const targetPage =
        byPage.get(preferredPage) ??
        byPage.get(7) ??
        byPage.get(8) ??
        byPage.get(9);
      if (!targetPage) continue;
      const trigger = fearMotif.triggers[0] ?? (locale.startsWith("fr") ? "la scene se resserre" : "the scene narrows");
      const action = fearMotif.microActions[0] ?? (locale.startsWith("fr") ? "respire trois fois" : "take three calm breaths");
      const line = locale.startsWith("fr")
        ? `Quand ${trigger}, l'enfant hesite, puis choisit de ${action}.`
        : `The trigger returns: ${trigger}. The child hesitates, then ${action}.`;
      const pageAlreadyHasFearCue = hasAnyPhraseInRange(
        [targetPage],
        [...fearMotif.triggers, ...fearMotif.microActions],
        targetPage.page,
        targetPage.page
      );
      if (!pageAlreadyHasFearCue) {
        targetPage.text = ensurePunctuation(`${line} ${targetPage.text}`);
        patched.add(targetPage.page);
      }
    }
  }

  if (hasIssue(issues, "FEAR_DECISION_ACTION_MISSING")) {
    for (const issue of issues.filter((entry) => entry.code === "FEAR_DECISION_ACTION_MISSING")) {
      const preferredPage = clampPage(issue.page);
      const targetPage =
        byPage.get(preferredPage) ??
        byPage.get(10) ??
        byPage.get(11) ??
        byPage.get(9);
      if (!targetPage) continue;
      const action = fearMotif.microActions[0] ?? (locale.startsWith("fr") ? "respire trois fois" : "take three calm breaths");
      const line = locale.startsWith("fr")
        ? `Au moment du choix, l'enfant prend appui sur lui-meme, ${action}, puis avance encore.`
        : `At the moment of choice, the child ${action} before moving on.`;
      const pageAlreadyHasAction = hasAnyPhraseInRange(
        [targetPage],
        fearMotif.microActions,
        targetPage.page,
        targetPage.page
      );
      if (!pageAlreadyHasAction && !new RegExp(action.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(targetPage.text)) {
        targetPage.text = ensurePunctuation(`${line} ${targetPage.text}`);
        patched.add(targetPage.page);
      }
    }
  }

  if (hasIssue(issues, "PASSION_MOTIF_MISSING") && passionMotifs.length) {
    const preferredIssuePages = issues
      .filter((entry) => entry.code === "PASSION_MOTIF_MISSING")
      .map((entry) => clampPage(entry.page))
      .filter((page, index, arr) => arr.indexOf(page) === index);
    let issueIndex = 0;
    for (const motif of passionMotifs) {
      const alreadyPresent = hasAnyPhraseInRange(
        nextPages,
        [...motif.objects, ...motif.microActions, ...motif.metaphors],
        1,
        totalPages
      );
      if (alreadyPresent) continue;
      const preferredPage =
        preferredIssuePages[issueIndex] ??
        normalizePageToStory(totalPages >= 12 ? 10 : Math.max(2, totalPages - 2), totalPages);
      issueIndex += 1;
      const targetPage =
        byPage.get(preferredPage) ??
        byPage.get(totalPages) ??
        byPage.get(Math.max(1, totalPages - 1));
      if (!targetPage) continue;
      const moment: "intro" | "utility" | "callback" =
        targetPage.page >= totalPages
          ? "callback"
          : targetPage.page >= Math.max(2, totalPages - 3)
          ? "utility"
          : "intro";
      const line = buildPassionFallbackLine({ locale, moment, motif });
      targetPage.text = ensurePunctuation(`${line} ${targetPage.text}`);
      patched.add(targetPage.page);
    }
  }

  if (
    anchors.refugePhrase &&
    (hasIssue(issues, "REFUGE_SEGMENT_MISSING") ||
      hasIssue(issues, "REFUGE_PHRASE_COUNT_INVALID"))
  ) {
    const refugeTargets = is12PageStory
      ? anchorsPlan.refugePages.pages
      : [14, 18, 24];
    const issuePagePreference = issues.find((entry) => entry.code === "REFUGE_SEGMENT_MISSING")?.page ?? null;
    const preferredPage =
      (issuePagePreference && byPage.get(clampPage(issuePagePreference))) ||
      byPage.get(refugeTargets[0] ?? (is12PageStory ? 8 : 14)) ||
      byPage.get(is12PageStory ? 8 : 14);
    if (preferredPage && !pagesContainingLiteral([preferredPage], anchors.refugePhrase).length) {
      const kind =
        preferredPage.page === (refugeTargets[2] ?? 12)
          ? "resolution"
          : preferredPage.page === (refugeTargets[1] ?? 10)
          ? "decision"
          : "failure";
      const line = buildRefugeInsertionLine({
        kind,
        locale,
        refugePhrase: anchors.refugePhrase,
        parentDisplayName: kind === "decision" ? anchors.parentName ?? null : null
      });
      preferredPage.text = ensurePunctuation(`${preferredPage.text} ${line}`);
      patched.add(preferredPage.page);
    }
  }

  if (anchors.refugePhrase && hasIssue(issues, "REFUGE_CONSECUTIVE")) {
    const refugePreservePages = (is12PageStory ? anchorsPlan.refugePages.pages : [14, 18, 24])
      .map((page) => normalizePageToStory(page, totalPages))
      .filter((page, index, arr) => page >= 1 && page <= totalPages && arr.indexOf(page) === index);
    for (const pageNumber of removeConsecutiveLiteralMentions({
      pages: nextPages,
      literal: anchors.refugePhrase,
      preservePages: refugePreservePages
    })) {
      patched.add(pageNumber);
    }
  }

  if (anchors.parentName && hasIssue(issues, "PARENT_NAME_COUNT_INVALID")) {
    let parentCount = countLiteralOccurrences(
      nextPages.map((page) => page.text).join(" "),
      anchors.parentName
    );
    if (parentCount > 2) {
      const genericParentName = /^(parent|maman|papa|mom|dad)$/i.test(String(anchors.parentName).trim());
      const changed = removeExtraLiteralMentions(
        nextPages,
        anchors.parentName,
        2,
        genericParentName
          ? locale.startsWith("fr")
            ? "un adulte proche"
            : "a caring adult"
          : locale.startsWith("fr")
          ? "son parent"
          : "their parent"
      );
      changed.forEach((page) => patched.add(page));
      parentCount = countLiteralOccurrences(nextPages.map((page) => page.text).join(" "), anchors.parentName);
      if (parentCount > 2) {
        const changedHardCap = removeExtraLiteralMentions(nextPages, anchors.parentName, 2, "");
        changedHardCap.forEach((page) => patched.add(page));
        parentCount = countLiteralOccurrences(nextPages.map((page) => page.text).join(" "), anchors.parentName);
      }
    }
    if (parentCount < 1) {
      const targetIssuePage =
        issues.find((entry) => entry.code === "PARENT_NAME_COUNT_INVALID")?.page ?? 10;
      const target =
        byPage.get(clampPage(targetIssuePage)) ??
        byPage.get(10) ??
        byPage.get(9) ??
        byPage.get(11);
      if (target && !pagesContainingLiteral([target], anchors.parentName).length) {
        const line = locale.startsWith("fr")
          ? `${anchors.parentName} reste un repere simple.`
          : `${anchors.parentName} remains a simple point of reference.`;
        target.text = ensurePunctuation(`${line} ${target.text}`);
        patched.add(target.page);
      }
    }
  }

  if (
    hasIssue(issues, "ANCHOR_ITALIC_TOO_LONG") ||
    hasIssue(issues, "ANCHOR_ITALICS_COUNT_INVALID") ||
    hasIssue(issues, "ANCHOR_ITALIC_TONE_DRIFT") ||
    hasIssue(issues, "ANCHOR_ITALIC_SOLVING_VERB")
  ) {
    for (const issue of issues) {
      const page = byPage.get(clampPage(issue.page));
      if (!page) continue;
      const before = page.text;
      page.text = truncateItalicSpans(page.text);
      if (before !== page.text) patched.add(page.page);
    }
    if (anchorMotif.anchorName) {
      const anchorVoicePageSet = new Set(anchorVoicePages);
      const strictAnchorIssuePages = new Set(
        issues
          .filter(
            (entry) =>
              entry.code === "ANCHOR_ITALICS_COUNT_INVALID" ||
              entry.code === "ANCHOR_ITALIC_TOO_LONG" ||
              entry.code === "ANCHOR_ITALIC_TONE_DRIFT" ||
              entry.code === "ANCHOR_ITALIC_SOLVING_VERB"
          )
          .map((entry) => clampPage(entry.page))
      );
      const targetItalicLines = 2;
      const normalizedTargetPages = [
        ...new Set(
          [...anchorVoicePages, ...strictAnchorIssuePages]
            .map((page) => clampPage(page))
            .filter((page) => byPage.has(page))
        )
      ].slice(0, targetItalicLines);

      for (const page of nextPages) {
        if (!countItalicSpansInText(page.text)) continue;
        const before = page.text;
        const isEndingPage = page.page === totalPages;
        const isTargetVoicePage = normalizedTargetPages.includes(page.page);
        if (isTargetVoicePage) {
          page.text = stripItalicMarkers(page.text);
        } else if (!isEndingPage || !hasIssue(issues, "SYMBOL_ENDING_ECHO_MISSING")) {
          page.text = stripItalicMarkers(page.text);
          if (isEndingPage && countItalicSpansInText(page.text) > 1) {
            for (const _pageNo of stripExtraItalicSpansAcrossPages([page], 1)) {
              // same page object mutated in place; mark below via before/after check
            }
          }
        }
        if (page.text !== before) patched.add(page.page);
      }
      const approvedLines = anchorMotif.anchorVoiceLines.length
        ? anchorMotif.anchorVoiceLines
        : locale.startsWith("fr")
        ? ["un pas doux suffit", "garde ton rythme, doucement"]
        : ["one gentle step is enough", "keep your rhythm, softly"];
      let lineIndex = 0;
      for (const pageNo of normalizedTargetPages) {
        const page = byPage.get(pageNo);
        if (!page) continue;
        const voiceLine = approvedLines[lineIndex % approvedLines.length] ?? approvedLines[0];
        lineIndex += 1;
        if (!voiceLine) continue;
        const before = page.text;
        page.text = ensurePunctuation(`${buildAnchorVoiceLine(locale, voiceLine)} ${stripItalicMarkers(page.text)}`);
        if (page.text !== before) {
          patched.add(page.page);
        }
      }
      let totalItalics = countItalicSpansAcrossPages(nextPages);
      for (const pageNo of stripExtraItalicSpansAcrossPages(
        nextPages.filter((page) => page.page !== totalPages),
        Math.max(0, targetItalicLines)
      )) {
        if (!normalizedTargetPages.includes(pageNo)) patched.add(pageNo);
      }
      totalItalics = countItalicSpansAcrossPages(nextPages);
      if (totalItalics < 2) {
        // Fallback: inject on the issue pages themselves if planned pages are unavailable/already occupied.
        for (const issue of issues.filter((entry) => entry.code === "ANCHOR_ITALICS_COUNT_INVALID")) {
          if (countItalicSpansAcrossPages(nextPages) >= 2) break;
          const page = byPage.get(clampPage(issue.page));
          if (!page) continue;
          const voiceLine = approvedLines[lineIndex % approvedLines.length] ?? approvedLines[0];
          lineIndex += 1;
          if (!voiceLine) continue;
          const before = page.text;
          page.text = ensurePunctuation(`${buildAnchorVoiceLine(locale, voiceLine)} ${stripItalicMarkers(page.text)}`);
          if (page.text !== before) {
            patched.add(page.page);
          }
        }
      }
      for (const pageNo of stripExtraItalicSpansAcrossPages(nextPages, 3)) {
        patched.add(pageNo);
      }
    }
  }

  if (hasIssue(issues, "BANNED_REASSURANCE")) {
    for (const issue of issues.filter((entry) => entry.code === "BANNED_REASSURANCE")) {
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
    hasIssue(issues, "META_TEXT_LEAK") ||
    hasIssue(issues, "LANGUAGE_LEAK_FR") ||
    hasIssue(issues, "BADGE_REWARD_LEAK")
  ) {
    for (const issue of issues.filter((entry) =>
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
          ? "L'enfant observe, respire, puis avance d'un pas choisi."
          : "The child watches, breathes, then takes one chosen step.";
      }
      if (before !== page.text) patched.add(page.page);
    }
  }

  if (hasIssue(issues, "SYMBOL_EXPLAINED")) {
    for (const issue of issues.filter((entry) => entry.code === "SYMBOL_EXPLAINED")) {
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
    hasIssue(issues, "SYMBOL_MISSING_EARLY") ||
    hasIssue(issues, "SYMBOL_LOW_OCCURRENCE") ||
    hasIssue(issues, "SYMBOL_DIRECTION_LATE_MISSING")
  ) {
    const centralIssuePages = issues
      .filter((entry) => entry.code === "SYMBOL_LOW_OCCURRENCE")
      .map((entry) => clampPage(entry.page))
      .filter((page, index, arr) => arr.indexOf(page) === index)
      .sort((a, b) => a - b);
    let centralPages = pagesContainingLiteral(nextPages, centralSymbolName);
    const ensureCentralSymbolOnPage = (pageNo: number, variant: "early" | "mid" | "late"): void => {
      const target = byPage.get(pageNo);
      if (!target) return;
      if (pagesContainingLiteral([target], centralSymbolName).length) return;
      const line = locale.startsWith("fr")
        ? variant === "early"
          ? `${centralSymbolName} apparait comme un repere discret.`
          : variant === "mid"
          ? `${centralSymbolName} revient et aide a garder le cap.`
          : `${centralSymbolName} reste present, sans tout expliquer.`
        : variant === "early"
        ? `${centralSymbolName} appears as a quiet landmark.`
        : variant === "mid"
        ? `${centralSymbolName} returns and helps keep direction.`
        : `${centralSymbolName} stays present, without explaining everything.`;
      target.text = ensurePunctuation(`${line} ${target.text}`);
      patched.add(target.page);
      centralPages = pagesContainingLiteral(nextPages, centralSymbolName);
    };

    const lowOccurrenceIssuePages = issues
      .filter((entry) => entry.code === "SYMBOL_LOW_OCCURRENCE")
      .map((entry) => clampPage(entry.page))
      .sort((a, b) => a - b);
    const obstacleMentions = pagesContainingLiteral(nextPages, obstacleSymbol);
    const directionMentions = pagesContainingLiteral(nextPages, directionSymbol);
    const targetEarly = byPage.get(4) ?? byPage.get(3) ?? byPage.get(2) ?? byPage.get(1);
    if (
      (hasIssue(issues, "SYMBOL_MISSING_EARLY") || hasIssue(issues, "SYMBOL_LOW_OCCURRENCE")) &&
      targetEarly &&
      !targetEarly.text.toLowerCase().includes(centralSymbolName.toLowerCase())
    ) {
      ensureCentralSymbolOnPage(targetEarly.page, "early");
    }
    if (
      !centralMatchesDirection &&
      targetEarly &&
      !targetEarly.text.toLowerCase().includes(directionSymbol.toLowerCase())
    ) {
      targetEarly.text = ensurePunctuation(`${directionSymbol} reste un repere discret. ${targetEarly.text}`);
      patched.add(targetEarly.page);
    }
    if (hasIssue(issues, "SYMBOL_LOW_OCCURRENCE")) {
      const preferredCentralPages = [
        ...centralIssuePages,
        normalizePageToStory(12, totalPages),
        normalizePageToStory(19, totalPages),
        normalizePageToStory(24, totalPages),
        totalPages
      ].filter((page, index, arr) => page >= 1 && page <= totalPages && arr.indexOf(page) === index);
      for (const pageNo of preferredCentralPages) {
        if (centralPages.length >= 3) break;
        ensureCentralSymbolOnPage(
          pageNo,
          pageNo <= 4 ? "early" : pageNo >= Math.max(9, totalPages - 2) ? "late" : "mid"
        );
      }
    }
    if (!obstacleMentions.length) {
      const obstacleTargetNo =
        lowOccurrenceIssuePages[0] ??
        normalizePageToStory(14, totalPages) ??
        Math.max(2, Math.floor(totalPages * 0.6));
      const obstacleTarget =
        byPage.get(obstacleTargetNo) ??
        byPage.get(normalizePageToStory(14, totalPages)) ??
        byPage.get(Math.max(2, Math.floor(totalPages * 0.6)));
      if (obstacleTarget && !obstacleTarget.text.toLowerCase().includes(obstacleSymbol.toLowerCase())) {
        obstacleTarget.text = ensurePunctuation(
          `${obstacleSymbol} revient comme un obstacle discret. ${obstacleTarget.text}`
        );
        patched.add(obstacleTarget.page);
      }
    }
    const lateIssuePage =
      issues.find((entry) => entry.code === "SYMBOL_DIRECTION_LATE_MISSING")?.page ??
      issues.find((entry) => entry.code === "SYMBOL_LOW_OCCURRENCE" && entry.page >= Math.max(9, totalPages - 3))
        ?.page ??
      normalizePageToStory(18, totalPages);
    const targetLate =
      byPage.get(lateIssuePage) ??
      byPage.get(totalPages) ??
      byPage.get(Math.max(1, totalPages - 1));
    if (
      !centralMatchesDirection &&
      targetLate &&
      !targetLate.text.toLowerCase().includes(directionSymbol.toLowerCase())
    ) {
      targetLate.text = ensurePunctuation(`${directionSymbol} guide encore le pas. ${targetLate.text}`);
      patched.add(targetLate.page);
    }
  }

  if (hasIssue(issues, "SYMBOL_ENDING_ECHO_MISSING")) {
    const page =
      byPage.get(issues.find((entry) => entry.code === "SYMBOL_ENDING_ECHO_MISSING")?.page ?? totalPages) ??
      byPage.get(totalPages);
    if (page) {
      const withoutExisting = page.text.replace(/\*([^*\n]+)\*/g, "").trim();
      page.text = ensurePunctuation(`*${endingEcho || directionSymbol}* ${withoutExisting}`);
      patched.add(page.page);
    }
  }

  if (hasIssue(issues, "SYMBOL_CONSECUTIVE")) {
    for (const pageNumber of removeConsecutiveSymbolMentions({ pages: nextPages, token: obstacleSymbol })) {
      patched.add(pageNumber);
    }
    for (const pageNumber of removeConsecutiveSymbolMentions({ pages: nextPages, token: directionSymbol })) {
      patched.add(pageNumber);
    }
  }

  if (
    hasIssue(issues, "SYMBOL_LOW_OCCURRENCE") ||
    hasIssue(issues, "SYMBOL_CONSECUTIVE") ||
    hasIssue(issues, "SYMBOL_DIRECTION_LATE_MISSING")
  ) {
    const lateStart = normalizePageToStory(17, totalPages);
    const obstacleHitPages = pagesContainingLiteral(nextPages, obstacleSymbol);
    const directionHitPages = pagesContainingLiteral(nextPages, directionSymbol);
    const issuePageCandidates = issues
      .filter((entry) => entry.code === "SYMBOL_LOW_OCCURRENCE")
      .map((entry) => clampPage(entry.page));
    const directionPreserve = new Set<number>();
    const obstaclePreserve = new Set<number>();
    const firstDirection = directionHitPages.find((page) => page <= 4) ?? directionHitPages[0];
    const lateDirection =
      [...directionHitPages].reverse().find((page) => page >= lateStart) ??
      [...directionHitPages].reverse()[0];
    const issueDirection = issuePageCandidates.find((page) => directionHitPages.includes(page));
    if (typeof firstDirection === "number") directionPreserve.add(firstDirection);
    if (typeof lateDirection === "number") directionPreserve.add(lateDirection);
    if (typeof issueDirection === "number") directionPreserve.add(issueDirection);
    const issueObstacle = issuePageCandidates.find((page) => obstacleHitPages.includes(page));
    if (typeof issueObstacle === "number") obstaclePreserve.add(issueObstacle);
    if (typeof obstacleHitPages[0] === "number") obstaclePreserve.add(obstacleHitPages[0]);
    if (typeof obstacleHitPages[obstacleHitPages.length - 1] === "number") {
      obstaclePreserve.add(obstacleHitPages[obstacleHitPages.length - 1]!);
    }
    for (const pageNumber of capSymbolMentionsWithPreserve({
      pages: nextPages,
      literal: obstacleSymbol,
      max: 3,
      preservePages: [...obstaclePreserve]
    })) {
      patched.add(pageNumber);
    }
    for (const pageNumber of capSymbolMentionsWithPreserve({
      pages: nextPages,
      literal: directionSymbol,
      max: 3,
      preservePages: [...directionPreserve]
    })) {
      patched.add(pageNumber);
    }

    let centralHitsNow = pagesContainingLiteral(nextPages, centralSymbolName);
    const centralIssuePages = issuePageCandidates
      .filter((page, index, arr) => arr.indexOf(page) === index)
      .sort((a, b) => a - b);
    const centralRepairTargets = [
      ...centralIssuePages,
      normalizePageToStory(4, totalPages),
      normalizePageToStory(9, totalPages),
      normalizePageToStory(12, totalPages),
      totalPages
    ].filter((page, index, arr) => page >= 1 && page <= totalPages && arr.indexOf(page) === index);
    for (const pageNo of centralRepairTargets) {
      if (centralHitsNow.length >= 3) break;
      const page = byPage.get(pageNo);
      if (!page) continue;
      if (pagesContainingLiteral([page], centralSymbolName).length) continue;
      const line = locale.startsWith("fr")
        ? pageNo >= Math.max(9, totalPages - 3)
          ? `${centralSymbolName} reste present, sans tout expliquer.`
          : `${centralSymbolName} revient comme un repere discret.`
        : pageNo >= Math.max(9, totalPages - 3)
        ? `${centralSymbolName} stays present, without explaining everything.`
        : `${centralSymbolName} returns as a quiet landmark.`;
      page.text = ensurePunctuation(`${line} ${page.text}`);
      patched.add(page.page);
      centralHitsNow = pagesContainingLiteral(nextPages, centralSymbolName);
    }

    let directionHitsNow = pagesContainingLiteral(nextPages, directionSymbol);
    if (!directionHitsNow.some((page) => page >= lateStart && page <= totalPages)) {
      const lateIssuePage = clampPage(
        issues.find((entry) => entry.code === "SYMBOL_DIRECTION_LATE_MISSING")?.page ??
          normalizePageToStory(18, totalPages)
      );
      const lateTarget =
        byPage.get(lateIssuePage) ?? byPage.get(totalPages) ?? byPage.get(Math.max(1, totalPages - 1));
      if (lateTarget && !pagesContainingLiteral([lateTarget], directionSymbol).length) {
        lateTarget.text = ensurePunctuation(`${directionSymbol} guide encore le pas. ${lateTarget.text}`);
        patched.add(lateTarget.page);
        directionHitsNow = pagesContainingLiteral(nextPages, directionSymbol);
      }
    }

    if (countLiteralOccurrences(nextPages.map((entry) => entry.text).join(" "), directionSymbol) > 3) {
      const preserveLate = [...directionHitsNow].reverse().find((page) => page >= lateStart);
      const preserveEarly = directionHitsNow.find((page) => page <= 4);
      const preserveIssue = centralIssuePages.find((page) => directionHitsNow.includes(page));
      for (const pageNumber of capSymbolMentionsWithPreserve({
        pages: nextPages,
        literal: directionSymbol,
        max: 3,
        preservePages: [preserveEarly, preserveLate, preserveIssue].filter(
          (page): page is number => typeof page === "number"
        )
      })) {
        patched.add(pageNumber);
      }
    }
  }

  if (hasIssue(issues, "UNIVERSE_COHESION_WEAK")) {
    const universeIssuePage =
      issues.find((entry) => entry.code === "UNIVERSE_COHESION_WEAK")?.page ??
      normalizePageToStory(14, totalPages);
    const target =
      byPage.get(universeIssuePage) ??
      byPage.get(Math.min(totalPages, 8)) ??
      byPage.get(totalPages);
    if (target) {
      const cue = universeProfile.sensoryCues[0] ?? universeProfile.recurringObject;
      const append = locale.startsWith("fr")
        ? `Le monde garde sa matiere: ${cue}.`
        : `The world keeps its texture: ${cue}.`;
      target.text = ensurePunctuation(`${target.text} ${append}`);
      patched.add(target.page);
    }
  }

  if (hasIssue(issues, "ARCHETYPE_BEHAVIOR_GENERIC")) {
    const archetypeIssuePage =
      issues.find((entry) => entry.code === "ARCHETYPE_BEHAVIOR_GENERIC")?.page ??
      normalizePageToStory(18, totalPages);
    const target =
      byPage.get(archetypeIssuePage) ??
      byPage.get(normalizePageToStory(18, totalPages)) ??
      byPage.get(normalizePageToStory(17, totalPages));
    if (target) {
      const action = archetypeProfile.decisionAction || archetypeProfile.microActions[0];
      const append = locale.startsWith("fr")
        ? `L'enfant choisit ${action}.`
        : `The child chooses to ${action}.`;
      target.text = ensurePunctuation(`${target.text} ${append}`);
      patched.add(target.page);
    }
  }

  if (hasIssue(issues, "ANCHOR_NAME_CONSECUTIVE")) {
    for (const literal of [anchors.doudouName, anchors.animalName, anchors.parentName]) {
      if (!literal) continue;
      for (const pageNumber of removeConsecutiveLiteralMentions({ pages: nextPages, literal })) {
        patched.add(pageNumber);
      }
    }
  }

  if (hasIssue(issues, "ANCHOR_NAME_OVERUSED")) {
    const replacement = "";
    for (const literal of [anchors.doudouName, anchors.animalName]) {
      if (!literal) continue;
      for (const pageNumber of capLiteralMentions({
        pages: nextPages,
        literal,
        max: 3,
        replacement
      })) {
        patched.add(pageNumber);
      }
    }
  }

  if (anchors.refugePhrase) {
    const refugePreservePages = (is12PageStory ? anchorsPlan.refugePages.pages : [14, 18, 24])
      .map((page) => normalizePageToStory(page, totalPages))
      .filter((page, index, arr) => page >= 1 && page <= totalPages && arr.indexOf(page) === index);
    const total = countLiteralOccurrences(nextPages.map((page) => page.text).join(" "), anchors.refugePhrase);
    if (total > 3) {
      const preservePage12 =
        is12PageStory &&
        issues.some(
          (issue) => issue.code === "REFUGE_SEGMENT_MISSING" && clampPage(issue.page) === 12
        ) &&
        hasLiteralInRange(nextPages, anchors.refugePhrase, 12, 12);
      const protectedPages = new Set<number>([
        ...refugePreservePages.filter((page) =>
          hasLiteralInRange(nextPages, String(anchors.refugePhrase), page, page)
        ),
        ...(preservePage12 ? [12] : [])
      ]);
      let currentTotal = total;
      while (currentTotal > 3) {
        const hitPages = pagesContainingLiteral(nextPages, anchors.refugePhrase)
          .sort((a, b) => a - b)
          .filter((page) => !protectedPages.has(page));
        const candidatePage = hitPages[hitPages.length - 1];
        if (!candidatePage) break;
        const page = byPage.get(candidatePage);
        if (!page) break;
        const before = page.text;
        page.text = ensurePunctuation(removeLiteralOccurrences(page.text, anchors.refugePhrase));
        if (page.text !== before) patched.add(page.page);
        currentTotal = countLiteralOccurrences(
          nextPages.map((entry) => entry.text).join(" "),
          anchors.refugePhrase
        );
      }
    }
    const refugeWindowStart = is12PageStory ? 7 : 13;
    const refugeWindowEnd = is12PageStory ? 10 : 18;
    if (!hasLiteralInRange(nextPages, anchors.refugePhrase, refugeWindowStart, refugeWindowEnd)) {
      const fallbackRefugePage =
        byPage.get(is12PageStory ? (anchorsPlan.refugePages.failure ?? 8) : 14) ??
        byPage.get(is12PageStory ? 8 : 14);
      if (fallbackRefugePage) {
        const line = buildRefugeInsertionLine({
          kind: "failure",
          locale,
          refugePhrase: anchors.refugePhrase,
          parentDisplayName: null
        });
        fallbackRefugePage.text = ensurePunctuation(`${fallbackRefugePage.text} ${line}`);
        patched.add(fallbackRefugePage.page);
      }
    }
    let refugeTotal = countLiteralOccurrences(nextPages.map((page) => page.text).join(" "), anchors.refugePhrase);
    while (refugeTotal > 3) {
      const removablePage = pagesContainingLiteral(nextPages, anchors.refugePhrase)
        .sort((a, b) => b - a)
        .find((page) => !refugePreservePages.includes(page));
      if (!removablePage) break;
      const page = byPage.get(removablePage);
      if (!page) break;
      const before = page.text;
      page.text = ensurePunctuation(removeLiteralOccurrences(page.text, anchors.refugePhrase));
      if (page.text !== before) patched.add(page.page);
      refugeTotal = countLiteralOccurrences(nextPages.map((entry) => entry.text).join(" "), anchors.refugePhrase);
    }
    for (const pageNumber of removeConsecutiveLiteralMentions({
      pages: nextPages,
      literal: anchors.refugePhrase,
      preservePages: refugePreservePages
    })) {
      patched.add(pageNumber);
    }
    refugeTotal = countLiteralOccurrences(nextPages.map((page) => page.text).join(" "), anchors.refugePhrase);
    if (refugeTotal < 2) {
      const refugeCandidates = [
        ...refugePreservePages,
        is12PageStory ? 8 : 14,
        is12PageStory ? 10 : 18,
        totalPages
      ].filter((page, index, arr) => page >= 1 && page <= totalPages && arr.indexOf(page) === index);
      let hitPages = pagesContainingLiteral(nextPages, anchors.refugePhrase).sort((a, b) => a - b);
      for (const candidatePage of refugeCandidates) {
        if (refugeTotal >= 2) break;
        if (hitPages.includes(candidatePage)) continue;
        if (hitPages.some((hit) => Math.abs(hit - candidatePage) === 1)) continue;
        const page = byPage.get(candidatePage);
        if (!page) continue;
        const kind: "failure" | "decision" | "resolution" =
          candidatePage === (refugePreservePages[2] ?? totalPages)
            ? "resolution"
            : candidatePage === (refugePreservePages[1] ?? normalizePageToStory(18, totalPages))
            ? "decision"
            : "failure";
        const line = buildRefugeInsertionLine({
          kind,
          locale,
          refugePhrase: anchors.refugePhrase,
          parentDisplayName: kind === "decision" ? anchors.parentName ?? null : null
        });
        page.text = ensurePunctuation(`${line} ${page.text}`);
        patched.add(page.page);
        hitPages = pagesContainingLiteral(nextPages, anchors.refugePhrase).sort((a, b) => a - b);
        refugeTotal = countLiteralOccurrences(nextPages.map((entry) => entry.text).join(" "), anchors.refugePhrase);
      }
    }
  }

  const finalWordRangePages = new Set<number>();
  for (const issue of issues) {
    if (
      issue.code === "WORD_UNDER_MIN" ||
      issue.code === "WORD_OVER_MAX" ||
      (issue.code === "ENDING_SUBTLE_OPENING_MISSING" && clampPage(issue.page) === totalPages)
    ) {
      finalWordRangePages.add(clampPage(issue.page));
    }
  }
  for (const pageNo of finalWordRangePages) {
    const page = byPage.get(pageNo);
    if (!page) continue;
    if (!shouldNormalizeWordRangeOnPage(issues, pageNo, totalPages)) continue;
    const before = page.text;
    if (countWords(page.text) < ageWordProfile.minWordsPerSpread) {
      ensureMinWordCountOnPage(
        page,
        ageWordProfile.minWordsPerSpread,
        ageWordProfile.maxWordsPerSpread,
        locale
      );
    }
    if (countWords(page.text) > ageWordProfile.maxWordsPerSpread) {
      enforceWordCapOnPage(page, ageWordProfile.maxWordsPerSpread);
    }
    if (page.text !== before) patched.add(page.page);
  }

  if (hasIssue(issues, "ENDING_SUBTLE_OPENING_MISSING")) {
    const targetPage = byPage.get(totalPages) ?? byPage.get(12) ?? byPage.get(clampPage(12));
    if (targetPage) {
      const cleanedEnding = stripEndingTemplateArtifacts(targetPage.text);
      if (cleanedEnding && cleanedEnding !== targetPage.text) {
        targetPage.text = cleanedEnding;
        patched.add(targetPage.page);
      }
    }
    if (ensureEndingSubtleOpening(targetPage, locale, ageWordProfile.maxWordsPerSpread) && targetPage) {
      if (countWords(targetPage.text) < ageWordProfile.minWordsPerSpread) {
        ensureMinWordCountOnPage(
          targetPage,
          ageWordProfile.minWordsPerSpread,
          ageWordProfile.maxWordsPerSpread,
          locale
        );
      }
      patched.add(targetPage.page);
    }
  }

  if (hasIssue(issues, "SYMBOL_CONSECUTIVE") || hasIssue(issues, "SYMBOL_LOW_OCCURRENCE")) {
    for (const pageNumber of rebalanceLiteralAcrossTargets({
      pages: nextPages,
      byPage,
      literal: directionSymbol,
      targets: normalizedDirectionTargets,
      maxMentions: 3,
      maxWords: ageWordProfile.maxWordsPerSpread,
      buildLine: (pageNo) =>
        locale.startsWith("fr")
          ? pageNo === normalizedDirectionTargets[normalizedDirectionTargets.length - 1]
            ? `${directionSymbol} guide encore le pas.`
            : `${directionSymbol} revient comme un repere discret.`
          : pageNo === normalizedDirectionTargets[normalizedDirectionTargets.length - 1]
          ? `${directionSymbol} still guides the next step.`
          : `${directionSymbol} returns as a quiet landmark.`
    })) {
      patched.add(pageNumber);
    }

    for (const pageNumber of rebalanceLiteralAcrossTargets({
      pages: nextPages,
      byPage,
      literal: obstacleSymbol,
      targets: normalizedObstacleTargets,
      maxMentions: 3,
      maxWords: ageWordProfile.maxWordsPerSpread,
      buildLine: () =>
        locale.startsWith("fr")
          ? `${obstacleSymbol} revient comme un obstacle discret.`
          : `${obstacleSymbol} returns as a quiet obstacle.`
    })) {
      patched.add(pageNumber);
    }
  }

  if (
    centralMatchesDirection &&
    (hasIssue(issues, "SYMBOL_LOW_OCCURRENCE") ||
      hasIssue(issues, "SYMBOL_DIRECTION_LATE_MISSING") ||
      hasIssue(issues, "SYMBOL_MISSING_EARLY"))
  ) {
    const lateStart = normalizePageToStory(17, totalPages);
    const issuePages = issues
      .filter((entry) => entry.code === "SYMBOL_LOW_OCCURRENCE")
      .map((entry) => clampPage(entry.page))
      .filter((page, index, arr) => arr.indexOf(page) === index)
      .sort((a, b) => a - b);
    const injectCentralOnPage = (pageNo: number, variant: "early" | "mid" | "late"): boolean => {
      const page = byPage.get(clampPage(pageNo));
      if (!page) return false;
      if (pagesContainingLiteral([page], centralSymbolName).length) return false;
      const before = page.text;
      const line = locale.startsWith("fr")
        ? variant === "early"
          ? `${centralSymbolName} apparait comme un repere discret.`
          : variant === "late"
          ? `${centralSymbolName} guide encore le pas.`
          : `${centralSymbolName} revient comme un repere discret.`
        : variant === "early"
        ? `${centralSymbolName} appears as a quiet landmark.`
        : variant === "late"
        ? `${centralSymbolName} still guides the next step.`
        : `${centralSymbolName} returns as a quiet landmark.`;
      page.text = ensurePunctuation(`${line} ${page.text}`);
      if (countWords(page.text) > ageWordProfile.maxWordsPerSpread) {
        page.text = trimToWordLimit(page.text, ageWordProfile.maxWordsPerSpread);
      }
      if (page.text !== before) {
        patched.add(page.page);
        return true;
      }
      return false;
    };

    let aliasHits = pagesContainingLiteral(nextPages, centralSymbolName).sort((a, b) => a - b);
    if (!aliasHits.some((page) => page <= 4)) {
      const earlyTarget = byPage.get(4) ?? byPage.get(3) ?? byPage.get(2) ?? byPage.get(1);
      if (earlyTarget) {
        injectCentralOnPage(earlyTarget.page, "early");
        aliasHits = pagesContainingLiteral(nextPages, centralSymbolName).sort((a, b) => a - b);
      }
    }
    if (!aliasHits.some((page) => page >= lateStart)) {
      const lateTargetPage =
        issuePages.find((page) => page >= lateStart) ??
        normalizePageToStory(18, totalPages) ??
        totalPages;
      injectCentralOnPage(lateTargetPage, "late");
      aliasHits = pagesContainingLiteral(nextPages, centralSymbolName).sort((a, b) => a - b);
    }
    const fillTargets = [
      ...issuePages,
      normalizePageToStory(12, totalPages),
      normalizePageToStory(19, totalPages),
      totalPages
    ].filter((page, index, arr) => page >= 1 && page <= totalPages && arr.indexOf(page) === index);
    for (const pageNo of fillTargets) {
      if (aliasHits.length >= 3) break;
      injectCentralOnPage(pageNo, pageNo >= lateStart ? "late" : pageNo <= 4 ? "early" : "mid");
      aliasHits = pagesContainingLiteral(nextPages, centralSymbolName).sort((a, b) => a - b);
    }

    aliasHits = pagesContainingLiteral(nextPages, centralSymbolName).sort((a, b) => a - b);
    if (aliasHits.length > 3) {
      const preserve = new Set<number>();
      const early = aliasHits.find((page) => page <= 4) ?? aliasHits[0];
      const late = [...aliasHits].reverse().find((page) => page >= lateStart) ?? aliasHits[aliasHits.length - 1];
      const issueMid = issuePages.find((page) => aliasHits.includes(page));
      if (typeof early === "number") preserve.add(early);
      if (typeof late === "number") preserve.add(late);
      if (typeof issueMid === "number") preserve.add(issueMid);
      for (const pageNo of capSymbolMentionsWithPreserve({
        pages: nextPages,
        literal: centralSymbolName,
        max: 3,
        preservePages: [...preserve]
      })) {
        patched.add(pageNo);
      }
    }

    aliasHits = pagesContainingLiteral(nextPages, centralSymbolName).sort((a, b) => a - b);
    if (aliasHits.length < 3) {
      for (const pageNo of [
        ...fillTargets,
        normalizePageToStory(4, totalPages),
        normalizePageToStory(9, totalPages),
        totalPages
      ].filter((page, index, arr) => page >= 1 && page <= totalPages && arr.indexOf(page) === index)) {
        if (aliasHits.length >= 3) break;
        injectCentralOnPage(pageNo, pageNo >= lateStart ? "late" : pageNo <= 4 ? "early" : "mid");
        aliasHits = pagesContainingLiteral(nextPages, centralSymbolName).sort((a, b) => a - b);
      }
    }
  }

  if (hasIssue(issues, "ENDING_SUBTLE_OPENING_MISSING")) {
    const targetPage = byPage.get(totalPages) ?? byPage.get(12) ?? byPage.get(clampPage(12));
    if (targetPage) {
      targetPage.text = stripEndingTemplateArtifacts(targetPage.text);
      if (ensureEndingSubtleOpening(targetPage, locale, ageWordProfile.maxWordsPerSpread)) {
        patched.add(targetPage.page);
      }
    }
  }

  return {
    story: { ...params.story, pages: nextPages },
    patchedPages: [...patched].sort((a, b) => a - b)
  };
}
