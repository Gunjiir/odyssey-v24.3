import { z } from "zod";

export const assetKinds = [
  "child_photo",
  "parent_photo",
  "comfort_object_photo",
  "pet_photo",
  "generated_image",
  "qr_code"
] as const;

export const assetKindSchema = z.enum(assetKinds);

export type AssetKind = z.infer<typeof assetKindSchema>;
