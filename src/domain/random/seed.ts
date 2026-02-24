import { createHash } from "crypto";

export function hashToInt(value: string): number {
  const hash = createHash("sha256").update(value).digest();
  const num =
    ((hash[0] << 24) | (hash[1] << 16) | (hash[2] << 8) | hash[3]) >>> 0;
  return num;
}

export function seededRng(seedStr: string): () => number {
  let state = hashToInt(seedStr) || 1;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export function pickDeterministic<T>(list: readonly T[], seedStr: string): T {
  if (!list.length) {
    throw new Error("pickDeterministic requires non-empty list");
  }
  const rng = seededRng(seedStr);
  const idx = Math.floor(rng() * list.length);
  return list[idx];
}

export function pickDeterministicN<T>(
  list: readonly T[],
  count: number,
  seedStr: string
): T[] {
  if (!list.length) return [];
  const rng = seededRng(seedStr);
  const items = [...list];
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items.slice(0, Math.max(0, Math.min(count, items.length)));
}
