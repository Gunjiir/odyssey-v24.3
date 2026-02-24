import { prisma } from "../src/infra/prisma.js";
import { randomUUID, randomBytes } from "crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

type SeedResult = {
  orderId: string;
  sessionId: string;
  dashboardToken: string;
  userId: string;
};

function token() {
  return randomBytes(24).toString("hex");
}

export async function seedTestFlow(): Promise<SeedResult> {
  const fixturePath = path.resolve(
    process.cwd(),
    "src/domain/generation/fixtures/generationInput.example.json"
  );
  const generationInputJson = JSON.parse(readFileSync(fixturePath, "utf8"));

  const email = `flowtest+${Date.now()}@example.com`;
  const user = await prisma.user.create({ data: { email } });

  const retentionUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const uploadToken = randomUUID();
  const uploadTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
  const session = await prisma.onboardingSession.create({
    data: {
      retentionUntil,
      consentVersion: "v1",
      consentAt: new Date(),
      uploadToken,
      uploadTokenExpiresAt
    }
  });

  const dashboardToken = token();
  const order = await prisma.order.create({
    data: {
      onboardingSessionId: session.id,
      userId: user.id,
      productType: "PACK",
      status: "PENDING",
      printIncluded: false,
      orderToken: token(),
      claimToken: token(),
      dashboardToken,
      parentOptions: { schemaVersion: 1, productType: "PACK", form: {} },
      generationInputJson,
      progressSteps: {
        text: "pending",
        images: "pending",
        layout: "pending",
        print: "skipped"
      }
    }
  });

  await prisma.dashboardLink.create({
    data: { orderId: order.id, token: dashboardToken }
  });

  return {
    orderId: order.id,
    sessionId: session.id,
    dashboardToken,
    userId: user.id
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedTestFlow()
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
    })
    .catch((err) => {
      console.error("Seed failed");
      console.error(err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
