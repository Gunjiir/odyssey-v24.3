export type VariationRarity = "common" | "uncommon" | "rare";

export type VariationItem = {
  id: string;
  tags: string[];
  text: string;
  visualHints?: string[];
  rarity?: VariationRarity;
};

export type AgeMode = "COCON" | "ACTION" | "HEROIQUE";
