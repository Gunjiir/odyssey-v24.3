import Fastify from "fastify";
import { createStorageProvider } from "../src/providers/storage.js";
import { mockPdfBuffer } from "../src/providers/pdf.mock.js";
import { loadEnv } from "./_env.js";

function fail(message: string) {
  console.error(`prod-sim failed: ${message}`);
  process.exit(1);
}

function extractCookie(setCookie: string | string[] | undefined | null): string | null {
  if (!setCookie) return null;
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (!raw) return null;
  const match = raw.match(/claim_session=[^;]+/);
  return match ? match[0] : null;
}

loadEnv({ fallbackExample: true });

if (!process.env.NODE_ENV) process.env.NODE_ENV = "development";
if (process.env.NODE_ENV === "production") {
  fail("NODE_ENV=production is not allowed for prod-sim");
}

process.env.ODYSSEY_SIM_MODE = process.env.ODYSSEY_SIM_MODE ?? "true";
process.env.ODYSSEY_SIM_SKIP_PRINT = process.env.ODYSSEY_SIM_SKIP_PRINT ?? "true";
process.env.ODYSSEY_SIM_SKIP_EMAIL = process.env.ODYSSEY_SIM_SKIP_EMAIL ?? "true";
process.env.CLAIM_SESSION_SECRET =
  process.env.CLAIM_SESSION_SECRET ?? "dev-claim-session-secret";
process.env.STORAGE_PROVIDER = process.env.STORAGE_PROVIDER ?? "local";
process.env.STORAGE_LOCAL_DIR = process.env.STORAGE_LOCAL_DIR ?? "./storage";
process.env.USE_SIGNED_URLS = process.env.USE_SIGNED_URLS ?? "false";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3000";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? process.env.APP_BASE_URL;

if (!process.env.DATABASE_URL) fail("DATABASE_URL is required");
if (!process.env.REDIS_URL) fail("REDIS_URL is required");

const { prisma } = await import("../src/infra/prisma.js");
const { claimRoutes } = await import("../src/api/routes/claim.js");
const { accountDashboardRoutes } = await import("../src/api/routes/accountDashboard.js");
const { artifactRoutes } = await import("../src/api/routes/artifacts.js");
const { orderRoutes } = await import("../src/api/routes/orders.js");
const { issueForOrder } = await import("../src/services/claimTokenService.js");
const { assignOrderNumber } = await import("../src/services/orderNumberService.js");

async function main() {
  const session = await prisma.onboardingSession.create({
    data: { consentAt: new Date(), consentVersion: "v1" }
  });

  const order = await prisma.order.create({
    data: {
      onboardingSessionId: session.id,
      productType: "PACK",
      status: "PAID",
      payerEmail: "parent+sim@example.com",
      progressSteps: { text: "done", images: "done", layout: "done", print: "skipped" }
    }
  });

  await assignOrderNumber(order.id);
  const orderRow = await prisma.order.findUnique({ where: { id: order.id } });
  const orderNumber = (orderRow as any)?.orderNumber ?? null;
  if (!orderNumber) fail("orderNumber missing");

  const storage = createStorageProvider({
    provider: "local",
    localDir: process.env.STORAGE_LOCAL_DIR ?? "./storage",
    publicBaseUrl: process.env.APP_BASE_URL ?? "http://localhost:3000"
  });

  const bookKey = `orders/${order.id}/v1/book.pdf`;
  const workbookKey = `orders/${order.id}/v1/workbook.pdf`;
  const correctionsKey = `orders/${order.id}/v1/corrections.pdf`;

  await storage.savePdf(mockPdfBuffer(), bookKey);
  await storage.savePdf(mockPdfBuffer(), workbookKey);
  await storage.savePdf(mockPdfBuffer(), correctionsKey);

  await prisma.order.update({
    where: { id: order.id },
    data: {
      status: "DONE",
      assetsJson: {
        bookPdfKey: bookKey,
        workbookPdfKey: workbookKey
      },
      workbookCorrectionsJson: [
        { page: 1, correction: "ok" },
        { page: 2, correction: "ok" },
        { page: 3, correction: "ok" },
        { page: 4, correction: "ok" },
        { page: 5, correction: "ok" }
      ]
    }
  });

  await prisma.artifact.createMany({
    data: [
      { orderId: order.id, type: "PDF_BOOK", storageKey: bookKey, mimeType: "application/pdf" },
      {
        orderId: order.id,
        type: "PDF_WORKBOOK",
        storageKey: workbookKey,
        mimeType: "application/pdf"
      },
      {
        orderId: order.id,
        type: "PDF_CORRECTIONS",
        storageKey: correctionsKey,
        mimeType: "application/pdf"
      }
    ]
  });

  const { token } = await issueForOrder(order.id);

  const app = Fastify();
  await claimRoutes(app);
  await accountDashboardRoutes(app);
  await artifactRoutes(app);
  await orderRoutes(app);

  const claimRes = await app.inject({
    method: "POST",
    url: "/api/claim/session",
    payload: { token },
    headers: { "content-type": "application/json" }
  });
  if (claimRes.statusCode !== 200) fail(`claim session failed: ${claimRes.statusCode}`);
  const cookie = extractCookie(claimRes.headers["set-cookie"]);
  if (!cookie) fail("claim session cookie missing");

  const dashRes = await app.inject({
    method: "GET",
    url: "/api/dashboard",
    headers: { cookie }
  });
  if (dashRes.statusCode !== 200) fail(`dashboard failed: ${dashRes.statusCode}`);
  const dashBody = dashRes.json() as any;
  if (!Array.isArray(dashBody.orders) || dashBody.orders.length !== 1) {
    fail("dashboard missing order");
  }
  const dashOrder = dashBody.orders[0];
  const downloads = dashOrder.download ?? {};
  const downloadLinks = [downloads.book, downloads.workbook, downloads.corrections].filter(Boolean);
  if (downloadLinks.length < 3) fail("dashboard download links missing");
  if (downloadLinks.some((link: string) => link.includes("http"))) {
    fail("dashboard returned public URL");
  }

  for (const link of downloadLinks) {
    const res = await app.inject({
      method: "GET",
      url: link,
      headers: { cookie }
    });
    if (![200, 302].includes(res.statusCode)) {
      fail(`download failed: ${res.statusCode}`);
    }
  }

  const resendRes = await app.inject({
    method: "POST",
    url: `/api/orders/${encodeURIComponent(orderNumber)}/resend-email`,
    headers: { cookie }
  });
  if (resendRes.statusCode !== 200) {
    fail(`resend email failed: ${resendRes.statusCode}`);
  }

  console.log("prod-sim ok");
}

main()
  .catch((err) => {
    fail(err?.message ?? String(err));
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
