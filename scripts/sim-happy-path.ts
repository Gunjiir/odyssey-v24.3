import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { loadEnv, requireBaseUrl } from "./_env.js";

function fail(message: string) {
  console.error(`sim-happy-path failed: ${message}`);
  process.exit(1);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(ms: number) {
  return AbortSignal.timeout(ms);
}

async function stopChild(child: ReturnType<typeof spawn> | null, timeoutMs = 5000) {
  if (!child) return;
  if (child.exitCode !== null) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  child.kill("SIGTERM");
  try {
    await Promise.race([once(child, "exit"), sleep(timeoutMs)]);
  } catch {
    // ignore; cleanup best-effort
  }
  if (child.exitCode === null) {
    child.kill("SIGKILL");
  }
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
  fail("NODE_ENV=production is not allowed for sim-happy-path");
}

process.env.ODYSSEY_SIM_MODE = process.env.ODYSSEY_SIM_MODE ?? "true";
process.env.AI_SIM_MODE = process.env.AI_SIM_MODE ?? "true";
process.env.ODYSSEY_SIM_SKIP_PRINT = process.env.ODYSSEY_SIM_SKIP_PRINT ?? "true";
process.env.ODYSSEY_SIM_SKIP_EMAIL = process.env.ODYSSEY_SIM_SKIP_EMAIL ?? "true";
process.env.CLAIM_SESSION_SECRET =
  process.env.CLAIM_SESSION_SECRET ?? "dev-claim-session-secret";

if (!process.env.DATABASE_URL) fail("DATABASE_URL is required");
if (!process.env.REDIS_URL) fail("REDIS_URL is required");

const { prisma } = await import("../src/infra/prisma.js");
const { createOrder, markOrderPaid } = await import("../src/orchestration/services/orders.js");
const { buildClosedBookExample } = await import("../src/domain/contracts/closedForm.v1.js");
const { issueForOrder } = await import("../src/services/claimTokenService.js");
const baseUrl = requireBaseUrl();

async function main() {
  let worker: ReturnType<typeof spawn> | null = null;
  try {
    const session = await prisma.onboardingSession.create({
      data: { consentAt: new Date(), consentVersion: "v1" }
    });

    const base = buildClosedBookExample();
    const envelope = { schemaVersion: 1, productType: "BOOK", form: base };
    const created = await createOrder(session.id, envelope, "BOOK");
    await markOrderPaid(created.id);

    worker = spawn(
      process.execPath,
      ["--env-file", ".env", "--import", "tsx", "src/orchestration/worker/index.ts"],
      {
        stdio: "ignore",
        env: { ...process.env, ODYSSEY_SIM_MODE: "true", AI_SIM_MODE: "true" }
      }
    );

    const timeoutMs = 10 * 60 * 1000;
    const startedAt = Date.now();
    let orderRow = await prisma.order.findUnique({ where: { id: created.id } });
    while (orderRow && orderRow.status !== "DONE") {
      if (orderRow.status === "ERROR") {
        throw new Error("order failed in SIM mode");
      }
      if (Date.now() - startedAt > timeoutMs) {
        throw new Error("timeout waiting for order completion");
      }
      await sleep(3000);
      orderRow = await prisma.order.findUnique({ where: { id: created.id } });
    }
    if (!orderRow) throw new Error("order missing");

    const { token } = await issueForOrder(orderRow.id);

    const claimRes = await fetch(`${baseUrl}/api/claim/session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
      signal: withTimeout(15_000)
    });
    if (!claimRes.ok) throw new Error(`claim session failed: ${claimRes.status}`);
    const cookie = extractCookie(claimRes.headers.get("set-cookie"));
    if (!cookie) throw new Error("claim session cookie missing");

    const dashRes = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { cookie },
      signal: withTimeout(15_000)
    });
    if (!dashRes.ok) throw new Error(`dashboard failed: ${dashRes.status}`);
    const dashBody = (await dashRes.json()) as any;
    const order = (dashBody.orders ?? [])[0];
    if (!order) throw new Error("dashboard missing order");
    const downloads = order.download ?? {};
    const links = [downloads.book, downloads.workbook, downloads.corrections].filter(Boolean);
    if (!links.length) throw new Error("dashboard download links missing");
    if (links.some((link: string) => link.includes("http"))) {
      throw new Error("dashboard returned public URL");
    }

    for (const link of links) {
      const res = await fetch(`${baseUrl}${link}`, {
        headers: { cookie },
        signal: withTimeout(20_000)
      });
      if (res.status !== 200 && res.status !== 302) {
        throw new Error(`download failed: ${res.status}`);
      }
    }

    console.log(
      JSON.stringify({
        ok: true,
        orderNumber: order.orderNumber ?? null,
        downloads: links.length
      })
    );
  } finally {
    await stopChild(worker);
  }
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    fail(err?.message ?? String(err));
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
