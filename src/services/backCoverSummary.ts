import { env } from "../infra/env.js";
import { createLLMProvider, type LLMProvider } from "../providers/llm/factory.js";
import type { GenerationInputV1 } from "../domain/generation/generationInput.js";
import type { StoryOutput } from "../domain/generation/storyOutput.schema.js";
import { assertNoForbiddenTerms } from "../domain/safety/promptSanitizer.js";
import { buildStagePrompt } from "../lib/prompting/stagePrompt.js";

export const BACK_COVER_SUMMARY_PROMPT_VERSION = "v3" as const;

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
  "meilleur"
];

const FIXED_SENTENCE_1 = "Dans un monde où chaque pas révèle une part de lumière,";
const FIXED_SENTENCE_3 =
  "Guidé(e) par ce qui compte vraiment, il/elle apprend que le courage ne fait pas de bruit.";
const FIXED_SENTENCE_5 =
  "Et parfois, la plus grande aventure commence simplement par croire en soi.";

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
  return FORBIDDEN_WORDS.some((w) => lowered.includes(w));
}

function normalizeSentence(text: string): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return trimmed;
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function ensureWordCount(text: string, min: number, max: number): string {
  const words: string[] = text.match(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g) ?? [];
  if (words.length < min) {
    const fillers = [
      "avec",
      "des",
      "gestes",
      "simples",
      "et",
      "paisibles",
      "dans",
      "un",
      "élan",
      "doux",
      "et",
      "sincère"
    ];
    let idx = 0;
    while (words.length < min) {
      words.push(fillers[idx % fillers.length]);
      idx += 1;
    }
    return normalizeSentence(words.join(" "));
  }
  if (words.length > max) {
    return normalizeSentence(words.slice(0, max).join(" "));
  }
  return normalizeSentence(text);
}

function validateDynamicSentence(text: string): { ok: true } | { ok: false; reason: string } {
  const clean = text.replace(/\s+/g, " ").trim();
  const wordCount = countWords(clean);
  if (wordCount < 25 || wordCount > 40) {
    return { ok: false, reason: `dynamic_word_count_${wordCount}` };
  }
  if (containsForbidden(clean)) {
    return { ok: false, reason: "dynamic_contains_forbidden" };
  }
  return { ok: true };
}

export function validateBackCoverSummary(
  text: string
): { ok: true; wordCount: number } | { ok: false; reason: string } {
  const clean = text.replace(/\s+/g, " ").trim();
  const wordCount = countWords(clean);
  if (wordCount < 120 || wordCount > 170) {
    return { ok: false, reason: `word_count_${wordCount}` };
  }
  if (containsForbidden(clean)) {
    return { ok: false, reason: "contains_forbidden" };
  }
  return { ok: true, wordCount };
}

function buildBackBlurbPrompt(input: GenerationInputV1, story: StoryOutput): string {
  const lang = input.languages.primary ?? "fr";
  const childName = input.child.name;
  const fear = input.fear.toSolve ?? "a gentle fear";
  const badge = input.symbolism.finalBadge ?? "CALME";
  const summaries = story.page_summaries?.map((p) => `${p.page}: ${p.short_summary}`).join("\n");

  return buildStagePrompt("backCover", {
    locale: lang,
    universeCategory: input.narrative.universeCategory ?? "FOREST",
    stagePayloadJson: JSON.stringify({ childName, fear, badge }),
    stageIssuesJson: JSON.stringify({ summaries }),
    outputSchemaText: "{\"s2\":\"...\",\"s4\":\"...\"}",
    extraConstraints: ['No mention of "book", "story", "livre", "histoire".', "No emojis.", "No uppercase emphasis."]
  }).prompt;
}

function buildSummary(s2: string, s4: string): string {
  const sentence2 = normalizeSentence(s2);
  const sentence4 = normalizeSentence(s4);
  return [
    FIXED_SENTENCE_1,
    sentence2,
    FIXED_SENTENCE_3,
    sentence4,
    FIXED_SENTENCE_5
  ].join(" ");
}

function parseDynamicSentences(raw: string): { s2: string; s4: string } | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.s2 === "string" && typeof parsed.s4 === "string") {
      return { s2: parsed.s2, s4: parsed.s4 };
    }
  } catch {
    // Fall through to heuristic parsing.
  }
  const sentences = raw
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (sentences.length >= 2) {
    return { s2: sentences[0], s4: sentences[1] };
  }
  const byPunct = raw.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  if (byPunct.length >= 2) {
    return { s2: byPunct[0], s4: byPunct[1] };
  }
  return null;
}

function fallbackDynamicSentences(input: GenerationInputV1): { s2: string; s4: string } {
  const child = input.child.name;
  const universe = input.narrative.universeCategory ?? "monde";
  const passion = input.passions.p1 ?? input.passions.p2 ?? "curiosité";
  const fear = input.fear.toSolve ?? "l'inconnu";
  const s2 = ensureWordCount(
    `${child} découvre ${universe} avec une passion pour ${passion}, tandis que ${fear} revient doucement, comme un souffle timide qui invite à avancer sans se presser.`,
    40,
    40
  );
  const s4 = ensureWordCount(
    `Peu à peu, l'élan grandit, les repères se clarifient, et le chemin se ferme sur une présence apaisée qui transforme la peur en confiance tranquille et durable.`,
    40,
    40
  );
  return { s2, s4 };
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
    } catch (err) {
      lastLlmError = err;
      continue;
    }
    const parsed = parseDynamicSentences(raw.trim());
    if (!parsed) continue;
    const s2 = normalizeSentence(parsed.s2);
    const s4 = normalizeSentence(parsed.s4);
    const v2 = validateDynamicSentence(s2);
    const v4 = validateDynamicSentence(s4);
    if (!v2.ok || !v4.ok) continue;
    if (countNameOccurrences(s2, params.input.child.name) !== 1) continue;
    if (countNameOccurrences(s4, params.input.child.name) !== 0) continue;
    const summary = buildSummary(s2, s4);
    const validation = validateBackCoverSummary(summary);
    if (!validation.ok) {
      continue;
    }
    if (countNameOccurrences(summary, params.input.child.name) !== 1) {
      continue;
    }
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

  const fallback = fallbackDynamicSentences(params.input);
  let summary = buildSummary(fallback.s2, fallback.s4);
  if (countNameOccurrences(summary, params.input.child.name) !== 1) {
    const safeName = params.input.child.name.trim();
    const s2 = ensureWordCount(
      `${safeName} avance dans ${params.input.narrative.universeCategory ?? "un monde"} avec une passion douce, tandis qu'une peur discrète se présente sans bruit, laissant place à des gestes simples et un souffle apaisant.`,
      40,
      40
    );
    const s4 = ensureWordCount(
      `Peu à peu, la clarté revient, les repères se posent, et l'élan trouve son calme, transformant l'inquiétude en confiance posée, stable et chaleureuse.`,
      40,
      40
    );
    summary = buildSummary(s2, s4);
  }
  return { summary, prompt, promptVersion: BACK_COVER_SUMMARY_PROMPT_VERSION };
}
