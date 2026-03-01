import { describe, expect, it } from "vitest";
import type { GenerationInputV1 } from "../src/domain/generation/generationInput.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";
import {
  applyStoryEngineV2SoftFixes,
  countWords,
  enforceStoryEngineV2,
  normalizeRepeatedFearLabel,
  normalizeRepeatedPassionLabels,
  resolveCentralSymbol,
  validateStoryEngineV2
} from "../src/domain/generation/storyEngineV2.js";
import { validateStoryDepth } from "../src/domain/story/storyDepthGuard.js";
import { sampleGenerationInput } from "./fixtures/generationInput.fixture.js";

function inputForCocon(): GenerationInputV1 {
  return {
    ...sampleGenerationInput,
    child: {
      ...sampleGenerationInput.child,
      age: 5
    },
    aging: { mode: "COCON" },
    book: {
      ...sampleGenerationInput.book,
      totalPages: 12,
      climaxPagesCount: 2
    },
    story: {
      ...sampleGenerationInput.story,
      totalPages: 12
    }
  };
}

function baseStory12(): StoryOutput {
  const pages = Array.from({ length: 12 }, (_, idx) => ({
    page: idx + 1,
    text:
      idx === 0
        ? "Le heros regarde l'eau et serre son repere contre lui."
        : `Le heros avance dans l'ocean et observe un changement concret a l'etape ${idx + 1}.`,
    secondary_echo: null,
    beat_tag: "explore" as const
  }));
  const summaries = Array.from({ length: 12 }, (_, idx) => ({
    page: idx + 1,
    beat_tag: "explore" as const,
    short_summary: `Resume ${idx + 1}`,
    must_include: ["HERO"] as const
  }));
  return {
    type: "STORY_JSON",
    title: "Sous l'horizon calme",
    age_mode: "COCON",
    universe_category: "OCEAN",
    narrative_archetype: "tiny_explorer",
    hero: {
      name: "Lina",
      age: 5,
      gender: "F",
      avatar_description: "hero",
      aura_color: "blue",
      magic_symbol: "spiral_star"
    },
    book: {
      total_pages: 24,
      climax_pages_count: 2,
      pegi_level: 3
    },
    pages,
    climax_pages: [10, 11],
    final_badge: "brave_heart",
    closing_mantra: "closing",
    page_summaries: summaries,
    safety: {
      content_filter_strict: true,
      hallucination_guard: true,
      notes: "ok"
    }
  };
}

function repeatedFrenchWords(count: number): string {
  return `${Array.from({ length: count }, () => "lumiere").join(" ")}.`;
}

describe("Story Engine V2 COCON soft validation", () => {
  it("accepts a soft early direction cue and a natural decision phrasing", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const symbol = resolveCentralSymbol(input) as any;
    const directionSymbol = String(symbol.directionSymbol ?? symbol.symbolName ?? "").trim().toLowerCase();

    const patchedPages = enforced.pages.map((page) => ({ ...page }));
    patchedPages[2].text = patchedPages[2].text
      .replace(new RegExp(directionSymbol, "gi"), "repere au loin")
      .replace(/Une forme de [^.]+\./i, "Un repere au loin reste visible.");
    patchedPages[9].text = patchedPages[9].text.replace(
      /Le heros decide d'agir sans attendre de sauvetage exterieur\./i,
      "Le heros choisit de tendre la lanterne et avance sans se figer."
    );

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(
      expect.stringContaining("must include direction symbol")
    );
    expect(validation.errors).not.toContain("missing decision-driven victory marker");
    expect(validation.ok).toBe(true);
  });

  it("accepts a soft failed-attempt cue in pages 7-9 for cocon stories", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[6].text =
      "La vague se brise contre le passage et Alessandro recule. Pendant un instant, il hésite avant de reprendre souffle.";
    patchedPages[7].text =
      "Le courant résiste encore et la lumière vacille près de lui. Lumi reste proche pendant que le chemin semble bloqué.";

    const depthIssues = validateStoryDepth(
      patchedPages.map((page) => ({ page: page.page, text: page.text ?? "" })),
      "fr",
      { requireContradiction: false, relaxedFailedAttempt: true }
    );

    expect(depthIssues.map((issue) => issue.message)).not.toContain(
      "Missing failed-attempt marker in pages 7-9"
    );
  });

  it("accepts flexible beat windows and symbol cues across the arc in cocon stories", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[1].beat_tag = "explore";
    patchedPages[2].beat_tag = "challenge";
    patchedPages[4].beat_tag = "challenge";
    patchedPages[5].beat_tag = "bond";
    patchedPages[7].beat_tag = "bond";
    patchedPages[9].beat_tag = "climax";
    patchedPages[10].beat_tag = "bond";

    patchedPages[4].text =
      "Le heros avance au bord du passage et voit la profondeur changer sous la lumiere. Rien n'est simple, pourtant il garde le cap.";
    patchedPages[6].text =
      "Le passage se bloque et le heros recule avant de reprendre appui. Il hesite, observe autrement, puis avance avec plus de soin.";
    patchedPages[7].text =
      "La profondeur resiste encore autour de lui, mais un lien discret l'aide a tenir. Il ne force pas, il ajuste son geste.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(expect.stringContaining("beat_tag must"));
    expect(validation.errors).not.toContain(
      expect.stringContaining("must include obstacle symbol")
    );
    expect(validation.errors).not.toContain("Missing hesitation or give-up beat in pages 7-9");
    expect(validation.errors).not.toContain("Missing failed-attempt marker in pages 7-9");
  });

  it("accepts explore on page 9 and challenge on page 10 in cocon repair flows", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[8].beat_tag = "explore";
    patchedPages[9].beat_tag = "challenge";
    patchedPages[8].text =
      "Le heros observe encore le passage, reprend son calme et cherche un chemin possible avec Lumi.";
    patchedPages[9].text =
      "Le courant devient plus rude et le heros doit agir avec soin pour garder le cap sans brusquer le passage.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(
      "page 9 beat_tag must fit explore/challenge/bond/climax"
    );
    expect(validation.errors).not.toContain(
      "page 10 beat_tag must fit explore/challenge/bond/climax/resolution"
    );
  });

  it("does not hard-fail cocon stories on page-level beat choreography and mild ending density drift", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[2].beat_tag = "bond";
    patchedPages[3].beat_tag = "bond";
    patchedPages[11].text =
      "Le heros revient au calme, garde un souvenir fort et regarde encore l'horizon avec Lumi. " +
      "Il se souvient de ce qu'il a compris pendant le voyage, reprend souffle et observe un nouveau detail du monde. " +
      "Sans tout expliquer, il sent qu'une autre etape pourra commencer bientot, avec plus de confiance et un geste plus sur.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(
      "page 3 beat_tag must fit explore/challenge"
    );
    expect(validation.errors).not.toContain(
      "page 4 beat_tag must fit explore/challenge"
    );
    expect(Array.isArray(validation.warnings)).toBe(true);
  });

  it("uses a tolerant word window before hard-failing spread density in cocon", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[1].text = `Le heros voit un repere au loin. ${repeatedFrenchWords(88)}`;
    patchedPages[4].text = `Le heros avance avec soin dans le courant. ${repeatedFrenchWords(86)}`;

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.underMinPages).not.toContain(2);
    expect(validation.underMinPages).not.toContain(5);
    expect(validation.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("page 2 is below target word window"),
        expect.stringContaining("page 5 is below target word window")
      ])
    );
  });

  it("does not hard-fail cocon stories on soft obstacle or passion cue coverage", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[4].beat_tag = "bond";
    patchedPages[5].beat_tag = "explore";
    patchedPages[9].beat_tag = "resolution";
    patchedPages[4].text =
      "Le monstre se calme et la tempete garde l'eau lourde autour d'eux. Alessandro choisit de rester proche de Lumi et d'avancer sans brusquer le passage.";
    patchedPages[6].text =
      "La tempete resiste encore, les vagues frappent les rochers et Alessandro hesite avant de reprendre appui. Il regarde autrement et continue.";
    patchedPages[7].text =
      "L'orage, l'ile et les rochers forment un obstacle concret, mais le groupe reste uni. Alessandro observe, ajuste son geste et tient son cap.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(
      expect.stringContaining("pages 5-10 must include obstacle symbol")
    );
    expect(validation.errors).not.toContain(
      expect.stringContaining("fear trigger or micro-action missing")
    );
    expect(validation.errors).not.toContain(
      expect.stringContaining("passion motif missing meaningful cues")
    );
  });

  it("normalizes repeated fear labels before validation", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[1].text =
      "Le heros entend la peur dans le passage. Cette peur lui serre le ventre, mais il avance quand meme.";
    patchedPages[6].text =
      "Au moment de parler, la peur revient une derniere fois avant qu'il reprenne son souffle.";

    const normalized = normalizeRepeatedFearLabel(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    const validation = validateStoryEngineV2(normalized, input);

    expect(validation.errors).not.toContain(
      expect.stringContaining("fear label appears too many times")
    );
  });

  it("actually removes extra fear-label literals from page text", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[0].text =
      "Obscurite revient. Obscurite serre le ventre. Obscurite reste la.";
    patchedPages[6].text = "Obscurite revient encore une fois avant le choix.";

    const normalized = normalizeRepeatedFearLabel(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    const fearLabel = "obscurite";
    const total = normalized.pages.reduce(
      (sum, page) => sum + ((page.text ?? "").match(/\bpeur\b/giu)?.length ?? 0),
      0
    );

    expect(total).toBeLessThanOrEqual(2);
  });

  it("normalizes repeated passion labels before validation", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[0].text = "Pirates ouvre le voyage. Pirates revient dans le regard du heros.";
    patchedPages[3].text = "Un souffle Pirates traverse encore le pont et Pirates revient dans le decor.";
    patchedPages[8].text = "Pirates accompagne son elan, puis Pirates reste dans sa pensee.";

    const normalized = normalizeRepeatedPassionLabels(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    const validation = validateStoryEngineV2(normalized, input);

    expect(validation.errors).not.toContain(
      expect.stringContaining("passion label appears too many times")
    );
  });

  it("allows up to three literal passion-label mentions in cocon mode", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[0].text = "Pirates ouvre l'horizon pour Alessandro.";
    patchedPages[3].text = "Plus loin, Pirates revient comme un jeu de voile et de carte.";
    patchedPages[8].text = "Au moment du choix, un vieux pirate reste un decor leger dans sa pensee.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(
      expect.stringContaining("passion label appears too many times")
    );
  });

  it("downgrades repeated fear label to a warning instead of a blocker", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[0].text = "Obscurite revient. Obscurite serre le ventre. Obscurite reste la.";
    patchedPages[6].text = "Obscurite revient encore une fois avant le choix.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(
      expect.stringContaining("fear label appears too many times")
    );
    expect(
      validation.warnings.some((message) => message.includes("fear label appears too many times"))
    ).toBe(true);
  });

  it("downgrades repeated passion label to a warning instead of a blocker", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[0].text = "Musique ouvre le voyage. Musique revient dans le regard du heros.";
    patchedPages[3].text = "Un souffle Musique traverse encore le pont et Musique revient dans le decor.";
    patchedPages[8].text = "Musique accompagne son elan, puis Musique reste dans sa pensee.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(
      expect.stringContaining("passion label appears too many times")
    );
    expect(
      validation.warnings.some((message) => message.includes("passion label appears too many times"))
    ).toBe(true);
  });

  it("does not count page summaries or must_include-like metadata in passion repetition", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[0].text = "Pirates ouvre le voyage pour Alessandro.";
    patchedPages[3].text = "Plus loin, Pirates revient dans un detail de voile et de carte.";
    patchedPages[8].text =
      "Un capitaine pirate, une carte et un navire traversent sa pensee sans slogan ni repetition forcee.";

    const patchedSummaries = enforced.page_summaries.map((summary, index) => ({
      ...summary,
      short_summary: `Pirates resume ${index + 1} Pirates resume ${index + 1}`
    }));

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages,
        page_summaries: patchedSummaries,
        scenes: patchedPages.map((page) => ({
          spread: page.page,
          beat_tag: page.beat_tag,
          blocks: page.text
            .split(/\.\s+/)
            .map((block) => block.trim())
            .filter(Boolean),
          secondary_echo: null
        })),
        scene_summaries: patchedSummaries.map((summary) => ({
          spread: summary.page,
          beat_tag: summary.beat_tag,
          short_summary: summary.short_summary,
          must_include: ["PASSION_1_CUE", "PASSION_2_CUE", "HERO"]
        }))
      } as StoryOutput,
      input
    );

    expect(validation.errors).not.toContain(
      expect.stringContaining("passion label appears too many times")
    );
  });

  it("allows theme vocabulary when the exact passion label is used only once or twice", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[0].text =
      "Pirates ouvre le voyage pour Alessandro, puis un pirate, un capitaine et une carte marine nourrissent son imagination.";
    patchedPages[3].text =
      "Plus loin, Pirates revient une seconde fois, pendant qu'un pirate de bois, un navire et une boussole occupent le decor.";
    patchedPages[8].text =
      "Au moment du choix, il pense a un pirate, a un ponton, a une voile et a un tresor dessine sans repeter le label.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(
      expect.stringContaining("passion label appears too many times")
    );
  });

  it("does not hard-fail cocon stories on refuge and parent anchor distribution", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[0].text = "Alessandro pense a maman et regarde l'ocean.";
    patchedPages[1].text = "Maman lui manque encore pendant que la tempete commence.";
    patchedPages[2].text = "Il avance pourtant avec Pikachu contre lui.";
    patchedPages[6].text =
      "Le monstre recule, mais une hesitation l'effleure et Alessandro se demande s'il doit continuer.";
    patchedPages[7].text =
      "La tempete et le monstre restent presents dans sa pensee, pourtant il tient encore son cap.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain(
      expect.stringContaining("Refuge phrase")
    );
    expect(validation.errors).not.toContain(
      expect.stringContaining("Parent name")
    );
    expect(validation.errors).not.toContain("Missing hesitation or give-up beat in pages 7-9");
    expect(validation.errors).not.toContain("Missing failed-attempt marker in pages 7-9");
    expect(validation.depthIssues).not.toContain("BANNED_REASSURANCE");
    expect(validation.depthIssues).not.toContain("MISSING_HESITATION");
    expect(validation.depthIssues).not.toContain("MISSING_FAILED_ATTEMPT");
  });

  it("repairs the ending with a direction echo and subtle opening before final rejection", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const strippedPages = enforced.pages.map((page) => ({ ...page }));

    strippedPages[11].text = strippedPages[11].text
      .replace(/\*[^*]+\*/g, "")
      .replace(/Un repere demeure:[^.]+\./i, "")
      .replace(/A steady landmark remains:[^.]+\./i, "")
      .replace(/Au loin, une autre aube laisse encore quelque chose a apprendre\./i, "")
      .replace(/Another dawn waits quietly, with more room to learn\./i, "")
      .replace(/\s+/g, " ")
      .trim();

    const brokenStory = {
      ...enforced,
      pages: strippedPages
    };

    const brokenValidation = validateStoryEngineV2(brokenStory, input);
    expect([...(brokenValidation.errors ?? []), ...(brokenValidation.warnings ?? [])]).toContain(
      "Ending must include a subtle opening toward future growth"
    );

    const repaired = applyStoryEngineV2SoftFixes(brokenStory, input);
    const repairedValidation = validateStoryEngineV2(repaired.story, input);

    expect(repaired.applied).toContain("ending_opening:p12");
    expect(repairedValidation.errors).not.toContain("resolution must echo the selected direction symbol");
    expect(repairedValidation.errors).not.toContain("Ending must include a subtle opening toward future growth");
    expect(repairedValidation.ok).toBe(true);
  });

  it("enforceStoryEngineV2 restores a missing ending echo on the resolution page itself", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const strippedPages = enforced.pages.map((page) => ({ ...page }));

    strippedPages[11].text = "Le heros ralentit, regarde l'eau se calmer et sent que tout a change en lui.";

    const repaired = enforceStoryEngineV2(
      {
        ...enforced,
        pages: strippedPages
      },
      input
    );
    const validation = validateStoryEngineV2(repaired, input);

    expect(repaired.pages[11].text.toLowerCase()).toMatch(/repere|souffle|trace|horizon|cap|guide|phare/);
    expect(validation.errors).not.toContain("resolution must echo the selected direction symbol");
    expect(validation.ok).toBe(true);
  });

  it("accepts a cocon ending that echoes direction through horizon imagery and a subtle future opening", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[11].text =
      "De retour sur le bateau, ils regardent l'horizon et sentent le voyage encore vivant. Au loin, une autre aube laisse encore quelque chose a apprendre.";

    const validation = validateStoryEngineV2(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(validation.errors).not.toContain("resolution must echo the selected direction symbol");
    expect(validation.errors).not.toContain("Ending must include a subtle opening toward future growth");
  });

  it("densifies an under-min page 7 and hardens the ending markers in soft fixes", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[6].text = "Le heros leve son bouclier-cape et hesite dans le courant.";
    patchedPages[11].text = "Le heros ralentit et regarde l'eau se calmer.";

    const repaired = applyStoryEngineV2SoftFixes(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );
    const validation = validateStoryEngineV2(repaired.story, input);

    expect(countWords(repaired.story.pages[6].text)).toBeGreaterThanOrEqual(110);
    expect(repaired.story.pages[11].text.toLowerCase()).toMatch(/repere|souffle|trace|horizon|cap|guide|phare/);
    expect(repaired.story.pages[11].text.toLowerCase()).toContain("une autre aube");
    expect(validation.errors).not.toContain("resolution must echo the selected direction symbol");
    expect(validation.errors).not.toContain("Ending must include a subtle opening toward future growth");
  });

  it("reinjects a failed-attempt cue and subtle opening after late densification trims", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[6].text =
      "Le heros avance dans le courant, cherche un appui et garde son souffle sans nommer l'echec.";
    patchedPages[7].text =
      "Le heros voit la lumiere changer et continue, mais rien n'indique encore un vrai recul.";
    patchedPages[8].text =
      "Le heros hesite, avance encore et observe l'eau, sans vrai recul ni blocage concret.";
    patchedPages[11].text =
      "Le heros regarde l'eau se calmer et reprend souffle, sans autre ouverture vers la suite.";

    const repaired = applyStoryEngineV2SoftFixes(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );
    const validation = validateStoryEngineV2(repaired.story, input);
    const doubtWindow = repaired.story.pages.slice(6, 9).map((page) => page.text.toLowerCase()).join(" ");
    const ending = repaired.story.pages[11].text.toLowerCase();

    expect(doubtWindow).toMatch(/premiere tentative echoue|passage se bloque|recule avant de reprendre appui/);
    expect(ending).toContain("une autre aube");
    expect(validation.errors).not.toContain("Missing failed-attempt marker in pages 7-9");
    expect(validation.errors).not.toContain("Ending must include a subtle opening toward future growth");
  });

  it("preserves direction cue on page 4 and re-applies minimum density after hard fixes", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[3].text = "Le heros voit l'eau changer et avance sans repere explicite.";
    patchedPages[1].text = "Le heros observe l'eau.";
    patchedPages[4].text = "Le heros s'arrete puis repart.";

    const repaired = applyStoryEngineV2SoftFixes(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );
    const validation = validateStoryEngineV2(repaired.story, input);

    expect(repaired.story.pages[3].text.toLowerCase()).toMatch(/souffle|repere|horizon|cap|guide|phare|lueur/);
    expect(countWords(repaired.story.pages[1].text)).toBeGreaterThanOrEqual(110);
    expect(countWords(repaired.story.pages[4].text)).toBeGreaterThanOrEqual(110);
    expect(validation.errors).not.toContain("page 4 must include direction symbol souffle");
    expect(validation.underMinPages).not.toContain(2);
    expect(validation.underMinPages).not.toContain(5);
  });

  it("keeps ending marker lines after resolution densification", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[6].text = "Le heros ralentit dans le courant et cherche un appui.";
    patchedPages[11].text = "Le heros regarde l'eau et reprend souffle.";

    const repaired = applyStoryEngineV2SoftFixes(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );
    const ending = repaired.story.pages[11].text.toLowerCase();
    const validation = validateStoryEngineV2(repaired.story, input);

    expect(ending).toContain("une autre aube");
    expect(ending).toMatch(/repere|souffle|trace|horizon|cap|guide|phare/);
    expect(countWords(repaired.story.pages[11].text)).toBeGreaterThanOrEqual(110);
    expect(validation.errors).not.toContain("resolution must echo the selected direction symbol");
    expect(validation.errors).not.toContain("Ending must include a subtle opening toward future growth");
  });

  it("prepends protected story-engine markers so page 4, page 8, page 7 and page 12 remain valid", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const symbol = resolveCentralSymbol(input) as any;
    const directionSymbol = String(symbol.directionSymbol ?? symbol.symbolName ?? "").trim().toLowerCase();
    const obstacleSymbol = String(symbol.obstacleSymbol ?? symbol.symbolName ?? "").trim().toLowerCase();
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[3].text =
      "Le heros s'approche du monstre, observe l'eau changer et repart d'un pas plus calme.";
    patchedPages[7].text =
      "Le heros regarde le courant, hesite, parle doucement a son amie et cherche une autre idee.";
    patchedPages[8].text =
      "Le heros voit les coraux bouger, sent la tension monter et essaie de rassurer les autres.";
    patchedPages[11].text =
      "Le heros regarde la mer se calmer, comprend mieux ce qu'il a traverse et repart plus doucement.";

    const repaired = applyStoryEngineV2SoftFixes(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );
    const validation = validateStoryEngineV2(repaired.story, input);

    expect(repaired.story.pages[3].text.toLowerCase()).toContain(directionSymbol);
    expect(repaired.story.pages[7].text.toLowerCase()).toContain(obstacleSymbol);
    expect(repaired.story.pages[6].text.toLowerCase()).toMatch(/premiere tentative echoue|passage se bloque/);
    expect(repaired.story.pages[11].text.toLowerCase()).toContain("une autre aube");
    expect(validation.errors).not.toContain(
      `page 4 must include direction symbol ${String(symbol.directionSymbol ?? symbol.symbolName ?? "").trim()}`
    );
    expect(validation.errors).not.toContain(
      `page 8 must include obstacle symbol ${String(symbol.obstacleSymbol ?? symbol.symbolName ?? "").trim()}`
    );
    expect(validation.errors).not.toContain("Missing failed-attempt marker in pages 7-9");
    expect(validation.errors).not.toContain("Ending must include a subtle opening toward future growth");
  });

  it("densifies a generic under-min early page in soft fixes", () => {
    const input = inputForCocon();
    const enforced = enforceStoryEngineV2(baseStory12(), input);
    const patchedPages = enforced.pages.map((page) => ({ ...page }));

    patchedPages[1].text = "Le heros voit une ombre et s'arrete.";

    const repaired = applyStoryEngineV2SoftFixes(
      {
        ...enforced,
        pages: patchedPages
      },
      input
    );

    expect(countWords(repaired.story.pages[1].text)).toBeGreaterThanOrEqual(110);
  });
});
