import { describe, expect, it } from "vitest";
import {
  normalizeAnchors,
  normalizeFear,
  normalizePassions
} from "../src/domain/story/motifs/normalize.js";
import { planMotifs } from "../src/domain/story/motifs/plan.js";
import {
  validateAnchorItalics,
  validateAnchorName,
  validateParentName,
  validateRefugePhrase
} from "../src/domain/story/motifs/validate.js";

function basePages(): Array<{ page: number; text: string }> {
  return Array.from({ length: 24 }, (_, idx) => ({
    page: idx + 1,
    text: `Page ${idx + 1} keeps moving through concrete action.`
  }));
}

describe("narrative anchors + motif planning", () => {
  it("sanitizes parent/refuge/anchor inputs", () => {
    const motif = normalizeAnchors({
      parentDisplayName: "  Marie\nDupont\t".padEnd(80, "x"),
      refugePhrase: "  Respire,\npuis avance\t".padEnd(220, "y"),
      anchorName: "  Nounours\nLune\t".padEnd(120, "z"),
      anchorKind: "teddy",
      locale: "fr"
    });

    expect(motif.parentDisplayName).toBeTruthy();
    expect(motif.parentDisplayName!.length).toBeLessThanOrEqual(32);
    expect(motif.parentDisplayName).not.toContain("\n");
    expect(motif.refugePhrase).toBeTruthy();
    expect(motif.refugePhrase!.length).toBeLessThanOrEqual(120);
    expect(motif.refugePhrase).not.toContain("\n");
    expect(motif.anchorName).toBeTruthy();
    expect(motif.anchorName!.length).toBeLessThanOrEqual(24);
    expect(motif.anchorName).not.toContain("\n");
    expect(motif.anchorVoiceLines.length).toBeGreaterThanOrEqual(2);
  });

  it("builds deterministic non-consecutive fallback pages", () => {
    const fear = normalizeFear("darkness", "fr");
    const passions = normalizePassions(["space", "music"], "fr");
    const anchors = normalizeAnchors({
      parentDisplayName: "Sam",
      refugePhrase: "Respire, puis avance",
      anchorName: "Mimi",
      anchorKind: "doudou",
      locale: "fr"
    });

    const a = planMotifs(null, fear, passions, anchors);
    const b = planMotifs(null, fear, passions, anchors);

    expect(a.refuge.pages).toEqual([14, 18, 24]);
    expect(a.refuge.pages).toEqual(b.refuge.pages);
    expect(a.anchor.voicePages.length).toBe(2);
    expect(a.anchor.voicePages[1]).toBeGreaterThan(a.anchor.voicePages[0] + 1);
  });

  it("validates refuge/parent/anchor caps and italic voice constraints", () => {
    const motif = normalizeAnchors({
      parentDisplayName: "Sam",
      refugePhrase: "Respire, puis avance",
      anchorName: "Mimi",
      anchorKind: "doudou",
      locale: "fr"
    });
    const pages = basePages();
    pages[1].text += " Mimi reste pres de la main.";
    pages[13].text += ' Respire, puis avance.';
    pages[14].text += ` Dans son imagination, *${motif.anchorVoiceLines[0]}*.`;
    pages[17].text += ' Sam disait parfois: "Respire, puis avance."';
    pages[18].text += ` Dans son imagination, *${motif.anchorVoiceLines[1]}*.`;
    pages[23].text += " Respire, puis avance. Mimi reste la, sans un mot.";

    expect(validateRefugePhrase(pages, motif.refugePhrase, [14, 18, 24])).toEqual([]);
    expect(validateParentName(pages, motif.parentDisplayName)).toEqual([]);
    expect(validateAnchorName(pages, motif.anchorName)).toEqual([]);
    expect(
      validateAnchorItalics(pages, {
        anchorName: motif.anchorName,
        allowedVoiceLines: motif.anchorVoiceLines
      })
    ).toEqual([]);

    pages[14].text += " Respire, puis avance.";
    pages[15].text += " Mimi accompagne Mimi encore Mimi.";
    pages[18].text += " Dans son imagination, *je vais tout reparer maintenant pour toi sans effort* .";

    const refugeIssues = validateRefugePhrase(pages, motif.refugePhrase, [14, 18, 24]);
    const anchorNameIssues = validateAnchorName(pages, motif.anchorName);
    const italicIssues = validateAnchorItalics(pages, {
      anchorName: motif.anchorName,
      allowedVoiceLines: motif.anchorVoiceLines
    });

    expect(refugeIssues.some((issue) => issue.code === "REFUGE_CONSECUTIVE")).toBe(true);
    expect(anchorNameIssues.some((issue) => issue.code === "ANCHOR_NAME_OVERUSED")).toBe(true);
    expect(italicIssues.some((issue) => issue.code === "ANCHOR_ITALIC_TOO_LONG")).toBe(true);
    expect(italicIssues.some((issue) => issue.code === "ANCHOR_ITALIC_TONE_DRIFT")).toBe(true);
  });
});
