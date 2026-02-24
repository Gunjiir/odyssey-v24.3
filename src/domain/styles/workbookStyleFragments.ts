import { STYLE_ID_COMICS_POP, type VisualStyleId } from "./visualStyles.js";

export function styleToWorkbookPrompt(styleId: VisualStyleId): string {
  const base =
    "Black and white line art only, pure white background, thick outlines, no shading, printable worksheet";

  if (styleId === STYLE_ID_COMICS_POP) {
    return `${base}, comic panel framing and halftone-like border shapes (line art only)`;
  }
  if (styleId === "ancient_mythology") {
    return `${base}, fresco-like border ornaments (line art only)`;
  }
  if (styleId === "doodle_art") {
    return `${base}, sketchy playful line style (still clean and printable)`;
  }
  if (styleId === "ligne_claire") {
    return `${base}, very clean, high readability outlines`;
  }
  if (styleId === "calligraphy_artistic") {
    return `${base}, ornamental border motifs inspired by calligraphy strokes (no letters)`;
  }
  return base;
}
