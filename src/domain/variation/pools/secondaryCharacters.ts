import type { VariationItem } from "../types.js";

const ANIMALS = [
  { id: "renard", label: "renard", tags: ["forest"] },
  { id: "chouette", label: "chouette", tags: ["forest", "night"] },
  { id: "tortue", label: "tortue", tags: ["water", "calm"] },
  { id: "loutre", label: "loutre", tags: ["water", "play"] },
  { id: "cerf", label: "cerf", tags: ["forest"] },
  { id: "lapin", label: "lapin", tags: ["field"] },
  { id: "panda", label: "panda", tags: ["forest", "calm"] },
  { id: "dauphin", label: "dauphin", tags: ["ocean"] },
  { id: "cheval", label: "cheval", tags: ["field"] },
  { id: "koala", label: "koala", tags: ["forest", "calm"] }
];

const TRAITS = [
  { id: "sage", label: "sage", action: "partage un conseil simple", tags: ["cocon"] },
  { id: "curieux", label: "curieux", action: "pose des questions utiles", tags: ["action"] },
  { id: "patient", label: "patient", action: "montre comment ralentir", tags: ["cocon"] },
  { id: "joueur", label: "joueur", action: "transforme le defi en jeu", tags: ["action"] },
  { id: "calme", label: "calme", action: "rassure par sa presence", tags: ["cocon"] },
  { id: "bricoleur", label: "bricoleur", action: "invente une petite solution", tags: ["heroique"] },
  { id: "malin", label: "malin", action: "voit un detail qui aide", tags: ["heroique"] },
  { id: "lumineux", label: "lumineux", action: "fait apparaitre un repere doux", tags: ["calm"] }
];

export const SECONDARY_CHARACTER_POOL: VariationItem[] = ANIMALS.flatMap((animal) =>
  TRAITS.map((trait) => ({
    id: `${trait.id}_${animal.id}`,
    tags: [...animal.tags, ...trait.tags],
    text: `Un ${animal.label} ${trait.label} qui ${trait.action}.`
  }))
);
