import type { VariationItem } from "../types.js";

const BASE: Array<VariationItem> = [
  { id: "hesitation", tags: ["cocon", "intro"], text: "Une hesitation a faire le premier pas" },
  { id: "impatience", tags: ["action"], text: "Une impatience qui pousse a aller trop vite" },
  { id: "doute", tags: ["heroique"], text: "Un doute sur sa propre idee" },
  { id: "peur_tromper", tags: ["cocon"], text: "La peur de se tromper" },
  { id: "envie_seul", tags: ["action"], text: "L'envie de tout faire seul" },
  { id: "timidite", tags: ["cocon"], text: "Une timidite a parler" },
  { id: "tension", tags: ["heroique"], text: "Une tension qui serre les epaules" },
  { id: "fierte_brule", tags: ["action"], text: "Une fierte qui veut briller" },
  { id: "manque_confiance", tags: ["cocon"], text: "Un manque de confiance passager" },
  { id: "attente", tags: ["calm"], text: "L'attente d'un signe rassurant" }
];

const CONTEXTS: Array<VariationItem> = [
  { id: "debut", tags: ["intro"], text: "au debut du chemin" },
  { id: "choix", tags: ["challenge"], text: "devant un choix nouveau" },
  { id: "accelere", tags: ["challenge"], text: "quand tout s'accelere" },
  { id: "regard", tags: ["bond"], text: "face au regard des autres" }
];

export const INTERNAL_CHALLENGE_POOL: VariationItem[] = BASE.flatMap((base) =>
  CONTEXTS.map((ctx) => ({
    id: `${base.id}_${ctx.id}`,
    tags: [...base.tags, ...ctx.tags],
    text: `${base.text} ${ctx.text}.`,
    rarity: base.rarity ?? "common"
  }))
);
