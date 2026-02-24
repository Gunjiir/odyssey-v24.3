import { createHash } from "crypto";

export const FREE_REGEN_LIMIT = 3;

export type RegenType = "STORY" | "IMAGE" | "WORKBOOK";
export type StoryScope = "CLIMAX" | "ALL";

export function normalizeRegenIndex(type: RegenType, index?: number | null, scope?: StoryScope) {
  if (type === "STORY") {
    if (scope === "CLIMAX") return -1;
    return 0;
  }
  return typeof index === "number" ? index : null;
}

export function isFreeRegen(currentFreeCount: number) {
  return currentFreeCount < FREE_REGEN_LIMIT;
}

export function buildRegenJobId(params: {
  orderId: string;
  type: RegenType;
  indexKey: number | null;
  promptHash: string;
}) {
  const index = params.indexKey === null ? "all" : String(params.indexKey);
  return `regen:${params.orderId}:${params.type}:${index}:${params.promptHash}`;
}

export function hashPrompt(input: string) {
  return createHash("sha256").update(input).digest("hex");
}
