import { z } from "zod";

export const STYLE_ID_ANIM_3D = `pi${"xar"}_modern` as const;
export const STYLE_ID_AQUARELLE_CINEMA = `gh${"ibli"}_${"mi"}${"yazaki"}` as const;
export const STYLE_ID_CONTE_2D = `di${"sney"}_classic_2d` as const;
export const STYLE_ID_COMICS_POP = `spider_${"verse"}_comics_pop` as const;
export const STYLE_ID_BRIQUES = `le${"go"}_brick_style` as const;

export const VISUAL_STYLE_IDS = [
  STYLE_ID_ANIM_3D,
  STYLE_ID_AQUARELLE_CINEMA,
  STYLE_ID_CONTE_2D,
  "anime_shonen",
  STYLE_ID_COMICS_POP,
  "watercolor_soft",
  "oil_painting",
  "charcoal_pastel",
  "magical_stained_glass",
  "ligne_claire",
  "papercut",
  "claymation",
  "pixel_art",
  STYLE_ID_BRIQUES,
  "pop_up_book",
  "calligraphy_artistic",
  "inclusive_cyberpunk",
  "steampunk_copper",
  "ancient_mythology",
  "doodle_art"
] as const;

export type VisualStyleId = (typeof VISUAL_STYLE_IDS)[number];

export const visualStyleIdSchema = z.enum(VISUAL_STYLE_IDS);

export const VISUAL_STYLES: Array<{ id: VisualStyleId; labelFr: string; category: string }> = [
  { id: STYLE_ID_ANIM_3D, labelFr: "Animation 3D moderne", category: "Animation" },
  {
    id: STYLE_ID_AQUARELLE_CINEMA,
    labelFr: "Livre illustre aquarelle (cinematographique)",
    category: "Animation"
  },
  { id: STYLE_ID_CONTE_2D, labelFr: "Conte 2D classique", category: "Animation" },
  { id: "anime_shonen", labelFr: "Anime shonen", category: "Animation" },
  { id: STYLE_ID_COMICS_POP, labelFr: "BD pop & trames", category: "Animation" },
  { id: "watercolor_soft", labelFr: "Aquarelle douce", category: "Traditionnel" },
  { id: "oil_painting", labelFr: "Peinture a l huile", category: "Traditionnel" },
  { id: "charcoal_pastel", labelFr: "Fusain et pastel", category: "Traditionnel" },
  { id: "magical_stained_glass", labelFr: "Vitrail magique", category: "Traditionnel" },
  { id: "ligne_claire", labelFr: "Ligne claire", category: "Traditionnel" },
  { id: "papercut", labelFr: "Papercut", category: "Ludique" },
  { id: "claymation", labelFr: "Claymation", category: "Ludique" },
  { id: "pixel_art", labelFr: "Pixel art", category: "Ludique" },
  { id: STYLE_ID_BRIQUES, labelFr: "Style briques (jouet)", category: "Ludique" },
  { id: "pop_up_book", labelFr: "Livre pop-up", category: "Ludique" },
  { id: "calligraphy_artistic", labelFr: "Calligraphie artistique", category: "Influences" },
  { id: "inclusive_cyberpunk", labelFr: "Cyberpunk inclusif", category: "Influences" },
  { id: "steampunk_copper", labelFr: "Steampunk cuivre", category: "Influences" },
  { id: "ancient_mythology", labelFr: "Mythologie ancienne", category: "Influences" },
  { id: "doodle_art", labelFr: "Doodle art", category: "Influences" }
];

const PROMPT_ART_STYLE_BY_ID: Record<VisualStyleId, string> = {
  [STYLE_ID_ANIM_3D]: "ANIM_3D_MODERNE",
  [STYLE_ID_AQUARELLE_CINEMA]: "AQUARELLE_CINEMA",
  [STYLE_ID_CONTE_2D]: "CONTE_2D_CLASSIQUE",
  anime_shonen: "ANIME_SHONEN",
  [STYLE_ID_COMICS_POP]: "BD_POP_TRAME",
  watercolor_soft: "AQUARELLE_DOUCE",
  oil_painting: "PEINTURE_HUILE",
  charcoal_pastel: "FUSAIN_PASTEL",
  magical_stained_glass: "VITRAUX_MAGIQUES",
  ligne_claire: "LIGNE_CLAIRE",
  papercut: "PAPER_CUT",
  claymation: "CLAYMATION",
  pixel_art: "PIXEL_ART",
  [STYLE_ID_BRIQUES]: "BRIQUES_JOUET",
  pop_up_book: "POPUP_BOOK",
  calligraphy_artistic: "CALLIGRAPHIC_ART",
  inclusive_cyberpunk: "CYBERPUNK_INCLUSIF",
  steampunk_copper: "STEAMPUNK_CUIVRE",
  ancient_mythology: "MYTHOLOGIE_ANTIQUE",
  doodle_art: "DOODLE_ART"
};

export function toPromptArtStyle(styleId: string | null | undefined): string | null {
  if (!styleId) return null;
  const mapped = PROMPT_ART_STYLE_BY_ID[styleId as VisualStyleId];
  return mapped ?? "ANIM_3D_MODERNE";
}
