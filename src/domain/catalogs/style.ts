import { z } from "zod";
import { visualStyleIdSchema, type VisualStyleId, VISUAL_STYLES } from "../styles/visualStyles.js";

export type VisualStyleCatalogId = VisualStyleId;
export const visualStyleCatalogSchema = visualStyleIdSchema;
export const visualStyleCatalog = VISUAL_STYLES;

export const COLOR_PALETTE_IDS = ["soft_pastel", "warm_cozy", "bold_contrast", "cool_night", "neon_pop"] as const;
export type ColorPaletteId = (typeof COLOR_PALETTE_IDS)[number];
export const colorPaletteSchema = z.enum(COLOR_PALETTE_IDS);
export const COLOR_PALETTES = [
  { id: "soft_pastel", labelFr: "Pastel doux" },
  { id: "warm_cozy", labelFr: "Chaud et cosy" },
  { id: "bold_contrast", labelFr: "Contraste fort" },
  { id: "cool_night", labelFr: "Nuit fraiche" },
  { id: "neon_pop", labelFr: "Neon pop" }
] as const;


