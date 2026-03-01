import { GenerationInputV1 } from "../generation/generationInput.js";
import { buildStagePrompt } from "../../lib/prompting/stagePrompt.js";
import type { PromptMode } from "../../lib/prompting/compact.js";
import { outputLanguageBlock } from "./blocks/outputLanguageBlock.js";

export const STORY_PROMPT_VERSION = "v2.0";

function safeSeason(value?: string): string {
  const raw = (value ?? "").toUpperCase();
  if (raw.includes("NOEL")) return "NOEL";
  if (raw.includes("HALLOWEEN")) return "HALLOWEEN";
  return "NONE";
}

export function buildStoryPromptV2(ctx: {
  generationInput: GenerationInputV1;
  seasonAddon?: string;
  continuityBlock?: string;
  variationPackBlock?: string;
  promptMode?: PromptMode;
}): { system: string; user: string } {
  const input = ctx.generationInput;
  const season = safeSeason(ctx.seasonAddon);
  const titleBuilt = buildStagePrompt("title", {
    mode: ctx.promptMode,
    promptVersion: STORY_PROMPT_VERSION,
    locale: input.languages.primary ?? "fr",
    universeCategory: input.narrative.universeCategory,
    childAge: input.child.age,
    agingMode: input.aging.mode
  });
  const built = buildStagePrompt("draft", {
    mode: ctx.promptMode,
    promptVersion: STORY_PROMPT_VERSION,
    locale: input.languages.primary ?? "fr",
    universeCategory: input.narrative.universeCategory,
    childAge: input.child.age,
    agingMode: input.aging.mode,
    season,
    seasonAddon: ctx.seasonAddon,
    continuityBlock: ctx.continuityBlock,
    variationBlock: ctx.variationPackBlock,
    inputVarsJson: JSON.stringify(input, null, 2),
    titleRulesText:
      "Top-level title only in `title` field. FR: 3-9 words, <=60 chars, no `peur`, no cliches.",
    outputSchemaText: "Output must conform to STORY_JSON_V3 contract.",
    extraConstraints: [
      `STORY MASTER PROMPT ${STORY_PROMPT_VERSION}`,
      "Write a children-safe standalone story for a 6-volume saga.",
      "Total story spreads required: 12.",
      "Physical book pages remain 24.",
      "Every spread must contain a narrative turn: action, obstacle, discovery, reversal, or decision.",
      "No static spreads: each spread advances the scenario with concrete peripeties.",
      "Each spread must contain 3-6 narrative blocks.",
      `FORM_INPUT_JSON=${JSON.stringify(input, null, 2)}`,
      "Every volume must remain fully understandable on its own.",
      "You may add 0-1 short hint of previous volumes, never dependency.",
      "COCON: max 1 secondary character.",
      "ACTION: max 2 secondary character.",
      "HEROIQUE: max 3 secondary character.",
      `title_stage_hash=${titleBuilt.meta.hash}`,
      outputLanguageBlock(input.languages.primary ?? "fr")
    ]
  });

  const system = `${built.system} Return STRICT JSON only, no markdown, no prose outside JSON.`;
  const user = built.prompt;

  return { system, user };
}
