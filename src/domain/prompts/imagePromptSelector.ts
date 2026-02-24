import { imageIdentityV1, imageSceneryV1 } from "../prompts/index.js";

export type ImageTemplateSelection = {
  template: string;
  promptVersion: string;
};

export function getImageTemplateForPage(
  mode: "IDENTITY" | "SCENERY"
): ImageTemplateSelection {
  if (mode === "IDENTITY") {
    return { template: imageIdentityV1.TEMPLATE, promptVersion: imageIdentityV1.PROMPT_VERSION };
  }
  return { template: imageSceneryV1.TEMPLATE, promptVersion: imageSceneryV1.PROMPT_VERSION };
}


