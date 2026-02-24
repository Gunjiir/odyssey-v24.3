import { buildPrompt } from "../prompts/promptBuilder.js";
import { COVER_MASTER_PROMPT_VERSION } from "../prompts/cover.master.js";
import { BOOK_SAFETY_SUFFIX, HARD_NO_TEXT } from "../styles/hardRules.js";
import { styleToBookPrompt } from "../styles/styleFragments.js";
import type { GenerationInputV1 } from "./generationInput.js";
import type { VisualStyleId } from "../styles/visualStyles.js";

const COVER_FRONT_BLOCK = [
  "Dedicated front cover illustration only.",
  "Full bleed illustration.",
  "Strong central composition.",
  "Clear space in the top third for title placement (no text rendered).",
  "Child visible, medium shot preferred.",
  "Emotional turning point mood aligned with the narrative arc.",
  "NO TEXT, NO LETTERS, NO WATERMARK."
].join(" ");

const COVER_BACK_BLOCK = [
  "Dedicated back cover illustration only.",
  "Full bleed illustration, minimal continuation of the front mood.",
  "Softer composition, less detail.",
  "Leave clear space at the bottom center for a printed URL (do not include text).",
  "No title space needed.",
  "NO TEXT, NO LETTERS, NO WATERMARK."
].join(" ");

function buildCharacterBible(input: GenerationInputV1): string {
  const child = input.child.avatarDescription ?? "child hero";
  const comfort = input.anchors.comfortObject.name
    ? `${input.anchors.comfortObject.name} (${input.anchors.comfortObject.type ?? "comfort object"})`
    : "comfort object";
  const pet = input.anchors.pet.name
    ? `${input.anchors.pet.name} (${input.anchors.pet.type ?? "pet"})`
    : "pet companion";
  const companion = input.inclusion.companionName ?? "inclusive companion";
  const tool = input.inclusion.magicalTool ?? "magical tool";
  const aura = input.symbolism.auraColor ?? "soft aura";
  const symbol = input.symbolism.magicSymbol ?? "gentle symbol";
  const universe = input.narrative.universeCategory ?? "storybook universe";
  const intensity =
    input.aging.mode === "HEROIQUE"
      ? "epic cadence with deeper contrast"
      : input.aging.mode === "ACTION"
      ? "balanced cadence with clear movement"
      : "gentle cadence with soft contrast";
  const consistency = input.visual.consistencyRef
    ? `Consistency ref: ${input.visual.consistencyRef}.`
    : "";
  return [
    `Child: ${child}.`,
    `Comfort object: ${comfort}.`,
    `Pet: ${pet}.`,
    `Inclusive companion: ${companion}.`,
    `Magical tool: ${tool}.`,
    `Aura color: ${aura}.`,
    `Magic symbol: ${symbol}.`,
    `Universe: ${universe}.`,
    `Intensity lighting note: ${intensity}.`,
    consistency
  ]
    .filter(Boolean)
    .join(" ");
}

export function buildCoverPromptLockedV1(params: {
  input: GenerationInputV1;
  cover: "front" | "back";
}): { promptVersion: typeof COVER_MASTER_PROMPT_VERSION; prompt: string } {
  const styleId = (params.input.visual.style ?? "watercolor_soft") as VisualStyleId;
  const styleFragment = `${styleToBookPrompt(styleId)}. ${HARD_NO_TEXT}. ${BOOK_SAFETY_SUFFIX}.`;
  const characterBible = buildCharacterBible(params.input);
  const coverBlock = params.cover === "front" ? COVER_FRONT_BLOCK : COVER_BACK_BLOCK;

  const prompt = buildPrompt({
    templateId: "cover",
    version: COVER_MASTER_PROMPT_VERSION,
    context: {
      variables: {
        STYLE_FRAGMENT: styleFragment,
        CHARACTER_BIBLE: characterBible,
        COVER_BLOCK: coverBlock
      }
    }
  });

  return { promptVersion: COVER_MASTER_PROMPT_VERSION, prompt };
}
