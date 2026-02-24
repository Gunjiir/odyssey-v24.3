import { createStoryOutputJsonSchema, STORY_OUTPUT_JSON_SCHEMA } from "./storyOutput.jsonschema.js";

export function getStoryJsonSchema(options?: { requireChallenges?: boolean }) {
  return createStoryOutputJsonSchema({ requireChallenges: options?.requireChallenges ?? false });
}

export const STORY_JSON_SCHEMA = STORY_OUTPUT_JSON_SCHEMA;
export const STORY_JSON_SCHEMA_NAME = "StoryV1";
