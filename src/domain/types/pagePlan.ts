import type {
  CanonicalImageDirective,
  ImagePromptSource
} from "../generation/imageDirectives.js";

export type PageCamera = "WIDE_SHOT" | "FULL_BODY" | "MEDIUM_SHOT" | "CLOSE_UP";

export type LightMood =
  | "SOFT_DIFFUSED"
  | "WARM_MAGICAL"
  | "BRIGHT_JOYFUL"
  | "MYSTERIOUS_BUT_SAFE";

export interface PagePlan {
  pageNumber: number;
  descriptionScenePage: string;
  actionChildMain: string;
  camera: PageCamera;
  light: LightMood;
  composition: string;
  fearManifestation?: string | null;
  includeCompanion: boolean;
  includeTool: boolean;
  passionElements?: string[];
  imageDirective?: CanonicalImageDirective;
  imageDirectiveSource?: ImagePromptSource;
}
