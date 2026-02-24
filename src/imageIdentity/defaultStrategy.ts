import { IdentityContext, IdentityHint, IdentityStrategy } from "./identityStrategy.js";

export const defaultIdentityStrategy: IdentityStrategy = {
  name: "default",
  buildHints(ctx: IdentityContext): IdentityHint {
    const referenceAssets: { kind: string; assetId: string }[] = [];
    if (ctx.childPhotoAssetId) {
      referenceAssets.push({ kind: "child_photo", assetId: ctx.childPhotoAssetId });
    }
    if (ctx.parentPhotoAssetId) {
      referenceAssets.push({ kind: "parent_photo", assetId: ctx.parentPhotoAssetId });
    }
    if (ctx.comfortObjectPhotoAssetId) {
      referenceAssets.push({ kind: "comfort_object_photo", assetId: ctx.comfortObjectPhotoAssetId });
    }
    if (ctx.petPhotoAssetId) {
      referenceAssets.push({ kind: "pet_photo", assetId: ctx.petPhotoAssetId });
    }

    const promptHint =
      ctx.likenessTarget === "high"
        ? "Maintain the same facial features, hairstyle, and overall likeness as the reference photos. Keep the recurring character consistent across pages."
        : "Keep the hero character consistent in appearance across pages.";

    return { referenceAssets, promptHint };
  }
};
