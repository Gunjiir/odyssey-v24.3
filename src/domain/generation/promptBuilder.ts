import { STORY_MASTER_PROMPT_VERSION } from "../prompts/story.master.js";
import { STORY_PROMPT_VERSION as STORY_PROMPT_V2_VERSION, buildStoryPromptV2 } from "../prompts/story.master.v2.js";
import { GenerationInputV1 } from "./generationInput.js";
import { outputLanguageBlock } from "../prompts/blocks/outputLanguageBlock.js";
import { buildStagePrompt } from "../../lib/prompting/stagePrompt.js";

const ALLOWED_TOKENS = [
  "HERO",
  "COMFORT_OBJECT",
  "PET",
  "INCLUSIVE_COMPANION",
  "MAGICAL_TOOL",
  "AURA_GLOW",
  "MAGIC_SYMBOL",
  "FEAR_CUE",
  "FINAL_BADGE",
  "UNIVERSE_FEATURE",
  "PASSION_1_CUE",
  "PASSION_2_CUE",
  "PARENT_PHRASE_REFUGE_MOMENT"
] as const;

export function buildLockedPromptV1(
  input: GenerationInputV1,
  seasonAddon?: string,
  continuityBlock?: string,
  _variationPackBlock?: string
): {
  schemaVersion: 1;
  promptVersion: typeof STORY_MASTER_PROMPT_VERSION;
  system: string;
  user: string;
} {
  const inputVars = {
    CHILD_NAME: input.child.name,
    CHILD_AGE: input.child.age,
    CHILD_GENDER: input.child.gender,
    AVATAR_DESCRIPTION: input.child.avatarDescription,
    AGING_MODE: input.aging.mode,
    COMFORT_OBJECT_NAME: input.anchors.comfortObject.name,
    COMFORT_OBJECT_TYPE: input.anchors.comfortObject.type,
    PET_NAME: input.anchors.pet.name,
    PET_TYPE: input.anchors.pet.type,
    PARENT_NAME: input.anchors.parent.name,
    PARENT_PHRASE_REFUGE: input.anchors.parent.phraseRefuge,
    INCLUSIVE_COMPANION_NAME: input.inclusion.companionName,
    INCLUSION_THEME: input.inclusion.theme,
    MAGICAL_TOOL: input.inclusion.magicalTool,
    INCLUSION_POWER: input.inclusion.power,
    EMOTIONAL_PROFILE_ID: input.inclusion.emotionalProfileId ?? "none",
    UNIVERSE_CATEGORY: input.narrative.universeCategory,
    NARRATIVE_ARCHETYPE: input.narrative.archetype,
    PASSION_1: input.passions.p1,
    PASSION_2: input.passions.p2,
    FEAR_TO_SOLVE: input.fear.toSolve,
    AURA_COLOR: input.symbolism.auraColor,
    MAGIC_SYMBOL: input.symbolism.magicSymbol,
    FINAL_BADGE: input.symbolism.finalBadge,
    LANGUAGE_PRIMARY: input.languages.primary,
    LANGUAGE_SECONDARY: input.languages.secondary,
    VOLUME_NUMBER: input.volumeNumber ?? 1,
    TOTAL_PAGES_BOOK: input.book.totalPages,
    CLIMAX_PAGES_COUNT: input.book.climaxPagesCount,
    PEGI_LEVEL: input.safety.pegiLevel,
    CONTENT_FILTER_STRICT: input.safety.contentFilterStrict,
    HALLUCINATION_GUARD: input.safety.hallucinationGuard
  };

  const outputSchema = `{
  "type": "STORY_JSON_V3",
  "title": "string",
  "age_mode": "COCON|ACTION|HEROIQUE",
  "universe_category": "string",
  "narrative_archetype": "string",
  "hero": {
    "name": "string",
    "age": number,
    "gender": "M|F|Neutre|Unknown",
    "avatar_description": "string",
    "aura_color": "string",
    "magic_symbol": "string"
  },
  "book": {
    "total_spreads": 12,
    "physical_pages": 24,
    "pegi_level": 3|7
  },
  "scenes": [
    {
      "spread": number,
      "blocks": ["string", "..."],
      "secondary_echo": "string|null",
      "beat_tag": "intro|explore|challenge|bond|climax|resolution"
    }
  ],
  "climax_spreads": [number],
  "final_badge": "string",
  "closing_mantra": "string",
  "scene_summaries": [
    {
      "spread": number,
      "beat_tag": "intro|explore|challenge|bond|climax|resolution",
      "short_summary": "string",
      "must_include": ["HERO", "..."]
    }
  ],
  "image_directives": [
    {
      "spread": number,
      "subject": "string",
      "setting": "string",
      "visible_action": "string",
      "visible_emotion": "string",
      "required_props": ["string"],
      "continuity": {
        "hero_markers": "string",
        "recurring_object": "string"
      },
      "composition": "string",
      "lighting": "string",
      "palette_words": ["string", "string", "string"],
      "avoid": ["string", "string", "string", "string", "string"]
    }
  ],
  "safety": {
    "content_filter_strict": boolean,
    "hallucination_guard": boolean,
    "notes": "string"
  }
}`;

  const languagePrimary = input.languages.primary ?? "fr";
  const built = buildStagePrompt("draft", {
    promptVersion: STORY_MASTER_PROMPT_VERSION,
    locale: languagePrimary,
    universeCategory: input.narrative.universeCategory,
    childAge: input.child.age,
    agingMode: input.aging.mode,
    seasonAddon: seasonAddon ?? null,
    continuityBlock: continuityBlock ?? null,
    inputVarsJson: JSON.stringify(inputVars, null, 2),
    outputSchemaText: outputSchema,
    extraConstraints: [
      `ALLOWED_TOKENS_JSON=${JSON.stringify(ALLOWED_TOKENS)}`,
      "NARRATIVE DYNAMICS (MANDATORY): every spread must contain a concrete event, obstacle, or decision that changes the situation.",
      "NARRATIVE DYNAMICS (MANDATORY): include setbacks and peripeties; avoid static descriptive spreads.",
      "TOTAL_SPREADS_BOOK=12",
      "PHYSICAL_PAGES_BOOK=24",
      `FORM_INPUT_JSON=${JSON.stringify(input, null, 2)}`,
      outputLanguageBlock(languagePrimary)
    ]
  });

  return {
    schemaVersion: 1,
    promptVersion: STORY_MASTER_PROMPT_VERSION,
    system: built.system,
    user: built.prompt
  };
}




function isStoryPromptV2Enabled(): boolean {
  return process.env.STORY_PROMPT_VERSION === "v2";
}

export function getActiveStoryPromptVersion(): string {
  return isStoryPromptV2Enabled() ? STORY_PROMPT_V2_VERSION : STORY_MASTER_PROMPT_VERSION;
}

export function buildStoryPrompt(
  input: GenerationInputV1,
  seasonAddon?: string,
  continuityBlock?: string,
  variationPackBlock?: string
): {
  schemaVersion: 1;
  promptVersion: string;
  system: string;
  user: string;
} {
  if (isStoryPromptV2Enabled()) {
    const prompt = buildStoryPromptV2({
      generationInput: input,
      seasonAddon,
      continuityBlock,
      variationPackBlock
    });
    return {
      schemaVersion: 1,
      promptVersion: STORY_PROMPT_V2_VERSION,
      system: prompt.system,
      user: prompt.user
    };
  }

  return buildLockedPromptV1(input, seasonAddon, continuityBlock, variationPackBlock);
}
