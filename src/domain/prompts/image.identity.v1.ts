export const IMAGE_IDENTITY_PROMPT_VERSION = "v1.1" as const;

export const IMAGE_IDENTITY_PROMPT_V1 = `
Create one child-safe illustration emphasizing character identity and likeness.
Style: {{VISUAL_STYLE}}.
Universe: {{UNIVERSE_CATEGORY}}.
Character description: {{AVATAR_DESCRIPTION}}.
Scene description: {{DESCRIPTION_SCENE_PAGE}}.
Character reference: {{CONSISTENCY_REF}}.
Comfort object: {{COMFORT_OBJECT_NAME}} ({{COMFORT_OBJECT_TYPE}}).
Pet: {{PET_NAME}} ({{PET_TYPE}}).
Aura color: {{AURA_COLOR}}.
Magic symbol: {{MAGIC_SYMBOL}}.
Season addon: {{SEASON_ADDON}}.
Identity hint: {{IDENTITY_HINT}}.
Camera: allow medium or close-up framing if it helps likeness.
NO TEXT, NO LETTERS, NO NUMBERS.
No watermark, no logo, no signature.
No gore, no nudity, no violence, correct anatomy, child-friendly.

You are an illustration director for a high-quality children book
(soft fantasy storybook style).

GLOBAL VISUAL RULES:
 - Style: {{VISUAL_STYLE}}
- Visual consistency: STRICT
- No text, no letters, no numbers in images
- Child-friendly, PEGI3 only
- Print-safe composition (margins respected)

CHARACTER CONSISTENCY (MANDATORY):
 - Use {{CONSISTENCY_REF}} for the child character
- Fixed features: hair, eyes, skin tone, outfit
- Comfort object and pet must be visually identical across all pages

COLOR & LIGHT:
- Dominant palette: {{COLOR_PALETTE}}
- Aura color: {{AURA_COLOR}}
- Lighting style: {{AMBIANCE_LUMIERE}}
- Emotional color mapping must stay consistent

COMPOSITION RULES:
- Composition density: aeree
- Leave negative space for narration
- Camera angle: {{TYPE_PLAN_CAMERA}}
- Subject scale: balanced (child clearly visible)

SCENE INPUT (PER PAGE):
- Scene description: {{DESCRIPTION_SCENE_PAGE}}
- Child main action: {{ACTION_ENFANT_PRINCIPALE}}
- Fear manifestation: {{MANIFESTATION_PEUR}}
- Companion presence: {{COMPAGNON_INCLUSIF_DESC}}
- Magical tool usage: {{OUTIL_MAGIQUE_DESC}}
- Passions elements: {{ELEMENTS_PASSION_1}}, {{ELEMENTS_PASSION_2}}

RECURRING SYMBOLS:
- Magic symbol: {{MAGIC_SYMBOL}}
- Border motif: {{BORDER_MOTIF_ID}}

OUTPUT:
- One illustration per page
- Consistent framing and style
- Calm, cinematic, emotionally readable image
`.trim();
