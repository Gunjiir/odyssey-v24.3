import { createHash } from "crypto";

export function computeVariationSeed(orderId: string, createdAt: Date, salt: string): string {
  const base = `${orderId}:${createdAt.toISOString()}:${salt}`;
  return createHash("sha256").update(base).digest("hex").slice(0, 16);
}

export function rerollSeed(seed: string): string {
  return createHash("sha256").update(`${seed}:reroll`).digest("hex").slice(0, 16);
}
