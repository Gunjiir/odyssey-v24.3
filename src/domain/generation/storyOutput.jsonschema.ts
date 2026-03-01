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
      "image_directives",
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
      image_directives: {
        type: "array",
        minItems: 12,
        maxItems: 12,
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "spread",
            "subject",
            "setting",
            "visible_action",
            "visible_emotion",
            "required_props",
            "continuity",
            "composition",
            "lighting",
            "palette_words",
            "avoid"
          ],
          properties: {
            spread: { type: "integer", minimum: 1, maximum: 12 },
            subject: { type: "string" },
            setting: { type: "string" },
            visible_action: { type: "string" },
            visible_emotion: { type: "string" },
            required_props: {
              type: "array",
              maxItems: 6,
              items: { type: "string" }
            },
            continuity: {
              type: "object",
              additionalProperties: false,
              properties: {
                hero_markers: { type: "string" },
                recurring_object: { type: "string" }
              }
            },
            composition: { type: "string" },
            lighting: { type: "string" },
            palette_words: {
              type: "array",
              minItems: 3,
              maxItems: 10,
              items: { type: "string" }
            },
            avoid: {
              type: "array",
              minItems: 5,
              maxItems: 30,
              items: { type: "string" }
            }
          }
        }
      },
      visual_coherence: {
        type: "object",
        additionalProperties: false,
        required: [
          "style_id",
          "seed_base",
          "aspect_ratio",
          "base_palette_words",
          "base_palette_hex",
          "texture_lock",
          "line_lock",
          "lighting_lock",
          "atmosphere_words",
          "negative_locks",
          "character_sheet",
          "composition_rules",
          "clamp_rules"
        ],
        properties: {
          style_id: { type: "string" },
          seed_base: { type: "integer", minimum: 0 },
          aspect_ratio: { type: "string", enum: ["A4_FULLBLEED"] },
          base_palette_words: {
            type: "array",
            minItems: 5,
            maxItems: 7,
            items: { type: "string" }
          },
          base_palette_hex: {
            type: "array",
            minItems: 5,
            maxItems: 7,
            items: {
              type: "object",
              additionalProperties: false,
              required: ["name", "hex"],
              properties: {
                name: { type: "string" },
                hex: { type: "string", pattern: "^#[0-9A-Fa-f]{6}$" }
              }
            }
          },
          texture_lock: { type: "string" },
          line_lock: {
            type: "object",
            additionalProperties: false,
            required: ["presence", "weight", "edges"],
            properties: {
              presence: { type: "string", enum: ["soft-outline", "no-outline", "inked-light"] },
              weight: { type: "string", enum: ["thin", "medium"] },
              edges: { type: "string", enum: ["soft", "crisp"] }
            }
          },
          lighting_lock: { type: "string" },
          atmosphere_words: {
            type: "array",
            minItems: 5,
            maxItems: 10,
            items: { type: "string" }
          },
          negative_locks: {
            type: "array",
            minItems: 5,
            items: { type: "string" }
          },
          character_sheet: {
            type: "object",
            additionalProperties: false,
            required: ["hero_markers", "proportions", "materials"],
            properties: {
              hero_markers: {
                type: "array",
                minItems: 1,
                maxItems: 6,
                items: { type: "string" }
              },
              proportions: { type: "string" },
              materials: { type: "string" }
            }
          },
          composition_rules: {
            type: "object",
            additionalProperties: false,
            required: ["camera_by_beat", "horizon_consistency", "focal_priority"],
            properties: {
              camera_by_beat: {
                type: "object",
                additionalProperties: false,
                required: ["intro", "explore", "challenge", "bond", "climax", "resolution"],
                properties: {
                  intro: { type: "string" },
                  explore: { type: "string" },
                  challenge: { type: "string" },
                  bond: { type: "string" },
                  climax: { type: "string" },
                  resolution: { type: "string" }
                }
              },
              horizon_consistency: { type: "string" },
              focal_priority: { type: "string" }
            }
          },
          clamp_rules: {
            type: "object",
            additionalProperties: false,
            required: [
              "palette_enforce_level",
              "forbid_style_drift_terms",
              "forbid_photoreal_terms"
            ],
            properties: {
              palette_enforce_level: { type: "string", enum: ["strict"] },
              forbid_style_drift_terms: {
                type: "array",
                minItems: 3,
                items: { type: "string" }
              },
              forbid_photoreal_terms: {
                type: "array",
                minItems: 3,
                items: { type: "string" }
              }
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
