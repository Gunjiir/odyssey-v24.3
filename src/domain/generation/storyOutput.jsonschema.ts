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

export function createStoryOutputJsonSchema() {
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
      "scenes",
      "climax_spreads",
      "final_badge",
      "closing_mantra",
      "scene_summaries",
      "safety"
    ],
    properties: {
      type: { type: "string", enum: ["STORY_JSON_V3"] },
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
        required: ["total_spreads", "physical_pages", "pegi_level"],
        properties: {
          total_spreads: { type: "integer", minimum: 1 },
          physical_pages: { type: "integer", minimum: 1 },
          pegi_level: { type: "integer", enum: [3, 7] }
        }
      },
      scenes: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["spread", "beat_tag", "blocks", "secondary_echo"],
          properties: {
            spread: { type: "integer", minimum: 1 },
            beat_tag: { type: "string", enum: [...beatTagEnum] },
            blocks: {
              type: "array",
              minItems: 3,
              maxItems: 6,
              items: { type: "string" }
            },
            secondary_echo: { anyOf: [{ type: "string" }, { type: "null" }] }
          }
        }
      },
      climax_spreads: {
        type: "array",
        items: { type: "integer", minimum: 1 }
      },
      final_badge: { type: "string" },
      closing_mantra: { type: "string" },
      scene_summaries: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["spread", "beat_tag", "short_summary", "must_include"],
          properties: {
            spread: { type: "integer", minimum: 1 },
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

export const STORY_OUTPUT_JSON_SCHEMA = createStoryOutputJsonSchema();
