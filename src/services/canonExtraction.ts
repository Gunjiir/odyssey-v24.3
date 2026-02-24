import type { GenerationInputV1 } from "../domain/generation/generationInput.js";
import type { StoryOutput } from "../domain/generation/storyOutput.schema.js";
import { env } from "../infra/env.js";

export type CanonFacts = {
  recurringCharacters: string[];
  magicalTool: string;
  symbol: string;
  learnedTheme: string;
  recurringPlace: string;
};

function normalizeText(value: string | null | undefined): string {
  if (!value) return "";
  return value.trim();
}

function buildSummary(params: { input: GenerationInputV1; story?: StoryOutput | null }): string {
  const child = normalizeText(params.input.child.name) || "L'enfant";
  const universe = normalizeText(params.input.narrative.universeCategory) || "son monde";
  const fear = normalizeText(params.input.fear.toSolve) || "une peur douce";
  const theme = normalizeText(params.input.inclusion.theme) || "le courage";
  const pet = normalizeText(params.input.anchors.pet.name);
  const companion = normalizeText(params.input.inclusion.companionName);
  const companions = [pet, companion].filter(Boolean).join(" et ");

  const base = companions
    ? `${child} avance dans ${universe} avec ${companions}, apprenant a apprivoiser ${fear} et a faire grandir ${theme}.`
    : `${child} avance dans ${universe}, apprenant a apprivoiser ${fear} et a faire grandir ${theme}.`;

  return base;
}

function trimSummary(text: string, maxLen = 800): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen).trim();
}

export function extractCanon(params: {
  input: GenerationInputV1;
  story?: StoryOutput | null;
}): { summary: string; facts: CanonFacts } {
  const summary = trimSummary(buildSummary(params));

  const recurringCharacters = [
    normalizeText(params.input.child.name),
    normalizeText(params.input.anchors.pet.name),
    normalizeText(params.input.inclusion.companionName)
  ].filter(Boolean);

  const facts: CanonFacts = {
    recurringCharacters,
    magicalTool: normalizeText(params.input.inclusion.magicalTool),
    symbol: normalizeText(params.input.symbolism.magicSymbol),
    learnedTheme: normalizeText(params.input.fear.toSolve || params.input.inclusion.theme),
    recurringPlace: normalizeText(params.input.narrative.universeCategory)
  };

  if (env.ODYSSEY_SIM_MODE) {
    return {
      summary,
      facts
    };
  }

  return {
    summary,
    facts
  };
}
