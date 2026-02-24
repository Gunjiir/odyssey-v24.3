import { env } from "../src/infra/env.js";
import { buildClosedBookExample } from "../src/domain/contracts/closedForm.v1.js";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

type Json = Record<string, unknown>;

const devHeaders = env.ODYSSEY_DEV_SECRET
  ? { "x-odyssey-dev-secret": env.ODYSSEY_DEV_SECRET }
  : null;

async function postJson(url: string, body: Json, headers?: Record<string, string>) {
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(headers ?? {})
    },
    body: JSON.stringify(body)
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json, text, headers: res.headers };
}

async function getJson(url: string, headers?: Record<string, string>) {
  const res = await fetch(url, { headers });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json, text, headers: res.headers };
}

function extractCookie(setCookie: string | null): string | null {
  if (!setCookie) return null;
  const first = setCookie.split(",")[0];
  const cookie = first.split(";")[0];
  return cookie || null;
}

async function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function downloadPdf(params: {
  base: string;
  orderId: string;
  kind: "book" | "workbook" | "corrections" | "pack";
  cookie: string;
  targetDir: string;
}) {
  const { base, orderId, kind, cookie, targetDir } = params;
  const res = await fetch(`${base}/api/me/orders/${orderId}/download/${kind}`, {
    headers: { Cookie: cookie }
  });
  if (!res.ok) {
    throw new Error(`download_failed:${kind}:${res.status}`);
  }
  const contentType = res.headers.get("content-type") ?? "";
  let buffer: Buffer;
  if (contentType.includes("application/json")) {
    const payload = (await res.json()) as { signedUrl?: string };
    if (!payload?.signedUrl) {
      throw new Error(`download_signed_url_missing:${kind}`);
    }
    const signed = await fetch(payload.signedUrl);
    if (!signed.ok) {
      throw new Error(`signed_download_failed:${kind}:${signed.status}`);
    }
    buffer = Buffer.from(await signed.arrayBuffer());
  } else {
    buffer = Buffer.from(await res.arrayBuffer());
  }
  if (buffer.length < 1000) {
    throw new Error(`download_buffer_too_small:${kind}`);
  }
  const filename = `odyssey-${orderId}-${kind}.pdf`;
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, filename), buffer);
}

async function run() {
  const base = env.APP_BASE_URL ?? `http://localhost:${env.PORT}`;
  const started = Date.now();
  if (!devHeaders) {
    throw new Error("ODYSSEY_DEV_SECRET is required for dev endpoints");
  }

  const start = await postJson(`${base}/api/onboarding/start`, {});
  if (!start.ok || !start.json?.sessionId) {
    throw new Error(`onboarding_start_failed:${start.status}`);
  }
  const sessionId = String(start.json.sessionId);

  const consent = await postJson(`${base}/api/consent`, {
    schemaVersion: 1,
    sessionId,
    consented: true,
    consentVersion: env.CONSENT_VERSION ?? "v1"
  });
  if (!consent.ok) {
    throw new Error(`consent_failed:${consent.status}`);
  }

  const form = buildClosedBookExample();
  const parentOptions = {
    schemaVersion: 1,
    productType: "PACK",
    form
  };

  const orderRes = await postJson(`${base}/api/orders`, {
    onboarding_session_id: sessionId,
    parent_options: parentOptions,
    productType: "PACK"
  });
  if (!orderRes.ok || !orderRes.json?.orderId) {
    throw new Error(`order_create_failed:${orderRes.status}`);
  }
  const orderId = String(orderRes.json.orderId);
  const claimToken = String(orderRes.json.claimToken ?? "");

  const paid = await postJson(`${base}/api/dev/orders/${orderId}/mark-paid`, {}, devHeaders);
  if (!paid.ok) {
    throw new Error(`mark_paid_failed:${paid.status}`);
  }

  let state = "processing";
  const timeoutMs = 2 * 60 * 1000;
  while (Date.now() - started < timeoutMs) {
    const status = await getJson(`${base}/api/orders/${orderId}/status`);
    if (status.ok && status.json?.state) {
      state = String(status.json.state);
      if (state === "ready") break;
    }
    await wait(2000);
  }
  if (state !== "ready") {
    throw new Error("worker_timeout");
  }

  const orderInfo = await getJson(`${base}/api/orders/${orderId}`);
  let dashboardUrl: string | null = null;
  if (orderInfo.ok && orderInfo.json?.links?.dashboardUrl) {
    dashboardUrl = String(orderInfo.json.links.dashboardUrl);
  } else {
    const devDash = await getJson(`${base}/api/dev/dashboard/${orderId}`, devHeaders);
    if (devDash.ok && devDash.json?.dashboardUrl) {
      dashboardUrl = String(devDash.json.dashboardUrl);
    }
  }
  if (!dashboardUrl) {
    throw new Error("dashboard_url_missing");
  }
  const token = dashboardUrl.split("/").pop() ?? "";
  const dash = await getJson(`${base}/api/dashboard/${token}`);
  if (!dash.ok) {
    throw new Error(`dashboard_failed:${dash.status}`);
  }

  const email = `sim+${Date.now()}@example.com`;
  const authStart = await postJson(`${base}/api/auth/start`, { email });
  if (!authStart.ok || !authStart.json?.devToken) {
    throw new Error(`auth_start_failed:${authStart.status}`);
  }
  const authVerify = await postJson(`${base}/api/auth/verify`, {
    token: authStart.json.devToken
  });
  if (!authVerify.ok) {
    throw new Error(`auth_verify_failed:${authVerify.status}`);
  }
  const cookie = extractCookie(authVerify.headers.get("set-cookie"));
  if (!cookie) {
    throw new Error("session_cookie_missing");
  }

  if (claimToken) {
    const claim = await postJson(`${base}/api/claim/${claimToken}`, {}, { Cookie: cookie });
    if (!claim.ok && claim.status !== 409) {
      throw new Error(`claim_failed:${claim.status}`);
    }
  }

  const artifacts = await getJson(`${base}/api/me/orders/${orderId}/artifacts`, {
    Cookie: cookie
  });
  if (!artifacts.ok) {
    throw new Error(`artifacts_failed:${artifacts.status}`);
  }

  const targetDir = path.join(os.tmpdir(), "odyssey-sim", orderId);
  await downloadPdf({ base, orderId, kind: "book", cookie, targetDir });
  await downloadPdf({ base, orderId, kind: "workbook", cookie, targetDir });
  await downloadPdf({ base, orderId, kind: "corrections", cookie, targetDir });

  console.log("[OK] Order created");
  console.log("[OK] Marked paid (simulated)");
  console.log("[OK] Worker completed");
  console.log("[OK] PDFs generated");
  console.log("[OK] Downloads OK");
}

run().catch((err) => {
  console.error("Simulation failed");
  console.error(err?.message ?? err);
  process.exit(1);
});
