import { prisma } from "../src/infra/prisma.js";
import { buildGenerationInputV1 } from "../src/domain/generation/inputBuilder.js";
import { generateImagePrompts } from "../src/domain/generation/flowB_imagePrompts.js";
import { StoryOutput } from "../src/domain/generation/storyOutput.schema.js";

async function main() {
  const sessionId = process.argv[2];
  if (!sessionId) {
    console.error("Usage: node --import tsx scripts/gen_image_prompts.ts <sessionId>");
    process.exit(1);
  }

  const events = await prisma.onboardingEvent.findMany({
    where: { sessionId },
    orderBy: { createdAt: "asc" }
  });

  const order = await prisma.order.findFirst({
    where: { onboardingSessionId: sessionId },
    orderBy: { createdAt: "desc" }
  });

  if (!order) {
    console.error("No order found for session");
    process.exit(1);
  }

  if (!order.storyJson) {
    console.error("Order has no storyJson. Run gen_story first.");
    process.exit(1);
  }

  const parentOptions = (order.parentOptions ?? {}) as Record<string, unknown>;
  const input = buildGenerationInputV1({
    parentForm: parentOptions,
    onboardingEvents: events as unknown as Record<string, unknown>[]
  });

  const storyJson = order.storyJson as unknown as StoryOutput;
  const imagePrompts = await generateImagePrompts({
    generationInput: input,
    storyJson
  });

  await prisma.order.update({
    where: { id: order.id },
    data: {
      generationInputJson: input,
      imagePromptsJson: imagePrompts
    }
  });

  console.log("orderId:", order.id);
  console.log("image prompts pages:", imagePrompts.pages.length);
}

main()
  .catch((err) => {
    console.error("gen_image_prompts failed", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

