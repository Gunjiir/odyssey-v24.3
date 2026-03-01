import { describe, expect, it } from "vitest";
import { generateBackCoverSummary, validateBackCoverSummary } from "../backCoverSummary.js";

const baseInput: any = {
  schemaVersion: 1,
  child: { name: "Lina", age: 6, gender: "F", avatarDescription: "Enfant douce" },
  aging: { mode: "COCON" },
  anchors: {
    comfortObject: { name: "Doudou", type: "teddy" },
    pet: { name: "Milo", type: "cat" },
    parent: { name: "Parent", phraseRefuge: "Tout va bien." }
  },
  inclusion: {
    companionName: "Ami",
    theme: "acceptance",
    magicalTool: "lantern",
    power: "courage"
  },
  narrative: { universeCategory: "FOREST", archetype: "tiny_explorer" },
  passions: { p1: "music", p2: "puzzles" },
  fear: { toSolve: "new_places" },
  symbolism: {
    auraColor: "blue",
    magicSymbol: "spiral_star",
    finalBadge: "star_friend"
  },
  visual: {
    style: "AQUARELLE",
    colorPalette: "soft_pastel",
    consistencyRef: null
  },
  languages: { primary: "fr", secondary: null },
  book: { totalPages: 24, climaxPagesCount: 3 },
  story: { totalPages: 24 },
  workbook: { totalPages: 50 },
  safety: { pegiLevel: 3, contentFilterStrict: true, hallucinationGuard: true }
};

const story: any = {
  page_summaries: Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    short_summary: "Scene calme.",
    beat_tag: "explore",
    must_include: ["HERO"]
  }))
};

describe("back cover summary", () => {
  it("validates a three-paragraph synopsis and rejects marketing leakage", () => {
    const okText = [
      "Lina traverse une lisiere lumineuse ou chaque silence semble garder une question en reserve, et l'inconnu s'approche avec douceur sans jamais se refermer. Sous la beaute du decor, une attente ancienne semble accompagner chacun de ses gestes.",
      "Peu a peu, le voyage transforme sa facon d'ecouter le monde, de sentir son propre rythme et de tenir debout devant ce qui l'impressionne encore. Les repaires changent, la respiration s'approfondit, et l'elan interieur gagne en clarte.",
      "Quelque chose s'ouvre alors, plus vaste que la simple traversee, et laisse pressentir une croissance intime qui accompagne longtemps apres la derniere page. La promesse reste discrete, mais elle suffit a faire sentir qu'un horizon neuf est deja la."
    ].join("\n\n");
    expect(validateBackCoverSummary(okText).ok).toBe(true);
    expect(validateBackCoverSummary("Un livre parfait pour toute la famille.").ok).toBe(false);
  });

  it("accepts structured three-paragraph output and keeps one child-name mention", async () => {
    const fakeLLM = {
      generate: async () =>
        JSON.stringify({
          p1: "Lina s'avance dans une foret de clairieres mouvantes, ou la lumiere attire autant qu'elle retient, et ou chaque passage semble demander une attention plus calme face a l'inconnu qui demeure en bord de route. Sous la douceur des couleurs, une tension fine accompagne deja chacun de ses pas.",
          p2: "Le voyage deplace alors l'enjeu vers une transformation plus interieure: apprendre a respirer autrement, a lire les signes sans brusquer leur mystere, et a sentir qu'une confiance neuve peut naitre dans les gestes les plus simples. Rien n'est encore resolu, mais quelque chose commence a tenir plus juste.",
          p3: "Sans devoiler ce qui l'attend au terme du chemin, cette traversee laisse pressentir une croissance lumineuse, une presence plus vaste face au monde, et une force discrete qui continuera de rayonner bien apres la derniere page. Le mystere demeure, mais il n'a deja plus tout a fait la meme densite."
        })
    };

    const result = await generateBackCoverSummary({
      input: baseInput,
      story,
      llm: fakeLLM as any
    });

    const paragraphs = result.summary.split(/\n\s*\n/).filter(Boolean);
    expect(paragraphs).toHaveLength(3);
    expect((result.summary.match(/Lina/gi) ?? []).length).toBe(1);
    expect(validateBackCoverSummary(result.summary).ok).toBe(true);
  });
});
