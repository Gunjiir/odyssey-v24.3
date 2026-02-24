import type { VariationItem } from "../types.js";

const ELEMENTS = [
  { id: "clairiere", label: "clairiere", tags: ["forest"] },
  { id: "grotte", label: "grotte", tags: ["mountain"] },
  { id: "pont", label: "pont", tags: ["river"] },
  { id: "ile", label: "ile", tags: ["ocean"] },
  { id: "jardin", label: "jardin", tags: ["magic"] },
  { id: "observatoire", label: "observatoire", tags: ["sky"] },
  { id: "rivage", label: "rivage", tags: ["ocean"] },
  { id: "atelier", label: "atelier", tags: ["city", "calm"] }
];

const FEATURES = [
  { id: "lanternes", label: "lanternes", tags: ["night"] },
  { id: "miroirs_eau", label: "miroirs d'eau", tags: ["water"] },
  { id: "piliers_cristal", label: "piliers de cristal", tags: ["magic"] },
  { id: "rubans_vent", label: "rubans de vent", tags: ["sky"] },
  { id: "carillons", label: "carillons", tags: ["calm"] }
];

export const SET_PIECE_POOL: VariationItem[] = ELEMENTS.flatMap((element) =>
  FEATURES.map((feature) => ({
    id: `${element.id}_${feature.id}`,
    tags: [...element.tags, ...feature.tags],
    text: `Une ${element.label} avec des ${feature.label}.`,
    visualHints: [element.label, feature.label]
  }))
);
