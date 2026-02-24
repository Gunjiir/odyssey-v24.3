import { prisma } from "../src/infra/prisma.js";
import { createOrder, markOrderPaid } from "../src/orchestration/services/orders.js";
import { runWorkerOnce } from "../src/orchestration/worker/index.ts";
import { loadEnv, requireBaseUrl } from "./_env.js";
import crypto from "node:crypto";

function extractSessionCookie(setCookie: string | null): string | null {
  if (!setCookie) return null;
  const match = setCookie.match(/odyssey_session=([^;]+)/);
  return match ? `odyssey_session=${match[1]}` : null;
}

async function main() {
  loadEnv({ fallbackExample: true });
  const baseUrl = requireBaseUrl();

  const session = await prisma.onboardingSession.create({
    data: { consentAt: new Date(), consentVersion: "v1" }
  });
  const parentOptions = {
    CHILD_NAME: "Lina",
    CHILD_AGE: 7,
    PARENT_NAME: "Sam",
    UNIVERSE_CATEGORY: "FOREST",
    universe: "FOREST"
  };
  const order = await createOrder(session.id, parentOptions as any, "WORKBOOK");
  if (process.env.SMOKE_INPROC === "true") {
    process.env.CLAIM_SESSION_SECRET =
      process.env.CLAIM_SESSION_SECRET ?? "dev-claim-session-secret";
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: "DONE",
        workbookCorrectionsJson: [
          { page: 1, correction: "ok" },
          { page: 2, correction: "ok" },
          { page: 3, correction: "ok" },
          { page: 4, correction: "ok" },
          { page: 5, correction: "ok" }
        ]
      }
    });
    if (!(order as any).orderNumber) {
      const { assignOrderNumber } = await import("../src/services/orderNumberService.js");
      await assignOrderNumber(order.id);
    }

    const { issueForOrder } = await import("../src/services/claimTokenService.js");
    const { claimRoutes } = await import("../src/api/routes/claim.js");
    const { accountDashboardRoutes } = await import("../src/api/routes/accountDashboard.js");
    const Fastify = (await import("fastify")).default;
    const app = Fastify();
    await claimRoutes(app);
    await accountDashboardRoutes(app);

    const { token } = await issueForOrder(order.id);
    const claimRes = await app.inject({
      method: "POST",
      url: "/api/claim/session",
      payload: { token },
      headers: { "content-type": "application/json" }
    });
    if (claimRes.statusCode !== 200) throw new Error("claim session failed");
    const setCookie = claimRes.headers["set-cookie"] ?? "";
    const cookie = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    const cookieValue = cookie?.split(";")[0] ?? "";
    if (!cookieValue) throw new Error("missing session cookie");

    const listRes = await app.inject({
      method: "GET",
      url: "/api/dashboard/orders",
      headers: { cookie: cookieValue }
    });
    if (listRes.statusCode !== 200) throw new Error("dashboard list failed");
    const listBody = listRes.json() as any;
    const found = listBody.orders?.some((o: any) => o.orderNumber === (order as any).orderNumber);
    if (!found) throw new Error("order not in dashboard list");

    const detailRes = await app.inject({
      method: "GET",
      url: `/api/dashboard/orders/${encodeURIComponent((order as any).orderNumber ?? "")}`,
      headers: { cookie: cookieValue }
    });
    if (detailRes.statusCode !== 200) throw new Error("dashboard detail failed");
    const detail = detailRes.json() as any;
    if (!Array.isArray(detail.corrections) || detail.corrections.length !== 5) {
      throw new Error("corrections missing or invalid");
    }

    console.log("OK: smoke_claim_and_dashboard", {
      orderId: order.id,
      corrections: detail.corrections.length
    });
    return;
  }

  await markOrderPaid(order.id);
  await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "text" });
  await runWorkerOnce({ orderId: order.id, sessionId: session.id, stage: "print" });

  const email = `parent-${crypto.randomBytes(4).toString("hex")}@example.com`;
  const startRes = await fetch(`${baseUrl}/api/auth/start`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email })
  });
  if (!startRes.ok) throw new Error("auth start failed");
  const startBody = await startRes.json();
  const token = startBody.devToken;
  if (!token) throw new Error("missing devToken from auth start");

  const verifyRes = await fetch(`${baseUrl}/api/auth/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token })
  });
  if (!verifyRes.ok) throw new Error("auth verify failed");
  const cookie = extractSessionCookie(verifyRes.headers.get("set-cookie"));
  if (!cookie) throw new Error("missing session cookie");

  const claimRes = await fetch(`${baseUrl}/api/claim/${order.claimToken}`, {
    method: "POST",
    headers: { cookie }
  });
  if (!claimRes.ok && claimRes.status !== 409) {
    throw new Error(`claim failed: ${claimRes.status}`);
  }

  const listRes = await fetch(`${baseUrl}/api/dashboard/orders`, {
    headers: { cookie }
  });
  if (!listRes.ok) throw new Error("dashboard list failed");
  const listBody = await listRes.json();
  const found = listBody.orders?.some((o: any) => o.id === order.id);
  if (!found) throw new Error("order not in dashboard list");

  const detailRes = await fetch(`${baseUrl}/api/dashboard/orders/${order.id}`, {
    headers: { cookie }
  });
  if (!detailRes.ok) throw new Error("dashboard detail failed");
  const detail = await detailRes.json();
  if (!Array.isArray(detail.corrections) || detail.corrections.length !== 5) {
    throw new Error("corrections missing or invalid");
  }

  console.log("OK: smoke_claim_and_dashboard", {
    orderId: order.id,
    corrections: detail.corrections.length
  });
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("smoke_claim_and_dashboard failed", err);
    process.exit(1);
  });
