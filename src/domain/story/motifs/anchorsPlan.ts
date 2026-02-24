export type OutlineLikeEntry = {
  page: number;
  narrativeBeat?: string | null;
};

export type AnchorsPlan = {
  refugePages: {
    failure: number;
    decision: number;
    resolution?: number;
    pages: number[];
    min: number;
    max: number;
  };
  parentNamePages: number[];
  doudouNamePages: number[];
  animalNamePages: number[];
  imaginaryVoice: {
    pages: number[];
    maxLines: number;
    maxWordsPerLine: number;
    nonConsecutive: true;
  };
};

function clampPage(page: number): number {
  return Math.max(1, Math.min(12, Math.trunc(page)));
}

function pickPage(
  outline: OutlineLikeEntry[],
  start: number,
  end: number,
  beats: string[],
  fallback: number
): number {
  const beatSet = new Set(beats.map((beat) => beat.toUpperCase()));
  const found = outline.find((entry) => {
    const page = clampPage(entry.page);
    const beat = String(entry.narrativeBeat ?? "").toUpperCase();
    return page >= start && page <= end && beatSet.has(beat);
  });
  return found ? clampPage(found.page) : fallback;
}

function resolveOutline(outline?: OutlineLikeEntry[] | null): OutlineLikeEntry[] {
  if (!Array.isArray(outline) || !outline.length) {
    return Array.from({ length: 12 }, (_, index) => ({ page: index + 1 }));
  }
  return outline.map((entry) => ({ page: clampPage(entry.page), narrativeBeat: entry.narrativeBeat ?? null }));
}

function ensureNonConsecutive(pages: number[]): number[] {
  const sorted = [...new Set(pages.map(clampPage))].sort((a, b) => a - b);
  if (sorted.length <= 1) return sorted;
  const next: number[] = [sorted[0]];
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index] === next[next.length - 1] + 1) continue;
    next.push(sorted[index]);
  }
  return next;
}

export function planAnchors(outline?: OutlineLikeEntry[] | null): AnchorsPlan {
  const entries = resolveOutline(outline);
  const hasOutline = Array.isArray(outline) && outline.length > 0;

  const refugeFailure = hasOutline
    ? pickPage(entries, 7, 9, ["FAILED_ATTEMPT", "DOUBT"], 8)
    : 8;
  const refugeDecision = hasOutline
    ? pickPage(entries, 9, 10, ["DECISION"], 10)
    : 10;
  const refugeResolution = hasOutline
    ? pickPage(entries, 12, 12, ["NUANCED_RESOLUTION"], 12)
    : 12;

  const introPage = hasOutline
    ? pickPage(entries, 1, 4, ["ORDINARY_WORLD", "CALL_TO_ADVENTURE", "EXPLORATION"], 2)
    : 2;
  const supportPage = hasOutline
    ? pickPage(entries, 7, 10, ["FAILED_ATTEMPT", "DOUBT", "DECISION"], 8)
    : 8;
  const callbackPage = hasOutline
    ? pickPage(entries, 12, 12, ["NUANCED_RESOLUTION"], 12)
    : 12;

  const voicePages = ensureNonConsecutive([
    hasOutline ? pickPage(entries, 7, 9, ["FAILED_ATTEMPT", "DOUBT"], 8) : 8,
    hasOutline ? pickPage(entries, 9, 11, ["DECISION", "SHIFT", "CLIMAX"], 10) : 10
  ]).slice(0, 2);

  return {
    refugePages: {
      failure: refugeFailure,
      decision: refugeDecision,
      resolution: refugeResolution,
      pages: [refugeFailure, refugeDecision, refugeResolution],
      min: 2,
      max: 3
    },
    parentNamePages: ensureNonConsecutive([introPage, callbackPage]).slice(0, 2),
    doudouNamePages: ensureNonConsecutive([introPage, supportPage, callbackPage]).slice(0, 3),
    animalNamePages: ensureNonConsecutive([introPage, supportPage, callbackPage]).slice(0, 3),
    imaginaryVoice: {
      pages: voicePages,
      maxLines: 3,
      maxWordsPerLine: 8,
      nonConsecutive: true
    }
  };
}
