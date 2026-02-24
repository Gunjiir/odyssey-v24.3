import type { ImageProvider } from "./imageProvider.js";
import type { ImageGenInput, ImageGenResult, ImageReferenceGroups } from "./imageGenerator.js";
import { getImageModeForStoryPage } from "../../config/imagePlan.js";

export class ImageRouter {
  constructor(
    private readonly scenery: ImageProvider,
    private readonly identity: ImageProvider
  ) {}

  async generate(params: {
    input: ImageGenInput;
    references?: ImageReferenceGroups;
    totalPages: number;
  }): Promise<ImageGenResult> {
    const mode = getImageModeForStoryPage(params.input.pageIndex);
    const hasIdentityRefs = Boolean(
      (params.references?.childFaceUrls?.length ?? 0) > 0 ||
        (params.references?.parentFaceUrls?.length ?? 0) > 0 ||
        (params.references?.comfortObjectUrls?.length ?? 0) > 0
    );
    const provider = mode === "IDENTITY" && hasIdentityRefs ? this.identity : this.scenery;

    console.log(
      JSON.stringify({
        event: "image_route",
        orderId: params.input.orderId,
        pageIndex: params.input.pageIndex,
        routed: mode,
        provider: provider.name
      })
    );

    return provider.generate({
      ...params.input,
      references: params.references
    });
  }
}
