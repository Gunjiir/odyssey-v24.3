import { afterEach, describe, expect, it } from "vitest";
import { runRefinePass } from "../src/domain/story/qa/refinePass.js";
import type { GenerationInputV1 } from "../src/domain/generation/generationInput.js";
import type { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";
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
      idx === 6
        ? "Alessandro regarde le monstre et tient sa cape."
        : `Alessandro avance dans l'ocean a l'etape ${idx + 1}.`,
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
      name: "Alessandro",
      age: 5,
      gender: "M",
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
  } as StoryOutput;
}

const previousFlag = process.env.LOCAL_PROSE_EXPANSION_ENABLED;

afterEach(() => {
  if (previousFlag === undefined) {
    delete process.env.LOCAL_PROSE_EXPANSION_ENABLED;
  } else {
    process.env.LOCAL_PROSE_EXPANSION_ENABLED = previousFlag;
  }
});

describe("runRefinePass without local prose expansion", () => {
  it("keeps the LLM text without injecting stock narrative fillers", async () => {
    process.env.LOCAL_PROSE_EXPANSION_ENABLED = "false";

    const llm = {
      async generate() {
        return JSON.stringify({
          pages: [
            {
              page: 7,
              text: "Le monstre recule. Alessandro avance avec Lumi."
            }
          ]
        });
      }
    };

    const refined = await runRefinePass({
      story: baseStory12(),
      generationInput: inputForCocon(),
      pagesToFix: [7],
      localIssues: [{ code: "FEAR_TRIGGER_MISSING", page: 7, message: "fear" } as any],
      auditIssues: [],
      mode: "live",
      llm: llm as any
    });

    const page7 = refined.story.pages.find((page) => page.page === 7)?.text ?? "";
    expect(page7.length).toBeGreaterThan(0);
    expect(page7).not.toContain("repere discret");
    expect(page7).not.toContain("le pas suivant devient plus lisible");
    expect(page7).not.toContain("Ce detail relie");
  });
});
