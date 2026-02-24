const beatTagEnum = ["intro", "explore", "challenge", "bond", "climax", "resolution"] as const;

const tokenEnum = [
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

export function createStoryOutputJsonSchema(options?: { requireChallenges?: boolean }) {
  const requireChallenges = options?.requireChallenges ?? false;
  const pageRequired = ["page", "text", "secondary_echo", "beat_tag"];
  if (requireChallenges) {
    pageRequired.push("sceneIntent", "secondaryCharacters", "externalChallenge", "internalChallenge");
  }
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "type",
      "title",
      "age_mode",
      "universe_category",
      "narrative_archetype",
      "hero",
      "book",
      "pages",
      "climax_pages",
      "final_badge",
      "closing_mantra",
      "page_summaries",
      "safety"
    ],
    properties: {
      type: { type: "string", enum: ["STORY_JSON"] },
      title: { type: "string" },
      age_mode: { type: "string", enum: ["COCON", "ACTION", "HEROIQUE"] },
      universe_category: { type: "string" },
      narrative_archetype: { type: "string" },
      hero: {
        type: "object",
        additionalProperties: false,
        required: ["name", "age", "gender", "avatar_description", "aura_color", "magic_symbol"],
        properties: {
          name: { type: "string" },
          age: { type: "number" },
          gender: { type: "string", enum: ["M", "F", "Neutre", "Unknown"] },
          avatar_description: { type: "string" },
          aura_color: { type: "string" },
          magic_symbol: { type: "string" }
        }
      },
      book: {
        type: "object",
        additionalProperties: false,
        required: ["total_pages", "climax_pages_count", "pegi_level"],
        properties: {
          total_pages: { type: "integer", minimum: 1 },
          climax_pages_count: { type: "integer", minimum: 1 },
          pegi_level: { type: "integer", enum: [3, 7] }
        }
      },
      pages: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: pageRequired,
          properties: {
            page: { type: "integer", minimum: 1 },
            text: { type: "string" },
            secondary_echo: { anyOf: [{ type: "string" }, { type: "null" }] },
            beat_tag: { type: "string", enum: [...beatTagEnum] },
            sceneIntent: { type: "string" },
            secondaryCharacters: { type: "array", items: { type: "string" } },
            externalChallenge: { type: "string" },
            internalChallenge: { type: "string" }
          }
        }
      },
      climax_pages: {
        type: "array",
        items: { type: "integer", minimum: 1 }
      },
      final_badge: { type: "string" },
      closing_mantra: { type: "string" },
      page_summaries: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["page", "beat_tag", "short_summary", "must_include"],
          properties: {
            page: { type: "integer", minimum: 1 },
            beat_tag: { type: "string", enum: [...beatTagEnum] },
            short_summary: { type: "string" },
            must_include: {
              type: "array",
              minItems: 1,
              items: { type: "string", enum: [...tokenEnum] }
            }
          }
        }
      },
      safety: {
        type: "object",
        additionalProperties: false,
        required: ["content_filter_strict", "hallucination_guard", "notes"],
        properties: {
          content_filter_strict: { type: "boolean" },
          hallucination_guard: { type: "boolean" },
          notes: { type: "string" }
        }
      }
    }
  } as const;
}

export const STORY_OUTPUT_JSON_SCHEMA = createStoryOutputJsonSchema({ requireChallenges: false });
