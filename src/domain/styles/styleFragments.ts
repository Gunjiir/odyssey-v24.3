import {
  STYLE_ID_ANIM_3D,
  STYLE_ID_AQUARELLE_CINEMA,
  STYLE_ID_CONTE_2D,
  STYLE_ID_COMICS_POP,
  STYLE_ID_BRIQUES,
  type VisualStyleId
} from "./visualStyles.js";

export function styleToBookPrompt(styleId: VisualStyleId): string {
  if (styleId === STYLE_ID_ANIM_3D) {
    return "Modern 3D animated storybook look, vibrant colors, detailed textures, cinematic lighting, friendly shapes";
  }
  if (styleId === STYLE_ID_AQUARELLE_CINEMA) {
    return "Cinematic watercolor and gouache, lush natural backgrounds, soft nostalgic mood";
  }
  if (styleId === STYLE_ID_CONTE_2D) {
    return "Classic 2D storybook illustration, clean lines, rich flat colors, fairytale charm";
  }
  if (styleId === "anime_shonen") {
    return "Dynamic shonen anime, sharp expressive lines, energetic composition, motion effects";
  }
  if (styleId === STYLE_ID_COMICS_POP) {
    return "Comic pop art, halftone textures, bold outlines, neon accents, urban vibe";
  }
  if (styleId === "watercolor_soft") {
    return "Soft watercolor illustration, pastel tones, gentle edges, calming atmosphere";
  }
  if (styleId === "oil_painting") {
    return "Oil painting look, visible brush strokes, rich texture, museum-quality feel";
  }
  if (styleId === "charcoal_pastel") {
    return "Charcoal and pastel drawing, strong contrast, authentic handmade look";
  }
  if (styleId === "magical_stained_glass") {
    return "Magical stained-glass aesthetic, saturated colors, thick black leading outlines, luminous";
  }
  if (styleId === "ligne_claire") {
    return "Ligne claire, flat colors, minimal shading, very clean forms";
  }
  if (styleId === "papercut") {
    return "Papercut layered paper illustration, depth through stacked layers, soft shadows";
  }
  if (styleId === "claymation") {
    return "Claymation look, tactile rounded forms, warm cozy stop-motion feel";
  }
  if (styleId === "pixel_art") {
    return "Retro pixel art 16-bit style, crisp pixel blocks, limited palette";
  }
  if (styleId === STYLE_ID_BRIQUES) {
    return "Brick-built toy world style, chunky geometry, playful";
  }
  if (styleId === "pop_up_book") {
    return "Pop-up book illustration, paper relief, cut-out layers, storybook depth";
  }
  if (styleId === "calligraphy_artistic") {
    return "Calligraphy-inspired ornamental motifs, brush textures integrated into borders (no text characters)";
  }
  if (styleId === "inclusive_cyberpunk") {
    return "Inclusive cyberpunk, neon tech, assistive tools as heroic gear, sleek futuristic";
  }
  if (styleId === "steampunk_copper") {
    return "Copper steampunk, gears, steam inventions, warm metallic tones";
  }
  if (styleId === "ancient_mythology") {
    return "Ancient mythology fresco/parchment vibe, timeless symbolic composition";
  }
  if (styleId === "doodle_art") {
    return "Doodle sketchbook ink style, playful hand-drawn outlines, minimal color accents";
  }
  return "Soft watercolor illustration, pastel tones, gentle edges, calming atmosphere";
}
