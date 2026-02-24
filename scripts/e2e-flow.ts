import { spawn } from "node:child_process";
import { loadEnv, requireDevSecretHeader } from "./_env.js";

function fail(message: string) {
  console.error(`[E2E] FAIL: ${message}`);
  process.exit(1);
}

function ok(message: string) {
  console.log(`[E2E] ${message}`);
}

function baseUrl() {
  const raw = process.env.API_BASE_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3001";
  return raw.replace(/\/$/, "");
}

function frontUrl() {
  const raw = process.env.FRONT_BASE_URL ?? process.env.PUBLIC_BASE_URL ?? process.env.SITE_URL ?? "http://localhost:3000";
  return raw.replace(/\/$/, "");
}

async function postJson(url: string, body: any, headers: Record<string, string> = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body)
  });
  return res;
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

loadEnv({ fallbackExample: true });

if (!process.env.NODE_ENV) process.env.NODE_ENV = "development";
if (process.env.NODE_ENV === "production") {
  fail("NODE_ENV=production is not allowed for e2e-flow");
}

process.env.ODYSSEY_E2E_MODE = "true";
process.env.ODYSSEY_SIM_MODE = "true";
process.env.AI_SIM_MODE = "true";
process.env.ODYSSEY_SIM_SEED = process.env.ODYSSEY_SIM_SEED ?? "e2e-seed";
process.env.IMAGE_PROVIDER = process.env.IMAGE_PROVIDER ?? "openai_image";

const apiBase = baseUrl();
const frontBase = frontUrl();
const devHeaders = requireDevSecretHeader();

const consentVersion = process.env.CONSENT_VERSION ?? "v1";

const closedFormPayload = {
  schemaVersion: 1,
  productType: "PACK",
  form: {
    childName: "L\u00e9o",
    childAge: 9,
    childGender: "neutral",
    avatar: {
      hairStyle: "short",
      hairColor: "brown",
      eyeColor: "hazel",
      skinTone: "medium",
      glasses: "none",
      hearingAid: "none",
      mobility: "none",
      signatureMark: "freckles"
    },
    agingMode: "ACTION",
    uploads: { childPhoto: { mode: "none" } },
    identity: { likenessTarget: "standard", consentConfirmed: false },
    comfortObject: { type: "teddy", name: "Mallow" },
    pet: { type: "cat", name: "Nova" },
    parentName: "Alex",
    refugePhrase: { presetId: "preset_2" },
    inclusion: {
      theme: "none",
      companionNamePreset: "Lumi",
      magicalTool: "calm_compass",
      inclusionPower: "calming_light"
    },
    universe: "FOREST",
    narrativeArchetype: "tiny_explorer",
    passions: ["music", "puzzles"],
    fearToSolve: "new_places",
    auraColor: "blue",
    magicSymbol: "spiral_star",
    finalBadge: "star_friend",
    visualStyleId: "watercolor_soft",
    colorPalette: "soft_pastel",
    languages: { primary: "fr" },
    season: { seasonId: "CHRISTMAS" },
    volumeNumber: 1,
    dashboard: { enabled: true, qrPlacement: "end" },
    totalPages: 24,
    climaxPagesCount: 2,
    safety: {
      pegiLevel: 7,
      contentFilterStrict: true,
      hallucinationGuard: true
    }
  }
};

async function main() {
  ok("Starting onboarding session");
  const sessionRes = await postJson(`${apiBase}/api/onboarding/start`, {});
  if (!sessionRes.ok) fail(`onboarding start failed: ${sessionRes.status}`);
  const session = await sessionRes.json();
  const sessionId = session.sessionId as string;
  if (!sessionId) fail("sessionId missing");

  ok("Recording consent");
  const consentRes = await postJson(`${apiBase}/api/consent`, {
    schemaVersion: 1,
    sessionId,
    consented: true,
    consentVersion
  });
  if (!consentRes.ok) fail(`consent failed: ${consentRes.status}`);

  ok("Creating order");
  const orderRes = await postJson(`${apiBase}/api/orders`, {
    onboarding_session_id: sessionId,
    parent_options: closedFormPayload,
    productType: "PACK"
  });
  if (!orderRes.ok) fail(`order create failed: ${orderRes.status}`);
  const orderJson = await orderRes.json();
  const orderNumber = orderJson.orderNumber as string;
  if (!orderNumber) fail("orderNumber missing");

  ok("Simulating payment");
  const payRes = await postJson(
    `${apiBase}/api/dev/simulate-payment`,
    { orderNumber },
    devHeaders
  );
  if (!payRes.ok) {
    if (payRes.status === 404) {
      fail(
        "simulate-payment failed: 404 (start API with ODYSSEY_SIM_MODE=true and DEV_TOOLS_ENABLED=true)"
      );
    }
    fail(`simulate-payment failed: ${payRes.status}`);
  }

  ok("Running worker pipeline");
  const worker = spawn(
    process.execPath,
    ["--import", "tsx", "scripts/e2e-run-worker.ts", `--orderNumber=${orderNumber}`],
    { stdio: "inherit" }
  );
  const workerExit: number = await new Promise((resolve) => worker.on("exit", resolve));
  if (workerExit !== 0) fail("worker pipeline failed");

  ok("Checking order status");
  const statusRes = await fetch(`${apiBase}/api/orders/${encodeURIComponent(orderNumber)}/status`);
  if (!statusRes.ok) fail(`status check failed: ${statusRes.status}`);
  const statusJson = await statusRes.json();
  if (!statusJson.bookPdfAvailable) fail("book PDF not available");
  if (!statusJson.workbookPdfAvailable) fail("workbook PDF not available");

  ok("Issuing claim token for dashboard access");
  const { issueForOrder } = await import("../src/services/claimTokenService.js");
  const { findOrderByNumber } = await import("../src/services/orderLookup.js");
  const { validateGenerationInput } = await import(
    "../src/domain/generation/validateGenerationInput.js"
  );
  const { createStoryOutputSchema } = await import(
    "../src/domain/generation/storyOutput.schema.js"
  );
  const order = await findOrderByNumber(orderNumber);
  if (!order) fail("order not found after worker");
  if (!order.storyJson || !order.generationInputJson) {
    fail("story JSON missing after worker");
  }
  const input = validateGenerationInput(order.generationInputJson);
  const storySchema = createStoryOutputSchema({
    totalPages: input.book.totalPages,
    climaxPagesCount: input.book.climaxPagesCount
  });
  storySchema.parse(order.storyJson);
  const providers = Array.isArray(order.imageResultsJson)
    ? order.imageResultsJson.map((item: any) => item?.provider).filter(Boolean)
    : [];
  if (providers.length && !providers.includes("openai_image")) {
    fail("image provider did not use openai_image in E2E");
  }
  const { token } = await issueForOrder(order.id);
  if (!token) fail("claim token missing");

  const claimRes = await postJson(`${apiBase}/api/claim/session`, { token });
  if (!claimRes.ok) fail(`claim session failed: ${claimRes.status}`);
  const setCookie = claimRes.headers.get("set-cookie");
  if (!setCookie) fail("claim session cookie missing");
  const cookieHeader = setCookie.split(";")[0];

  ok("Fetching dashboard");
  const dashRes = await fetch(`${apiBase}/api/dashboard`, {
    headers: { cookie: cookieHeader }
  });
  if (!dashRes.ok) fail(`dashboard failed: ${dashRes.status}`);
  const dashboard = await dashRes.json();
  const orders = Array.isArray(dashboard.orders) ? dashboard.orders : [];
  if (orders.length === 0) fail("dashboard missing orders");
  const orderRow = orders.find((o: any) => o.orderNumber === orderNumber) ?? orders[0];
  if (!orderRow?.bookPdfAvailable) fail("dashboard missing book PDF availability");
  if (!orderRow?.workbookPdfAvailable) fail("dashboard missing workbook PDF availability");
  if (!orderRow?.correctionsPdfAvailable) fail("dashboard missing corrections PDF availability");
  const downloads = orderRow?.download ?? {};
  const downloadLinks = [
    downloads.book,
    downloads.workbook,
    downloads.corrections
  ].filter(Boolean);
  if (downloadLinks.length === 0) fail("no download links found");

  ok("Validating downloads");
  for (const link of downloadLinks) {
    const res = await fetch(`${apiBase}${link}`, {
      headers: { cookie: cookieHeader },
      redirect: "manual"
    });
    if (res.status === 302) {
      const location = res.headers.get("location");
      if (!location) fail("download redirect missing location");
      const follow = await fetch(location);
      if (!follow.ok) fail(`download follow failed: ${follow.status}`);
      const contentType = follow.headers.get("content-type") ?? "";
      if (!contentType.includes("pdf")) fail("download follow missing pdf content-type");
      continue;
    }
    if (res.status === 200) {
      const contentType = res.headers.get("content-type") ?? "";
      if (!contentType.includes("pdf")) fail("download missing pdf content-type");
      continue;
    }
    fail(`download failed: ${res.status}`);
  }

  const devDash = await fetch(`${apiBase}/api/dev/dashboard/${encodeURIComponent(orderNumber)}`, {
    headers: devHeaders
  });
  const dashData = devDash.ok ? await devDash.json() : null;
  const dashboardUrl =
    dashData?.dashboardUrl ??
    `${frontBase}/dashboard?order=${encodeURIComponent(orderNumber)}`;

  console.log("PASS");
  console.log(`orderNumber: ${orderNumber}`);
  console.log(`dashboard: ${dashboardUrl}`);
}

main().catch((err) => fail(err?.message ?? String(err)));
