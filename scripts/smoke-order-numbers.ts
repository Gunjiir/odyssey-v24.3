import { prisma } from "../src/infra/prisma.js";
import { redis } from "../src/infra/redis.js";
import { createOrder } from "../src/orchestration/services/orders.js";
import { imageGenerationQueue, printPrepQueue, regenQueue, textGenerationQueue } from "../src/orchestration/queues/index.js";

const count = 10;
const format = /^ODY-\d{6}$/;

async function main() {
  const sessions = await prisma.$transaction(
    Array.from({ length: count }).map((_, idx) =>
      prisma.onboardingSession.create({
        data: {
          consentAt: new Date(),
          consentVersion: "v1",
          derivedProfile: { seed: idx } as any
        }
      })
    )
  );

  const orders = await Promise.all(
    sessions.map((session, idx) =>
      createOrder(session.id, { childName: `Test${idx}`, childAge: 7 }, "BOOK")
    )
  );

  const numbers = orders.map((order) => order.orderNumber).filter(Boolean) as string[];
  if (numbers.length !== count) {
    throw new Error(`Expected ${count} orderNumbers, got ${numbers.length}`);
  }
  const unique = new Set(numbers);
  if (unique.size !== numbers.length) {
    throw new Error("orderNumber duplicates detected");
  }
  const invalid = numbers.find((n) => !format.test(n));
  if (invalid) {
    throw new Error(`Invalid orderNumber format: ${invalid}`);
  }

  console.log("✓ orderNumber assigned");
  console.log("✓ orderNumber unique");
  console.log("✓ orderNumber format ok");
}

main()
  .catch((err) => {
    console.error(err?.message ?? err);
    process.exit(1);
  })
  .finally(async () => {
    await Promise.allSettled([
      textGenerationQueue.close(),
      imageGenerationQueue.close(),
      printPrepQueue.close(),
      regenQueue.close()
    ]);
    try {
      redis.disconnect();
    } catch {}
    await prisma.$disconnect();
  });
