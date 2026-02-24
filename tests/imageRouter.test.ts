import { describe, expect, it } from "vitest";
import { ImageRouter } from "../src/providers/image/imageRouter.js";
import type { ImageGenInput, ImageGenResult } from "../src/providers/image/imageGenerator.js";

class TestProvider {
  constructor(public name: string) {}
  async generate(_: ImageGenInput): Promise<ImageGenResult> {
    return { imageUrl: `mock://${this.name}`, provider: this.name };
  }
}

describe("ImageRouter", () => {
  it("routes to identity provider when page is IDENTITY and has refs", async () => {
    const scenery = new TestProvider("scenery");
    const identity = new TestProvider("identity");
    const router = new ImageRouter(scenery, identity);
    const result = await router.generate({
      input: {
        prompt: "p",
        width: 1024,
        height: 1024,
        pageIndex: 0,
        orderId: "order-1"
      },
      references: { childFaceUrls: ["url"] },
      totalPages: 20
    });
    expect(result.provider).toBe("identity");
  });

  it("routes to scenery when no refs", async () => {
    const scenery = new TestProvider("scenery");
    const identity = new TestProvider("identity");
    const router = new ImageRouter(scenery, identity);
    const result = await router.generate({
      input: {
        prompt: "p",
        width: 1024,
        height: 1024,
        pageIndex: 0,
        orderId: "order-1"
      },
      references: {},
      totalPages: 20
    });
    expect(result.provider).toBe("scenery");
  });
});

