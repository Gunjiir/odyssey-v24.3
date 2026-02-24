import { buildImagePromptV2 } from "../domain/prompts/image.master.v2.js";

type PageData = {
  pageNumber?: number;
  sceneIntent?: string | null;
  secondaryCharacters?: unknown;
  externalChallenge?: string | null;
  internalChallenge?: string | null;
  text?: string;
  [key: string]: unknown;
};

export async function generateImagePrompt(params: {
  pageData: PageData;
  styleToken: string;
  universe: string;
  season?: string;
  childAvatarRef: string;
  artFormat?: string;
}): Promise<string> {
  const secondary = Array.isArray(params.pageData?.secondaryCharacters)
    ? (params.pageData?.secondaryCharacters as string[])
    : undefined;

  return buildImagePromptV2({
    styleToken: params.styleToken,
    universe: params.universe,
    season: params.season,
    childAvatarRef: params.childAvatarRef,
    pageData: {
      sceneIntent: params.pageData?.sceneIntent ?? "",
      externalChallenge: params.pageData?.externalChallenge ?? undefined,
      internalChallenge: params.pageData?.internalChallenge ?? undefined,
      secondaryCharacters: secondary
    },
    artFormat: params.artFormat
  });
}
