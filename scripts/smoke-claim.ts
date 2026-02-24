import { PrismaClient } from "@prisma/client";
import { issueForOrder } from "../src/services/claimTokenService.js";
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
  return order.id;
}

async function main() {
  loadEnv({ fallbackExample: true });
  const base = process.env.API_BASE_URL || `http://localhost:${process.env.PORT ?? 3000}`;
  if (process.env.NODE_ENV === "production") {
    console.error("smoke-claim: refuse to run in production");
    process.exit(1);
  }
  console.log("smoke-claim: start");
  const orderId = await createDevOrder();
  const { token } = await issueForOrder(orderId);

  if (process.env.SMOKE_INPROC === "true") {
    process.env.CLAIM_SESSION_SECRET =
      process.env.CLAIM_SESSION_SECRET ?? "dev-claim-session-secret";
    const Fastify = (await import("fastify")).default;
    const { claimRoutes } = await import("../src/api/routes/claim.js");
    const { accountDashboardRoutes } = await import("../src/api/routes/accountDashboard.js");
    const app = Fastify();
    await claimRoutes(app);
    await accountDashboardRoutes(app);

    const claimRes = await app.inject({
      method: "POST",
      url: "/api/claim/session",
      payload: { token },
      headers: { "content-type": "application/json" }
    });
    if (claimRes.statusCode !== 200) {
      console.error(`smoke-claim: claim session failed ${claimRes.statusCode}`);
      process.exit(1);
    }
    const setCookie = claimRes.headers["set-cookie"] ?? "";
    const cookie = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    const value = cookie?.split(";")[0] ?? "";
    if (!value) {
      console.error("smoke-claim: missing claim_session cookie");
      process.exit(1);
    }

    const dashRes = await app.inject({
      method: "GET",
      url: "/api/dashboard",
      headers: { cookie: value }
    });
    if (dashRes.statusCode !== 200) {
      console.error(`smoke-claim: dashboard failed ${dashRes.statusCode}`);
      process.exit(1);
    }
    const body = dashRes.json() as any;
    const orders = body.orders ?? [];
    if (!orders.length) {
      console.error("smoke-claim: no orders returned");
      process.exit(1);
    }
    const href = orders[0]?.download?.book ?? "";
    if (typeof href !== "string" || href.startsWith("http")) {
      console.error("smoke-claim: invalid download href");
      process.exit(1);
    }
    console.log("smoke-claim: ok");
    return;
  }

  const claimRes = await fetch(`${base}/api/claim/session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token })
  });
  if (!claimRes.ok) {
    console.error(`smoke-claim: claim session failed ${claimRes.status}`);
    process.exit(1);
  }
  const setCookie = claimRes.headers.get("set-cookie") ?? "";
  const cookie = setCookie.split(";")[0];
  if (!cookie) {
    console.error("smoke-claim: missing claim_session cookie");
    process.exit(1);
  }

  const dashRes = await fetch(`${base}/api/dashboard`, {
    headers: { cookie }
  });
  if (!dashRes.ok) {
    console.error(`smoke-claim: dashboard failed ${dashRes.status}`);
    process.exit(1);
  }
  const body = await dashRes.json();
  const orders = body.orders ?? [];
  if (!orders.length) {
    console.error("smoke-claim: no orders returned");
    process.exit(1);
  }
  const href = orders[0]?.download?.book ?? "";
  if (typeof href !== "string" || href.startsWith("http")) {
    console.error("smoke-claim: invalid download href");
    process.exit(1);
  }
  console.log("smoke-claim: ok");
}

main()
  .catch((err) => {
    console.error("smoke-claim: error", err);
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());
