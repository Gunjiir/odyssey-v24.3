import type { StoryOutput } from "./storyOutput.schema.js";
import {
  hasEnglishLeak,
  hasMetaLeak,
  sanitizeNarrativeText,
  STORY_BADGE_FORBIDDEN_PATTERNS
} from "../story/sanitize/sanitizePageText.js";
import { sanitizeStoryTitle } from "../story/title.js";
import {
  joinSceneBlocks,
  splitTextIntoSceneBlocks,
  withCompatMirrors
} from "./storyOutput.schema.js";

const ENGLISH_MARKER_PATTERN =
  /\b(the|and|with|from|that|this|there|here|will|would|could|should|are|is|was|were|you|your|our|their|hero|story|scene|step|light|nearby)\b/i;
const QA_TEMPLATE_SENTENCE_PATTERNS: RegExp[] = [
  /\bcount three (?:calm )?breaths\b/i,
  /\boutput json\b/i,
  /\bbeat_tag\b/i,
  /\bsceneintent\b/i,
  /{{[^}]*}}/g
];

const TEMPLATE_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bdans son imagination,\s*\*([^*]+)\*\s*\.?/gi, "Dans un coin de sa pensee, $1."],
  [/\bla phrase est revenue:\s*["“]?([^"”]+)["”]?\s*\.\.\./gi, "$1."],
  [/\ble declencheur revient:\s*([^.!?]+)[.!?]?/gi, "$1 revient doucement."],
  [/\bun detail discret apparait:\s*([^.!?]+)[.!?]?/gi, "$1 apparait sans bruit."],
  [/\bau moment utile,\s*l['’]enfant\s+([^.!?]+)[.!?]?/gi, "Au bon moment, l'enfant $1."],
  [/\bau moment utile,\s*le\s+heros\s+([^.!?]+)[.!?]?/gi, "Au bon moment, l'enfant $1."],
  [/\ben echo final,\s*([^.!?]+)[.!?]?/gi, "$1."],
  [/\ben echo,\s*([^.!?]+)[.!?]?/gi, "$1."],
  [/\bas a final echo,\s*([^.!?]+)[.!?]?/gi, "$1."],
  [/\bas an echo,\s*([^.!?]+)[.!?]?/gi, "$1."],
  [/\breste en lisiere de la scene\b/gi, "reste au bord du decor"],
  [/\bscene\b/gi, "decor"],
  [/\ble\s+heros\s+utiliser\b/gi, "l'enfant utilise"],
  [/\ble\s+heros\b/gi, "l'enfant"],
  [/\*\s*([^*]+?)\s*\*/g, "$1"]
];

function normalizeString(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "";
  return String(value);
}

function stripBadgeWording(text: string): string {
  let next = String(text ?? "");
  for (const pattern of STORY_BADGE_FORBIDDEN_PATTERNS) {
    next = next.replace(pattern, " ");
  }
  return next.replace(/\s+/g, " ").trim();
}

function stripTemplateArtifacts(text: string): string {
  let next = String(text ?? "");
  next = next.replace(/\ble\s+heros\b/gi, "l'enfant");
  next = next.replace(/\bpremiere tentative echoue\b/gi, "la premiere tentative se complique");
  next = next.replace(/\bacte\s*\d+\b/gi, " ");
  next = next.replace(/\bbeat\b/gi, " ");
  for (const [pattern, replacement] of TEMPLATE_REPLACEMENTS) {
    next = next.replace(pattern, replacement);
  }
  next = next.replace(/\s+/g, " ").trim();
  return next;
}

function cleanSceneText(rawText: string, locale: string): string {
  const sanitized = sanitizeNarrativeText(rawText, locale).text;
  let next = stripBadgeWording(stripTemplateArtifacts(sanitized));
  for (const pattern of QA_TEMPLATE_SENTENCE_PATTERNS) {
    next = next.replace(pattern, " ");
  }
  return next.replace(/\s+/g, " ").trim();
}

function ensureParagraphMinimum(blocks: string[]): string[] {
  if (blocks.length !== 1) return blocks;
  const text = String(blocks[0] ?? "").trim();
  const commaParts = text.split(/,\s+/).map((part) => part.trim()).filter(Boolean);
  if (commaParts.length >= 2) {
    const midpoint = Math.ceil(commaParts.length / 2);
    return [
      `${commaParts.slice(0, midpoint).join(", ").replace(/[.!?]+$/g, "")}.`,
      `${commaParts.slice(midpoint).join(", ").replace(/^[a-zà-ÿ]/, (m) => m.toUpperCase()).replace(/[.!?]+$/g, "")}.`
    ];
  }
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < 8) return blocks;
  const midpoint = Math.ceil(words.length / 2);
  const first = words.slice(0, midpoint).join(" ").replace(/[.!?]+$/g, "");
  const second = words.slice(midpoint).join(" ").replace(/[.!?]+$/g, "");
  if (!first || !second) return blocks;
  return [
    `${first}.`,
    `${second.replace(/^[a-zà-ÿ]/, (m) => m.toUpperCase())}.`
  ];
}

export function normalizeStoryOutput(story: StoryOutput): StoryOutput {
  const locale = String((story as any)?.locale ?? "fr").toLowerCase();
  const simMode = String(process.env.ODYSSEY_SIM_MODE ?? "").toLowerCase() === "true";
  const sourceScenes =
    Array.isArray((story as any).scenes) && (story as any).scenes.length
      ? story.scenes
      : (Array.isArray((story as any).pages) ? story.pages : []).map((page: any) => ({
          spread: Number(page?.page ?? 0),
          beat_tag: page?.beat_tag ?? "explore",
          secondary_echo: page?.secondary_echo ?? null,
          blocks: splitTextIntoSceneBlocks(String(page?.text ?? ""), Number(page?.page ?? 0) || 1)
        }));
  const sourceSummaries =
    Array.isArray((story as any).scene_summaries) && (story as any).scene_summaries.length
      ? (story as any).scene_summaries
      : (Array.isArray((story as any).page_summaries) ? (story as any).page_summaries : []).map((summary: any) => ({
          spread: Number(summary?.page ?? 0),
          beat_tag: summary?.beat_tag ?? "explore",
          short_summary: String(summary?.short_summary ?? "").trim(),
          must_include:
            Array.isArray(summary?.must_include) && summary.must_include.length ? summary.must_include : ["HERO"]
        }));

  const scenes = sourceScenes.map((scene) => {
    const rawText = joinSceneBlocks(scene.blocks);
    const cleaned = cleanSceneText(rawText, locale);
    if (!cleaned) {
      throw new Error(`FAILED_STORY_NORMALIZATION: scene ${scene.spread} is empty after sanitization`);
    }
    if ((hasMetaLeak(cleaned) || hasEnglishLeak(cleaned, locale) || ENGLISH_MARKER_PATTERN.test(cleaned)) && !simMode) {
      throw new Error(`FAILED_STORY_NORMALIZATION: scene ${scene.spread} contains leakage`);
    }
    const blocks = ensureParagraphMinimum(splitTextIntoSceneBlocks(cleaned, scene.spread));
    if (!blocks.length) {
      throw new Error(`FAILED_STORY_NORMALIZATION: scene ${scene.spread} has no valid blocks`);
    }
    return {
      ...scene,
      blocks
    };
  });
  const normalized = withCompatMirrors({
    ...story,
    title: sanitizeStoryTitle(story.title) || normalizeString(story.title) || "Histoire",
    scenes,
    scene_summaries: sourceSummaries,
    climax_spreads:
      Array.isArray((story as any).climax_spreads) && (story as any).climax_spreads.length
        ? (story as any).climax_spreads
        : Array.isArray((story as any).climax_pages)
        ? (story as any).climax_pages
        : [1]
  });

  return {
    ...normalized,
    pages: normalized.pages.map((page) => ({
      ...page,
      sceneIntent: (page as any).sceneIntent ?? page.beat_tag,
      secondaryCharacters: Array.isArray((page as any).secondaryCharacters)
        ? (page as any).secondaryCharacters
        : [],
      externalChallenge: typeof (page as any).externalChallenge === "string" ? (page as any).externalChallenge : "",
      internalChallenge: typeof (page as any).internalChallenge === "string" ? (page as any).internalChallenge : ""
    }))
  };
}
