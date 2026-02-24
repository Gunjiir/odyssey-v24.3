export type ImageMode = "IDENTITY" | "SCENERY";

export const IDENTITY_BLOCK = `MODE BLOCK — IDENTITY
- Likeness priority for the child hero: stable face shape and stable hair.
- Keep facial identity consistent with reference cues across pages.
- Anti-warp constraints: no distorted face, no asymmetry, no melted features.
- Close-up framing is allowed when it supports emotion and readability.`;

export const SCENERY_BLOCK = `MODE BLOCK — SCENERY
- Use wide shot composition and show full body when the child appears.
- No portrait framing, no close-up face.
- Child should be smaller in frame so environment remains prominent.
- Emphasize environment storytelling and scene composition.`;

export function composeImagePromptWithMode(basePrompt: string, mode: ImageMode): string {
  return `${basePrompt}\n\n${mode === "IDENTITY" ? IDENTITY_BLOCK : SCENERY_BLOCK}`;
}
