import { prisma } from "../src/infra/prisma.js";
import { buildGenerationInputV1 } from "../src/domain/generation/inputBuilder.js";
import { generateStory } from "../src/domain/generation/flowA_story.js";

async function main() {
  const sessionId = process.argv[2];
  if (!sessionId) {
    console.error("Usage: node --import tsx scripts/gen_story.ts <sessionId>");
    process.exit(1);
  }

  const session = await prisma.onboardingSession.findUnique({ where: { id: sessionId } });
  if (!session) {
    console.error("Session not found");
    process.exit(1);
  }

  const events = await prisma.onboardingEvent.findMany({
    where: { sessionId },
    orderBy: { createdAt: "asc" }
  });

  let order = await prisma.order.findFirst({
    where: { onboardingSessionId: sessionId },
    orderBy: { createdAt: "desc" }
  });

  if (!order) {
    order = await prisma.order.create({
      data: {
        onboardingSessionId: sessionId,
        derivedProfile: session.derivedProfile ?? undefined,
        parentOptions: {}
      }
    });
  }

  const parentOptions = (order.parentOptions ?? {}) as Record<string, unknown>;
  const input = buildGenerationInputV1({
    parentForm: parentOptions,
    onboardingEvents: events as unknown as Record<string, unknown>[]
  });
  const story = await generateStory({ generationInput: input });

  await prisma.order.update({
    where: { id: order.id },
    data: {
      generationInputJson: input,
      storyJson: story
    }
  });

  console.log("orderId:", order.id);
  console.log("story pages:", story.pages.length);
}

main()
  .catch((err) => {
    console.error("gen_story failed", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

