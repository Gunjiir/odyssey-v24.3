import { prisma } from "../src/infra/prisma.js";
import { createImageProvider } from "../src/providers/images/factory.js";
import { saveGeneratedImageFromUrl } from "../src/providers/storage/assets/storage.js";
import { env } from "../src/infra/env.js";

async function main() {
  const session = await prisma.onboardingSession.create({ data: {} });
  const order = await prisma.order.create({
    data: {
      onboardingSessionId: session.id,
      status: "RUNNING",
      imagePromptsJson: {
        type: "IMAGE_PROMPTS_JSON",
        visual_style: "mock",
        color_palette: "mock",
        consistency_ref_used: false,
        pages: [
          { page: 1, beat_tag: "intro", short_summary: "mock", must_include: ["HERO"], illustration_prompt: "mock prompt" },
          { page: 2, beat_tag: "explore", short_summary: "mock", must_include: ["HERO"], illustration_prompt: "mock prompt 2" }
        ],
        climax_pages: [2],
        safety: { pegi_level: 3, notes: "mock" }
      }
    }
  });

  const imageProvider = createImageProvider({
    provider: "mock",
    apiKey: env.OPENAI_API_KEY,
    baseUrl: env.OPENAI_BASE_URL
  });

  const imageResults = [];
  for (const page of [1, 2]) {
    const result = await imageProvider.generateImage({
      prompt: `mock prompt ${page}`,
      seed: page
    });
    const stored = await saveGeneratedImageFromUrl({
      url: result.url,
      sessionId: order.onboardingSessionId,
      filenamePrefix: `mock-${order.id}-page-${page}`
    });
    imageResults.push({
      page,
      status: "OK",
      assetId: stored.assetId,
      url: stored.url,
      provider: result.provider
    });
  }

  await prisma.order.update({
    where: { id: order.id },
    data: { imageResultsJson: imageResults, status: "DONE" }
  });

  const updated = await prisma.order.findUnique({ where: { id: order.id } });
  console.log("mock images ok", {
    orderId: updated?.id,
    pages: (updated?.imageResultsJson as any[])?.length ?? 0
  });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

