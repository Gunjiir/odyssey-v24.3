import type { StoryOutput } from "./storyOutput.schema.js";

const FRENCH_STOPWORDS = [
  "de",
  "la",
  "le",
  "les",
  "des",
  "du",
  "un",
  "une",
  "et",
  "dans",
  "que",
  "qui",
  "pour",
  "avec",
  "sur",
  "au",
  "aux",
  "ce",
  "cette",
  "ces",
  "est",
  "sont",
  "en",
  "à"
];

function countStopwords(text: string): number {
  const normalized = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, " ")
    .replace(/[^a-z\s]/g, " ");
  const tokens = normalized.split(/\s+/).filter(Boolean);
  if (!tokens.length) return 0;
  const set = new Set(FRENCH_STOPWORDS);
  let count = 0;
  for (const token of tokens) {
    if (set.has(token)) count += 1;
  }
  return count;
}

function collectStoryText(story: StoryOutput): string {
  const parts: string[] = [];
  if (story.title) parts.push(story.title);
  if (story.closing_mantra) parts.push(story.closing_mantra);
  for (const page of story.pages) {
    if (page.text) parts.push(page.text);
    if (page.externalChallenge) parts.push(page.externalChallenge);
    if (page.internalChallenge) parts.push(page.internalChallenge);
  }
  for (const summary of story.page_summaries) {
    if (summary.short_summary) parts.push(summary.short_summary);
  }
  return parts.join(" ");
}

export function shouldRetryForLanguage(story: StoryOutput, lang: string): boolean {
  const target = String(lang || "fr").toLowerCase();
  if (!target || target === "fr" || target.startsWith("fr")) return false;
  const text = collectStoryText(story);
  const stopwordCount = countStopwords(text);
  return stopwordCount >= 6;
}
