import type { AnchorMotif, FearMotif, PassionMotif } from "./normalize.js";

export type MotifOutlineEntry = {
  page: number;
  narrativeBeat?: string | null;
  pace?: "CALM" | "INTENSE" | null;
};

export type PassionMotifPlacement = {
  id: string;
  label: string;
  introPage: number;
  utilityPage: number;
  callbackPage: number;
};

export type MotifPlan = {
  fear: {
    failurePage: number;
    decisionPage: number;
    climaxPage: number;
    resolutionPage: number;
  };
  passions: PassionMotifPlacement[];
  refuge: {
    failurePage: number;
    decisionPage: number;
    resolutionPage: number;
    pages: number[];
  };
  anchor: {
    introPage: number;
    voicePages: number[];
    callbackPage: number;
  };
};

function clampPage(page: number): number {
  return Math.max(1, Math.min(12, Math.trunc(page)));
}

function pickPage(
  outline: MotifOutlineEntry[],
  start: number,
  end: number,
  beats: string[],
  fallback: number
): number {
  const normalizedBeats = new Set(beats.map((item) => item.toUpperCase()));
  const found = outline.find((entry) => {
    const page = clampPage(entry.page);
    const beat = String(entry.narrativeBeat ?? "").toUpperCase();
    return page >= start && page <= end && normalizedBeats.has(beat);
  });
  return found ? clampPage(found.page) : fallback;
}

function resolveOutline(outline: MotifOutlineEntry[] | null | undefined): MotifOutlineEntry[] {
  if (!Array.isArray(outline) || !outline.length) {
    return Array.from({ length: 12 }, (_, index) => ({
      page: index + 1,
      narrativeBeat:
        index + 1 <= 7
          ? "RISING_DIFFICULTY"
          : index + 1 <= 9
          ? "FAILED_ATTEMPT"
          : index + 1 <= 10
          ? "DECISION"
          : index + 1 <= 11
          ? "CLIMAX"
          : "NUANCED_RESOLUTION",
      pace: index % 2 === 0 ? "CALM" : "INTENSE"
    }));
  }
  return outline.map((entry) => ({
    page: clampPage(entry.page),
    narrativeBeat: entry.narrativeBeat ?? null,
    pace: entry.pace ?? null
  }));
}

function nonConsecutivePages(pages: number[]): number[] {
  const sorted = [...new Set(pages.map(clampPage))].sort((a, b) => a - b);
  if (sorted.length <= 1) return sorted;
  const filtered: number[] = [sorted[0]];
  for (let idx = 1; idx < sorted.length; idx += 1) {
    if (sorted[idx] === filtered[filtered.length - 1] + 1) continue;
    filtered.push(sorted[idx]);
  }
  return filtered;
}

function chooseAnchorIntroPage(outline: MotifOutlineEntry[]): number {
  return pickPage(outline, 1, 4, ["ORDINARY_WORLD", "CALL_TO_ADVENTURE", "EXPLORATION"], 2);
}

function chooseAnchorVoicePages(outline: MotifOutlineEntry[]): number[] {
  const failureVoice = pickPage(outline, 7, 9, ["FAILED_ATTEMPT", "DOUBT"], 8);
  const decisionOrClimaxVoice = pickPage(
    outline,
    9,
    11,
    ["DECISION", "SHIFT", "CLIMAX"],
    10
  );
  const pages = nonConsecutivePages([failureVoice, decisionOrClimaxVoice]);
  if (pages.length >= 2) return pages.slice(0, 2);
  const fallback = decisionOrClimaxVoice + 1 <= 11 ? decisionOrClimaxVoice + 1 : 10;
  return nonConsecutivePages([failureVoice, fallback]).slice(0, 2);
}

export function planMotifs(
  outline: MotifOutlineEntry[] | null | undefined,
  _fearMotif: FearMotif,
  passionMotifs: PassionMotif[],
  anchorMotif?: AnchorMotif | null
): MotifPlan {
  const hasProvidedOutline = Array.isArray(outline) && outline.length > 0;
  const list = resolveOutline(outline);
  const failurePage = hasProvidedOutline
    ? pickPage(list, 7, 9, ["FAILED_ATTEMPT", "DOUBT"], 8)
    : 8;
  const decisionPage = hasProvidedOutline
    ? pickPage(list, 9, 10, ["DECISION"], 10)
    : 10;
  const climaxPage = hasProvidedOutline
    ? pickPage(list, 10, 11, ["CLIMAX", "SHIFT"], 11)
    : 11;
  const resolutionPage = hasProvidedOutline
    ? pickPage(list, 12, 12, ["NUANCED_RESOLUTION"], 12)
    : 12;

  const passions = passionMotifs.map((motif, index) => {
    const introPage = clampPage(3 + Math.min(index, 2));
    const utilityPage = clampPage(7 + Math.min(index, 2));
    const callbackPage = clampPage(12);
    return {
      id: motif.id,
      label: motif.label,
      introPage,
      utilityPage,
      callbackPage
    };
  });

  const anchorIntroPage = anchorMotif?.anchorName ? chooseAnchorIntroPage(list) : 0;
  const anchorVoicePages = anchorMotif?.anchorName ? chooseAnchorVoicePages(list) : [];
  const anchorCallbackPage = anchorMotif?.anchorName
    ? pickPage(list, 12, 12, ["NUANCED_RESOLUTION"], 12)
    : 0;

  return {
    fear: { failurePage, decisionPage, climaxPage, resolutionPage },
    passions,
    refuge: {
      failurePage,
      decisionPage,
      resolutionPage,
      pages: [failurePage, decisionPage, resolutionPage]
    },
    anchor: {
      introPage: anchorIntroPage,
      voicePages: nonConsecutivePages(anchorVoicePages),
      callbackPage: anchorCallbackPage
    }
  };
}
