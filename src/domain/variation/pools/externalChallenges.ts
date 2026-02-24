import type { VariationItem } from "../types.js";

const BASE: Array<VariationItem> = [
  { id: "bridge_mist", tags: ["forest", "intro"], text: "Un pont de brume scintillante" },
  { id: "river_lights", tags: ["river", "night"], text: "Une riviere de lumieres flottantes" },
  { id: "path_vines", tags: ["forest", "challenge"], text: "Un sentier de lianes entremeles" },
  { id: "gate_frost", tags: ["winter", "noel"], text: "Une porte de givre delicat", rarity: "uncommon" },
  { id: "canyon_echo", tags: ["mountain"], text: "Un canyon aux echos doux" },
  { id: "maze_lanterns", tags: ["night", "city"], text: "Un labyrinthe de lanternes" },
  { id: "garden_time", tags: ["magic"], text: "Un jardin qui change d'heure", rarity: "uncommon" },
  { id: "stairs_moon", tags: ["sky"], text: "Des marches posees vers la lune", rarity: "rare" },
  { id: "tunnel_wind", tags: ["sky", "action"], text: "Un tunnel de vent leger" },
  { id: "lake_crystal", tags: ["water"], text: "Un lac de cristal fragile" },
  { id: "island_floating", tags: ["sky", "magic"], text: "Une ile flottante", rarity: "uncommon" },
  { id: "library_hidden", tags: ["library", "calm"], text: "Une bibliotheque cachee" }
];

const TWISTS: Array<VariationItem> = [
  { id: "shift", tags: ["change"], text: "qui change doucement de forme" },
  { id: "rhythm", tags: ["patience"], text: "qui demande un rythme lent et regulier" },
  { id: "whispers", tags: ["clue"], text: "qui murmure des indices discrets" },
  { id: "rearrange", tags: ["focus"], text: "qui se recompose quand on hesite" },
  { id: "cooperate", tags: ["team"], text: "qui s'ouvre a une cooperation simple" }
];

export const EXTERNAL_CHALLENGE_POOL: VariationItem[] = BASE.flatMap((base) =>
  TWISTS.map((twist) => ({
    id: `${base.id}_${twist.id}`,
    tags: [...base.tags, ...twist.tags],
    text: `${base.text} ${twist.text}.`,
    rarity: base.rarity ?? "common"
  }))
);
