import { hashToInt } from "../random/seed.js";
import type { VariationItem, VariationRarity } from "./types.js";

export type PickerConstraints = {
  includeTags?: string[];
  excludeTags?: string[];
  avoidIds?: string[];
};

const RARITY_WEIGHTS: Record<VariationRarity, number> = {
  common: 1,
  uncommon: 0.35,
  rare: 0.12
};

function normalizeTag(value: string): string {
  return value.trim().toLowerCase();
}

function createRng(seedStr: string): () => number {
  let state = hashToInt(seedStr) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
}

function filterPool<T extends VariationItem>(
  pool: readonly T[],
  constraints?: PickerConstraints
): T[] {
  const include = (constraints?.includeTags ?? []).map(normalizeTag).filter(Boolean);
  const exclude = new Set((constraints?.excludeTags ?? []).map(normalizeTag).filter(Boolean));
  const avoid = new Set((constraints?.avoidIds ?? []).map((id) => id.trim()).filter(Boolean));
  let result = pool.filter((item) => !avoid.has(item.id));
  if (include.length) {
    result = result.filter((item) => item.tags.some((tag) => include.includes(normalizeTag(tag))));
  }
  if (exclude.size) {
    result = result.filter((item) => !item.tags.some((tag) => exclude.has(normalizeTag(tag))));
  }
  if (!result.length && include.length) {
    result = pool.filter((item) => !avoid.has(item.id));
  }
  return result;
}

function weightedPickWithRng<T extends VariationItem>(list: readonly T[], rng: () => number): T {
  if (!list.length) {
    throw new Error("weightedPick requires non-empty list");
  }
  const weights = list.map((item) => RARITY_WEIGHTS[item.rarity ?? "common"] ?? 1);
  const total = weights.reduce((sum, w) => sum + w, 0);
  let roll = rng() * total;
  for (let i = 0; i < list.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return list[i];
  }
  return list[list.length - 1];
}

export function weightedPick<T extends VariationItem>(
  pool: readonly T[],
  seed: string,
  constraints?: PickerConstraints
): T {
  const filtered = filterPool(pool, constraints);
  const rng = createRng(seed);
  return weightedPickWithRng(filtered, rng);
}

export function pickOne<T extends VariationItem>(
  pool: readonly T[],
  seed: string,
  constraints?: PickerConstraints
): T {
  return weightedPick(pool, seed, constraints);
}

export function pickManyUnique<T extends VariationItem>(
  pool: readonly T[],
  seed: string,
  count: number,
  constraints?: PickerConstraints
): T[] {
  if (!pool.length || count <= 0) return [];
  const rng = createRng(seed);
  const available = filterPool(pool, constraints).slice();
  const picks: T[] = [];
  while (available.length && picks.length < count) {
    const picked = weightedPickWithRng(available, rng);
    picks.push(picked);
    const idx = available.findIndex((item) => item.id === picked.id);
    if (idx >= 0) available.splice(idx, 1);
  }
  return picks;
}
