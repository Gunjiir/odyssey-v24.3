export const IMAGE_RENDER_PROMPT_VERSION = "v1" as const;

export const IMAGE_MASTER_PROMPT_V1 = `
Create one child-safe illustration.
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
NO TEXT, NO LETTERS, NO NUMBERS.
No watermark, no logo, no signature.
No gore, no nudity, no violence, correct anatomy, child-friendly.
`.trim();
