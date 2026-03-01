import { env } from "../infra/env.js";
import { createLLMProvider, type LLMProvider } from "../providers/llm/factory.js";
import type { GenerationInputV1 } from "../domain/generation/generationInput.js";
import type { StoryOutput } from "../domain/generation/storyOutput.schema.js";
import { assertNoForbiddenTerms } from "../domain/safety/promptSanitizer.js";
import { buildStagePrompt } from "../lib/prompting/stagePrompt.js";

export const BACK_COVER_SUMMARY_PROMPT_VERSION = "v4" as const;

const FORBIDDEN_WORDS = [
  "book",
  "story",
  "livre",
  "histoire",
  "odyssey",
  "promo",
  "promotion",
  "acheter",
  "commande",
  "abonnement",
  "unique",
  "meilleur",
  "morale",
  "moral"
];

const SPOILER_PATTERNS = [
  /\bd(?:e|é)nouement\b/i,
  /\bclimax\b/i,
  /\br(?:e|é)solution\b/i,
  /\b(?:tout|finally)\s+(?:rentre|revient|goes)\s+(?:dans|back)/i,
  /\bfin heureuse\b/i,
  /\b(?:happy|bonne)\s+ending\b/i
];

const MARKETING_PATTERNS = [
  /\bchef-d'oeuvre\b/i,
  /\binoubliable\b/i,
  /\b(?:a ne pas manquer|must-read)\b/i,
  /\bparfait pour\b/i
];

function countWords(text: string): number {
  const tokens = text.match(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g);
  return tokens ? tokens.length : 0;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countNameOccurrences(text: string, name: string): number {
  const trimmed = name.trim();
  if (!trimmed) return 0;
  const escaped = escapeRegExp(trimmed);
  const re = new RegExp(`(^|[^\\p{L}])${escaped}([^\\p{L}]|$)`, "giu");
  let count = 0;
  while (re.exec(text)) {
    count += 1;
  }
  return count;
}

function containsForbidden(text: string): boolean {
  const lowered = text.toLowerCase();
  return FORBIDDEN_WORDS.some((word) => lowered.includes(word));
}

function containsDisallowedPatterns(text: string): boolean {
  return [...SPOILER_PATTERNS, ...MARKETING_PATTERNS].some((pattern) => pattern.test(text));
}

function normalizeParagraph(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .trim();
}

function splitParagraphs(text: string): string[] {
  const normalized = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!normalized) return [];
  return normalized
    .split(/\n\s*\n/g)
    .map((paragraph) => normalizeParagraph(paragraph))
    .filter(Boolean);
}

function groupSentencesIntoParagraphs(text: string): string[] {
  const sentences = String(text ?? "")
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => normalizeParagraph(sentence))
    .filter(Boolean);
  if (sentences.length < 6) return [];
  const chunkSize = Math.ceil(sentences.length / 3);
  const paragraphs: string[] = [];
  for (let index = 0; index < sentences.length; index += chunkSize) {
    paragraphs.push(sentences.slice(index, index + chunkSize).join(" "));
  }
  return paragraphs.slice(0, 3);
}

export function validateBackCoverSummary(
  text: string
): { ok: true; wordCount: number } | { ok: false; reason: string } {
  const paragraphs = splitParagraphs(text);
  if (paragraphs.length !== 3) {
    return { ok: false, reason: `paragraph_count_${paragraphs.length}` };
  }
  const clean = paragraphs.join(" ");
  const wordCount = countWords(clean);
  if (wordCount < 120 || wordCount > 180) {
    return { ok: false, reason: `word_count_${wordCount}` };
  }
  if (containsForbidden(clean)) {
    return { ok: false, reason: "contains_forbidden" };
  }
  if (containsDisallowedPatterns(clean)) {
    return { ok: false, reason: "contains_disallowed_pattern" };
  }
  for (const paragraph of paragraphs) {
    const paragraphWords = countWords(paragraph);
    if (paragraphWords < 25 || paragraphWords > 75) {
      return { ok: false, reason: `paragraph_word_count_${paragraphWords}` };
    }
  }
  return { ok: true, wordCount };
}

function buildBackBlurbPrompt(input: GenerationInputV1, story: StoryOutput): string {
  const lang = input.languages.primary ?? "fr";
  const childName = input.child.name;
  const fear = input.fear.toSolve ?? "unknown";
  const universe = input.narrative.universeCategory ?? "FOREST";
  const archetype = input.narrative.archetype ?? "traveler";
  const summaries = story.page_summaries?.map((page) => `${page.page}: ${page.short_summary}`).join("\n");

  return buildStagePrompt("backCover", {
    locale: lang,
    universeCategory: universe,
    stagePayloadJson: JSON.stringify({ childName, fear, archetype }),
    stageIssuesJson: JSON.stringify({ summaries }),
    outputSchemaText: '{"p1":"...","p2":"...","p3":"..."}',
    extraConstraints: [
      "Write in French only.",
      "Return strict JSON only.",
      "Three paragraphs exactly, 120 to 180 words total.",
      "Mention the child name exactly once in paragraph 1 only.",
      "No spoiler of the climax or resolution.",
      "No marketing phrase, no moral, no mention of book/story/livre/histoire."
    ]
  }).prompt;
}

function parseDynamicParagraphs(raw: string): [string, string, string] | null {
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.p1 === "string" &&
      typeof parsed.p2 === "string" &&
      typeof parsed.p3 === "string"
    ) {
      return [parsed.p1, parsed.p2, parsed.p3];
    }
  } catch {
    // fall through
  }
  const paragraphs = splitParagraphs(raw);
  if (paragraphs.length === 3) {
    return [paragraphs[0], paragraphs[1], paragraphs[2]];
  }
  const grouped = groupSentencesIntoParagraphs(raw);
  if (grouped.length === 3) {
    return [grouped[0], grouped[1], grouped[2]];
  }
  return null;
}

function buildSummary(paragraphs: [string, string, string]): string {
  return paragraphs.map((paragraph) => normalizeParagraph(paragraph)).join("\n\n");
}

function buildFallbackParagraphs(input: GenerationInputV1): [string, string, string] {
  const child = input.child.name.trim() || "L'enfant";
  const universe = String(input.narrative.universeCategory ?? "un horizon lointain").toLowerCase();
  const fear = String(input.fear.toSolve ?? "l'inconnu").replace(/_/g, " ");
  const passion = String(input.passions.p1 ?? input.passions.p2 ?? "sa curiosite").replace(/_/g, " ");
  const archetype = String(input.narrative.archetype ?? "voyageur").replace(/_/g, " ");
  return [
    `${child} s'avance dans un ${universe} ou la beaute semble toujours cacher une profondeur de plus. Rien n'y est brutal, mais la tension demeure sensible: ${fear} accompagne l'air, les gestes, les silences, et transforme chaque seuil en promesse fragile, comme si le monde attendait qu'un regard plus confiant ose enfin s'y tenir.`,
    `Peu a peu, le voyage deplace l'enjeu. Il ne s'agit plus seulement de franchir des etapes, mais d'apprendre a respirer dans l'inattendu, a lire ce qui palpite sous les apparences, a laisser ${passion} devenir une force calme. Dans cette lumiere changeante, la posture de ${archetype} prend une tonalite plus intime, plus juste, plus profonde.`,
    `De page en page, quelque chose s'ouvre sans jamais tout se livrer. Une assurance neuve apparait, moins spectaculaire qu'essentielle, et laisse pressentir une croissance durable, un elan interieur capable d'accompagner longtemps apres la lecture. Le mystere reste intact, mais il n'a plus tout a fait la meme forme.`
  ];
}

export async function generateBackCoverSummary(params: {
  input: GenerationInputV1;
  story: StoryOutput;
  llm?: LLMProvider;
}): Promise<{ summary: string; prompt: string; promptVersion: typeof BACK_COVER_SUMMARY_PROMPT_VERSION }> {
  const llm =
    params.llm ??
    createLLMProvider({
      provider: env.LLM_PROVIDER,
      apiKey: env.OPENAI_API_KEY,
      baseUrl: env.OPENAI_BASE_URL,
      model: env.OPENAI_MODEL,
      timeoutMs: env.LLM_TIMEOUT_MS
    });

  const prompt = buildBackBlurbPrompt(params.input, params.story);
  assertNoForbiddenTerms("back_cover_summary.user", prompt);
  let lastLlmError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let raw: string;
    try {
      raw = await llm.generate({ system: "You are ODYSSEY_ENGINE.", user: prompt });
    } catch (error) {
      lastLlmError = error;
      continue;
    }
    const parsed = parseDynamicParagraphs(raw.trim());
    if (!parsed) continue;
    const summary = buildSummary(parsed);
    const validation = validateBackCoverSummary(summary);
    if (!validation.ok) continue;
    if (countNameOccurrences(summary, params.input.child.name) !== 1) continue;
    if (countNameOccurrences(parsed[0], params.input.child.name) !== 1) continue;
    if (countNameOccurrences(parsed[1], params.input.child.name) !== 0) continue;
    if (countNameOccurrences(parsed[2], params.input.child.name) !== 0) continue;
    return { summary, prompt, promptVersion: BACK_COVER_SUMMARY_PROMPT_VERSION };
  }

  if (lastLlmError) {
    console.warn(
      JSON.stringify({
        event: "back_cover_summary_llm_fallback",
        reason: String((lastLlmError as any)?.code ?? (lastLlmError as any)?.message ?? "unknown")
      })
    );
  }

  const fallback = buildSummary(buildFallbackParagraphs(params.input));
  return { summary: fallback, prompt, promptVersion: BACK_COVER_SUMMARY_PROMPT_VERSION };
}
