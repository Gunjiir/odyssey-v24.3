export type IdentityContext = {
  childPhotoAssetId?: string;
  parentPhotoAssetId?: string;
  comfortObjectPhotoAssetId?: string;
  petPhotoAssetId?: string;
  likenessTarget: "standard" | "high";
};

export type IdentityHint = {
  referenceAssets: { kind: string; assetId: string }[];
  promptHint: string;
};

export interface IdentityStrategy {
  name: string;
  buildHints(ctx: IdentityContext): IdentityHint;
}
