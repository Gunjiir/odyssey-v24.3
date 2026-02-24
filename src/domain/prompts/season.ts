import { SeasonId } from "../catalogs/season.js";

export function seasonPromptAddon(seasonId: SeasonId, language: string): string {
  if (!seasonId || seasonId === "NONE") return "";
  const map: Record<SeasonId, string> = {
    NONE: "",
    HALLOWEEN: "Gentle spooky but PEGI-safe, pumpkins, warm lanterns, friendly mood, no fear.",
    CHRISTMAS: "Cozy winter lights, kindness, family warmth, soft snow, cheerful atmosphere.",
    NEW_YEAR: "Celebratory light, peaceful wishes, calm fireworks glow, hopeful tone.",
    EASTER: "Spring flowers, gentle eggs and baskets, soft pastel mood.",
    SUMMER: "Sunny exploration, bright skies, playful outdoor vibe, calm warmth.",
    BACK_TO_SCHOOL: "Fresh start, friendly classroom motifs, curiosity and confidence.",
    WINTER: "Quiet winter landscapes, cozy scarves, soft light, no harsh cold.",
    SPRING: "Blooming gardens, fresh air, light rainbows, gentle renewal.",
    RAMADAN: "Peaceful evening lanterns, warm sharing, calm night sky, respectful tone."
  };
  const text = map[seasonId] ?? "";
  return text ? `Seasonal tone: ${text}` : "";
}

export function seasonWorkbookAddon(seasonId: SeasonId): string {
  if (!seasonId || seasonId === "NONE") return "";
  const map: Record<SeasonId, string> = {
    NONE: "",
    HALLOWEEN: "Add pumpkin and lantern motifs as line art decorations.",
    CHRISTMAS: "Add gentle winter lights and stars as line art decorations.",
    NEW_YEAR: "Add subtle fireworks and ribbon motifs as line art decorations.",
    EASTER: "Add spring flowers and egg shapes as line art decorations.",
    SUMMER: "Add sun and beach motifs as line art decorations.",
    BACK_TO_SCHOOL: "Add friendly school icons like pencils or books as line art decorations.",
    WINTER: "Add snowflake motifs as line art decorations.",
    SPRING: "Add blossoms and butterflies as line art decorations.",
    RAMADAN: "Add lantern motifs and crescent shapes as line art decorations."
  };
  const text = map[seasonId] ?? "";
  return text ? `Seasonal decor: ${text}` : "";
}


