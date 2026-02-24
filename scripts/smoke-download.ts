import { PrismaClient } from "@prisma/client";
import { issueForOrder } from "../src/services/claimTokenService.js";
import { assignOrderNumber } from "../src/services/orderNumberService.js";
import { loadEnv } from "./_env.js";

const prisma = new PrismaClient();

async function createDevOrder() {
  const session = await prisma.onboardingSession.create({ data: {} });
  const order = await prisma.order.create({
    data: {
      onboardingSessionId: session.id,
      productType: "BOOK",
      status: "PAID",
      assetsJson: {}
    }
  });
  await assignOrderNumber(order.id);
  const refreshed = await prisma.order.findUnique({ where: { id: order.id } });
  return { orderId: order.id, orderNumber: (refreshed as any)?.orderNumber ?? null };
}

async function main() {
  loadEnv({ fallbackExample: true });
  const base = process.env.API_BASE_URL || `http://localhost:${process.env.PORT ?? 3000}`;
  if (process.env.NODE_ENV === "production") {
    console.error("smoke-download: refuse to run in production");
    process.exit(1);
  }
  console.log("smoke-download: start");
  const order = await createDevOrder();
  const { token } = await issueForOrder(order.orderId);
  if (!order.orderNumber) {
    console.error("smoke-download: missing orderNumber");
    process.exit(1);
  }

  if (process.env.SMOKE_INPROC === "true") {
    const Fastify = (await import("fastify")).default;
    const { artifactRoutes } = await import("../src/api/routes/artifacts.js");
    const app = Fastify();
    await artifactRoutes(app);
    const unauth = await app.inject({
      method: "GET",
      url: `/api/download/${order.orderNumber}/book`
    });
    if (![401, 403].includes(unauth.statusCode)) {
      console.error(`smoke-download: expected 401/403, got ${unauth.statusCode}`);
      process.exit(1);
    }
    const res = await app.inject({
      method: "GET",
      url: `/api/download/${order.orderNumber}/book`,
      headers: { Authorization: `Bearer ${token}` }
    });
    if (![200, 302].includes(res.statusCode)) {
      console.error(`smoke-download: download failed ${res.statusCode}`);
      process.exit(1);
    }
    if (res.statusCode === 200) {
      const contentType = res.headers["content-type"] ?? "";
      if (!String(contentType).includes("application/pdf")) {
        console.error("smoke-download: content-type not pdf");
        process.exit(1);
      }
    }
    console.log("smoke-download: ok");
    return;
  }

  const unauth = await fetch(`${base}/api/download/${order.orderNumber}/book`);
  if (![401, 403].includes(unauth.status)) {
    console.error(`smoke-download: expected 401/403, got ${unauth.status}`);
    process.exit(1);
  }

  const res = await fetch(`${base}/api/download/${order.orderNumber}/book`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok && res.status !== 302) {
    console.error(`smoke-download: download failed ${res.status}`);
    process.exit(1);
  }
  if (res.status === 200) {
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("application/pdf")) {
      console.error("smoke-download: content-type not pdf");
      process.exit(1);
    }
  }
  console.log("smoke-download: ok");
}

main()
  .catch(() => {
    console.error("smoke-download: error");
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());
