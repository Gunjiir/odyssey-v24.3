import { createHash } from "crypto";

export function deterministicSeed(base: string, orderId: string, pageIndex: number): number {
  const hash = createHash("sha256")
    .update(`${base}:${orderId}:${pageIndex}`)
    .digest("hex")
    .slice(0, 8);
  const seed = parseInt(hash, 16);
  return Number.isFinite(seed) ? seed : 0;
}
