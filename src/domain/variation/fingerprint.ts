import { createHash } from "crypto";
import type { VariationPack } from "./variationPack.js";

export function computeStoryFingerprint(pack: VariationPack): string {
  const parts = [
    pack.universeId,
    pack.ageMode,
    pack.template.id,
    pack.externalChallengesByPage.map((item) => item.id).join(","),
    pack.internalChallengesByPage.map((item) => item.id).join(","),
    pack.setPieces.map((item) => item.id).join(","),
    pack.secondaryCharacters.map((item) => item.id).join(","),
    pack.closingTakeaway.id
  ];
  return createHash("sha256").update(parts.join("|")).digest("hex");
}
