import { hashToInt, pickDeterministic } from "../random/seed.js";
import { RARE_EVENT_POOL } from "./rareEventPool.js";

export type RareEventTier = "LEGENDARY" | "MYTHIC";

export function computeRareTier(seedStr: string): RareEventTier | null {
  const bucket = hashToInt(seedStr) % 1000;
  if (bucket < 10) return "LEGENDARY";
  if (bucket < 30) return "MYTHIC";
  return null;
}

export function pickRareEvent(tier: RareEventTier, seedStr: string): string {
  const pool = RARE_EVENT_POOL[tier];
  return pickDeterministic(pool, `${seedStr}:${tier}`);
}
