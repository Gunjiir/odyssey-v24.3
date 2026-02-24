export type AgingMode = "COCON" | "ACTION" | "HEROIQUE";

export interface GenerationContext {
  CHILD_NAME: string;
  CHILD_AGE: number;
  AGING_MODE: AgingMode;
  UNIVERSE_CATEGORY: string;
  NARRATIVE_ARCHETYPE: string;
  COMFORT_OBJECT_NAME: string;
  PET_NAME: string;
  PARENT_NAME: string;
  PARENT_PHRASE_REFUGE: string;
  INCLUSIVE_COMPANION_NAME: string;
  INCLUSION_THEME: string;
  INCLUSION_POWER: string;
  MAGICAL_TOOL: string;
  PASSION_1: string;
  PASSION_2: string;
  FEAR_TO_SOLVE: string;
  AURA_COLOR: string;
  MAGIC_SYMBOL: string;
  FINAL_BADGE: string;
  LANGUAGE_PRIMARY: string;
  TOTAL_PAGES: number;
}
