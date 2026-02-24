import { prisma } from "../src/infra/prisma.js";
import { buildGenerationInputV1 } from "../src/domain/generation/inputBuilder.js";
import { buildLockedPromptV1 } from "../src/domain/generation/promptBuilder.js";
import { storySchema } from "../src/domain/generation/storySchema.js";
import { imagePromptSchema } from "../src/domain/generation/imagePromptSchema.js";

async function main() {
  const sessionId = process.argv[2];
  if (!sessionId) {
    console.error("Usage: node --loader tsx scripts/gen_preview.ts <sessionId>");
    process.exit(1);
  }

  const events = await prisma.onboardingEvent.findMany({
    where: { sessionId },
    orderBy: { createdAt: "asc" }
  });
  const latestOrder = await prisma.order.findFirst({
    where: { onboardingSessionId: sessionId },
    orderBy: { createdAt: "desc" }
  });
  const parentOptions = (latestOrder?.parentOptions ?? {}) as Record<string, unknown>;

  const input = buildGenerationInputV1({
    parentForm: parentOptions,
    onboardingEvents: events as unknown as Record<string, unknown>[]
  });
  const prompt = buildLockedPromptV1(input);

  console.log("GenerationInputV1:");
  console.log(JSON.stringify(input, null, 2));
  console.log("");
  console.log(`Prompt length: system=${prompt.system.length} user=${prompt.user.length}`);

  if (latestOrder?.storyJson) {
    const story = storySchema.parse(latestOrder.storyJson);
    console.log("");
    console.log(`Story title: ${story.title}`);
    console.log(`Pages: ${story.pages.length}`);
    console.log(`Climax pages: ${story.climax_pages.join(", ")}`);
  } else {
    console.log("");
    console.log("No storyJson found on latest order.");
  }

  if (latestOrder?.imagePromptsJson) {
    const images = imagePromptSchema.parse(latestOrder.imagePromptsJson);
    console.log("");
    console.log(`Image prompts pages: ${images.pages.length}`);
  } else {
    console.log("");
    console.log("No imagePromptsJson found on latest order.");
  }
}

main()
  .catch((err) => {
    console.error("gen_preview failed", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

