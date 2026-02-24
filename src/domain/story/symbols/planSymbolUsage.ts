export type OutlineBeatLike = {
  page: number;
  narrativeBeat?: string | null;
};

export type SymbolUsagePlan = {
  obstaclePages: number[];
  directionPages: number[];
  endingMode: "direction" | "contrast";
};

function clampPage(page: number): number {
  return Math.max(1, Math.min(24, Math.trunc(page)));
}

function resolveOutline(outline?: OutlineBeatLike[] | null): OutlineBeatLike[] {
  if (!Array.isArray(outline) || !outline.length) {
    return Array.from({ length: 24 }, (_, index) => ({ page: index + 1, narrativeBeat: null }));
  }
  return outline.map((entry) => ({
    page: clampPage(entry.page),
    narrativeBeat: entry.narrativeBeat ?? null
  }));
}

function pickPage(
  outline: OutlineBeatLike[],
  start: number,
  end: number,
  beats: string[],
  fallback: number
): number {
  const wanted = new Set(beats.map((beat) => beat.toUpperCase()));
  const found = outline.find((entry) => {
    const beat = String(entry.narrativeBeat ?? "").toUpperCase();
    return entry.page >= start && entry.page <= end && wanted.has(beat);
  });
  return found ? clampPage(found.page) : fallback;
}

function dedupeNonConsecutive(pages: number[]): number[] {
  const sorted = [...new Set(pages.map(clampPage))].sort((a, b) => a - b);
  if (sorted.length <= 1) return sorted;
  const next: number[] = [sorted[0]];
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index] === next[next.length - 1] + 1) continue;
    next.push(sorted[index]);
  }
  return next;
}

export function planSymbolUsage(outline?: OutlineBeatLike[] | null): SymbolUsagePlan {
  const entries = resolveOutline(outline);
  const explorationObstacle = pickPage(
    entries,
    5,
    10,
    ["EXPLORATION", "RISING_DIFFICULTY"],
    8
  );
  const failureObstacle = pickPage(entries, 13, 16, ["FAILED_ATTEMPT", "DOUBT"], 14);
  const climaxObstacle = pickPage(entries, 19, 22, ["SHIFT", "CLIMAX"], 20);

  const introDirection = pickPage(
    entries,
    3,
    4,
    ["CALL_TO_ADVENTURE", "EXPLORATION"],
    4
  );
  const decisionDirection = pickPage(entries, 17, 18, ["DECISION"], 18);
  const endingDirection = pickPage(entries, 23, 24, ["NUANCED_RESOLUTION"], 24);

  const obstaclePages = dedupeNonConsecutive([
    explorationObstacle,
    failureObstacle,
    climaxObstacle
  ]).slice(0, 3);
  const directionPages = dedupeNonConsecutive([
    introDirection,
    decisionDirection,
    endingDirection
  ]).slice(0, 3);

  const endingMode: "direction" | "contrast" =
    obstaclePages[obstaclePages.length - 1] > decisionDirection ? "contrast" : "direction";

  return {
    obstaclePages,
    directionPages,
    endingMode
  };
}

