import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { buildDashboardUrl } from "../../orchestration/services/dashboard.js";
import { checkRateLimit } from "../../infra/rateLimit.js";
import { env } from "../../infra/env.js";
import { createGenerationRun } from "../../orchestration/runs.js";
import { enqueueTextGenerationJob } from "../../orchestration/queues/textJobs.js";
import { closedBookFormSchemaV1, closedWorkbookFormSchemaV1 } from "../../domain/contracts/closedForm.v1.js";
import { normalizeSeasonId } from "../../domain/catalogs/season.js";
import { getPrintSteps } from "../../domain/print/printSteps.js";
import { verify as verifyClaimToken } from "../../services/claimTokenService.js";
import { assignOrderNumber } from "../../services/orderNumberService.js";
import { buildClaimUrl, ensureClaimToken } from "../../orchestration/services/claim.js";
import { verifyRedirectToken } from "../../services/redirectTokenService.js";
import { getSessionUser } from "../auth/session.js";

type DashboardRun = {
  id: string;
  runIndex: number;
  status: string;
  seasonId: string | null;
  createdAt: Date;
  outputsJson?: Record<string, any> | null;
  inputFormJson?: Record<string, any> | null;
  identityJson?: Record<string, any> | null;
};

function maskName(name?: string | null) {
  if (!name) return null;
  if (name.length <= 2) return `${name[0]}*`;
  return `${name.slice(0, 2)}***`;
}

function normalizeEnvelope(raw: unknown, productType: "BOOK" | "WORKBOOK" | "PACK") {
  if (
    raw &&
    typeof raw === "object" &&
    (raw as any).schemaVersion === 1 &&
    (raw as any).form
  ) {
    return raw as Record<string, unknown>;
  }
  return {
    schemaVersion: 1,
    productType,
    form: (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  };
}

function extractFormFromEnvelope(envelope: Record<string, unknown>) {
  return envelope.form && typeof envelope.form === "object" ? envelope.form : {};
}

function safeSummaryFromForm(form: Record<string, any>, productType: "BOOK" | "WORKBOOK" | "PACK") {
  const childName = typeof form.childName === "string" ? form.childName : null;
  const passions = Array.isArray(form.passions) ? form.passions : [];
  return {
    childName: maskName(childName),
    childAge: form.childAge ?? null,
    universe: form.universe ?? null,
    narrativeArchetype: form.narrativeArchetype ?? null,
    passions,
    visualStyleId: form.visualStyleId ?? null,
    languages: form.languages ?? null,
    seasonId: form.season?.seasonId ?? "NONE",
    productType,
    answerSheetMode: form.workbook?.answerSheetMode ?? null
  };
}

function safeRefugeThreadFromMetadata(metadata: unknown): { displayName: string; refugePhrase: string } | null {
  if (!metadata || typeof metadata !== "object") return null;
  const narrativeAnchors = (metadata as any).narrativeAnchors;
  const parent = (metadata as any).parent;
  const source =
    narrativeAnchors && typeof narrativeAnchors === "object"
      ? narrativeAnchors
      : parent && typeof parent === "object"
      ? parent
      : null;
  if (!source) return null;
  const displayName =
    typeof (source as any).parentName === "string"
      ? (source as any).parentName.trim()
      : typeof (source as any).parentDisplayName === "string"
      ? (source as any).parentDisplayName.trim()
      : typeof (source as any).displayName === "string"
      ? (source as any).displayName.trim()
      : "";
  const refugePhrase =
    typeof (source as any).refugePhrase === "string"
      ? (source as any).refugePhrase.trim()
      : "";
  if (!displayName || !refugePhrase) return null;
  return { displayName, refugePhrase };
}


function childFirstNameFromForm(form: Record<string, any>) {
  const name = typeof form.childName === "string" ? form.childName.trim() : "";
  return name.length ? name : null;
}

function buildProgressTimeline(order: { progressSteps?: any; status?: string; printIncluded?: boolean }) {
  const steps = order.progressSteps ?? {};
  const mapStatus = (value: any) => {
    if (value === "done") return "done";
    if (value === "running") return "running";
    if (value === "skipped") return "skipped";
    return "pending";
  };
  return [
    { key: "text", label: "Écriture", status: mapStatus(steps.text) },
    { key: "images", label: "Illustrations", status: mapStatus(steps.images) },
    { key: "layout", label: "Mise en page", status: mapStatus(steps.layout) },
    { key: "print", label: "Impression", status: order.printIncluded ? mapStatus(steps.print) : "skipped" }
  ];
}

function buildDashboardPayload(order: any, token: string | null) {
  const runs = (order.runs ?? []) as any[];
  const safeRuns: DashboardRun[] = runs.map((run) => ({
    id: run.id,
    runIndex: run.runIndex,
    status: run.status,
    seasonId: run.seasonId ?? null,
    createdAt: run.createdAt,
    outputsJson: run.outputsJson ?? null,
    inputFormJson: run.inputFormJson ?? null,
    identityJson: run.identityJson ?? null
  }));
  const latestRun = safeRuns[0] ?? null;
  const rawInput = latestRun?.inputFormJson ?? order.parentOptions ?? {};
  const envelope = normalizeEnvelope(rawInput, order.productType);
  const form = extractFormFromEnvelope(envelope);

  const parsedForm =
    order.productType === "WORKBOOK"
      ? closedWorkbookFormSchemaV1.safeParse(form)
      : closedBookFormSchemaV1.safeParse(form);
  const safeSummary = parsedForm.success
    ? safeSummaryFromForm(parsedForm.data as Record<string, any>, order.productType)
    : safeSummaryFromForm(form as Record<string, any>, order.productType);
  const refugeThread = safeRefugeThreadFromMetadata(order.metadata);

  const latestOutputs = (latestRun?.outputsJson as Record<string, any> | null) ?? null;
  const links = (order.links as Record<string, any>) ?? {};
  const assets = (order.assetsJson ?? {}) as Record<string, any>;

  const dashboardUrl = token ? buildDashboardUrl(token) : null;
  const downloads = {
    bookAvailable: Boolean(assets.bookPdfKey),
    workbookAvailable: Boolean(assets.workbookPdfKey),
    correctionsAvailable: Boolean(order.workbookCorrectionsJson) || Boolean(links.workbookCorrectionsPdf),
    packAvailable: Boolean(assets.packPdfKey),
    dashboardUrl,
    qrUrl: order.qrUrl ?? null,
    correctionsStartPage: latestOutputs?.correctionsStartPage ?? links.correctionsStartPage ?? null,
    answerSheetMode: latestOutputs?.answerSheetMode ?? links.answerSheetMode ?? null
  };

  const orderNumber = (order as any).orderNumber ?? null;
  const pdfLinks = {
    book: {
      url: `/api/download/${orderNumber ?? "order"}/book`,
      available: Boolean(assets.bookPdfKey)
    },
    workbook: {
      url: `/api/download/${orderNumber ?? "order"}/workbook`,
      available: Boolean(assets.workbookPdfKey)
    },
    corrections: {
      url: `/api/download/${orderNumber ?? "order"}/corrections`,
      available: Boolean(order.workbookCorrectionsJson) || Boolean(links.workbookCorrectionsPdf)
    },
    pack: {
      url: `/api/download/${orderNumber ?? "order"}/pack`,
      available: Boolean(assets.packPdfKey)
    }
  };

  return {
    token,
    dashboardUrl,
    orderNumber,
    productType: order.productType,
    status: order.status,
    printStatus: order.printStatus,
    trackingUrl: order.printOrder?.trackingUrl ?? null,
    printSteps: order.printIncluded
      ? getPrintSteps(order.printStatus, Boolean(downloads.bookAvailable || downloads.workbookAvailable))
      : [],
    latestRun,
    runs: safeRuns,
    downloads,
    safeSummary,
    refugeThread,
    child: { firstName: childFirstNameFromForm(form) },
    timeline: buildProgressTimeline(order),
    pdfLinks,
    qrCodeUrl: order.qrUrl ?? null,
    correctionsStartPage: downloads.correctionsStartPage ?? null,
    answerSheetMode: downloads.answerSheetMode ?? null
  };
}

async function getDashboardData(tokenOrOrderId: string) {
  let link = await prisma.dashboardLink.findUnique({
    where: { token: tokenOrOrderId },
    include: {
      order: {
        include: {
          runs: { orderBy: { runIndex: "desc" } },
          printOrder: true
        }
      }
    }
  });
  if (!link) {
    const order = await prisma.order.findFirst({
      where: { dashboardToken: tokenOrOrderId },
      include: { runs: { orderBy: { runIndex: "desc" } }, printOrder: true }
    });
    if (!order) return null;
    link = await prisma.dashboardLink.create({
      data: { orderId: order.id, token: tokenOrOrderId },
      include: { order: { include: { runs: { orderBy: { runIndex: "desc" } }, printOrder: true } } }
    });
  }

  const order = link.order;
  if (!(order as any).orderNumber) {
    await assignOrderNumber(order.id);
  }
  const tokenValue = link.token ?? order.dashboardToken ?? null;
  return buildDashboardPayload(order, tokenValue);
}

async function getDashboardDataForOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { runs: { orderBy: { runIndex: "desc" } }, printOrder: true }
  });
  if (!order) return null;
  if (!(order as any).orderNumber) {
    await assignOrderNumber(order.id);
  }
  return buildDashboardPayload(order, null);
}

function renderHtml(data: NonNullable<Awaited<ReturnType<typeof getDashboardData>>>) {
  const { safeSummary, runs, downloads, status, productType, orderNumber, refugeThread } = data;
  const runRows = runs
    .map(
      (run) => `<tr>
        <td>${run.runIndex}</td>
        <td>${run.status}</td>
        <td>${run.seasonId ?? "NONE"}</td>
        <td>${new Date(run.createdAt).toLocaleString()}</td>
      </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Tableau de bord parent</title>
    <style>
      body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; margin: 24px; color: #111; background:#fafafa; }
      .card { max-width: 900px; margin: 0 auto 16px; border: 1px solid #eee; border-radius: 12px; padding: 20px; background:#fff; }
      h1 { font-size: 22px; margin: 0 0 8px; }
      h2 { font-size: 16px; margin: 16px 0 8px; }
      p { margin: 6px 0; }
      .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #eef; }
      table { width: 100%; border-collapse: collapse; font-size: 13px; }
      th, td { border-bottom: 1px solid #eee; padding: 6px 4px; text-align: left; }
      a { color: #2563eb; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>Tableau de bord parent</h1>
      ${orderNumber ? `<p>Commande: ${orderNumber}</p>` : ""}
      <p>Status: <span class="badge">${status}</span></p>
      <p>Impression: <span class="badge">${data.printStatus ?? "NOT_REQUESTED"}</span></p>
      <p>Produit: ${productType}</p>
      <p>Enfant: ${safeSummary.childName ?? "—"}</p>
      <p>Univers: ${safeSummary.universe ?? "—"} | Style: ${safeSummary.visualStyleId ?? "—"}</p>
      <p>Langues: ${safeSummary.languages?.primary ?? "—"} / ${safeSummary.languages?.secondary ?? "-"}</p>
      <p>Saison: ${safeSummary.seasonId ?? "NONE"}</p>
      ${refugeThread ? `<p>Fil refuge: ${refugeThread.displayName} : « ${refugeThread.refugePhrase} »</p>` : ""}
    </div>
    <div class="card">
      <h2>Téléchargements</h2>
      ${downloads.bookAvailable ? `<p>Livre PDF disponible dans votre compte</p>` : ""}
      ${downloads.workbookAvailable ? `<p>Cahier PDF disponible dans votre compte</p>` : ""}
      ${downloads.correctionsAvailable ? `<p>Corrections disponibles dans votre compte</p>` : ""}
      ${downloads.packAvailable ? `<p>Pack PDF disponible dans votre compte</p>` : ""}
      ${data.trackingUrl ? `<p><a href="${data.trackingUrl}">Suivi impression</a></p>` : ""}
    </div>
    <div class="card">
      <h2>Historique des générations</h2>
      <table>
        <thead><tr><th>#</th><th>Status</th><th>Saison</th><th>Date</th></tr></thead>
        <tbody>${runRows || "<tr><td colspan='4'>Aucun run</td></tr>"}</tbody>
      </table>
    </div>
  </body>
</html>`;
}

export async function dashboardRoutes(app: FastifyInstance) {
  app.get("/api/dashboard/:token", async (req, reply) => {
    const token = (req.params as { token: string }).token;
    const rate = await checkRateLimit({
      key: `dashboard:${token}`,
      limit: env.RATE_LIMIT_ORDERS_PER_MIN ?? 60,
      windowSec: 60
    });
    if (!rate.ok) {
      reply.code(429).send({ error: "Too many requests" });
      return;
    }
    try {
      let data = await getDashboardData(token);
      if (!data) {
        const claim = await verifyClaimToken(token);
        if (claim) {
          data = await getDashboardDataForOrder(claim.orderId);
        }
      }
      if (!data) {
        reply.code(404).send({ error: "Dashboard not found" });
        return;
      }
      return data;
    } catch {
      reply.code(503).send({ error: "Dashboard unavailable" });
    }
  });

  app.post("/api/dashboard/:token/rerun", async (req, reply) => {
    const token = (req.params as { token: string }).token;
    const body = (req.body ?? {}) as {
      mode?: "same" | "season";
      seasonId?: string;
      includeCorrections?: boolean;
    };
    if (body.mode !== "same" && body.mode !== "season") {
      reply.code(400).send({ error: "mode must be same or season" });
      return;
    }
    const link = await prisma.dashboardLink.findUnique({
      where: { token },
      include: { order: true }
    });
    if (!link) {
      reply.code(404).send({ error: "Dashboard not found" });
      return;
    }
    const order = link.order;
    const latestRun = await prisma.generationRun.findFirst({
      where: { orderId: order.id },
      orderBy: { runIndex: "desc" }
    });
    const rawInput = latestRun?.inputFormJson ?? order.parentOptions ?? {};
    const envelope = normalizeEnvelope(rawInput, order.productType);
    const form = extractFormFromEnvelope(envelope);
    let seasonId = normalizeSeasonId(latestRun?.seasonId ?? (form as any)?.season?.seasonId ?? null);

    if (body.mode === "season") {
      seasonId = normalizeSeasonId(body.seasonId ?? "NONE") ?? "NONE";
      (envelope.form as any) = {
        ...(form as any),
        season: { seasonId }
      };
    }

    const identityJson =
      (latestRun?.identityJson as Record<string, unknown> | null) ??
      ((envelope.form as any)?.identity ?? null);

    const run = await createGenerationRun({
      orderId: order.id,
      productType: order.productType,
      inputFormJson: envelope,
      identityJson,
      seasonId
    });

    await enqueueTextGenerationJob({
      orderId: order.id,
      sessionId: order.onboardingSessionId,
      runId: run.runId,
      includeCorrections: body.includeCorrections,
      stage: "text"
    });

    await prisma.order.update({
      where: { id: order.id },
      data: { status: "QUEUED", errorCode: null, errorMessage: null }
    });

    reply.send({ runId: run.runId, runIndex: run.runIndex, status: "QUEUED" });
  });

  app.post("/api/dashboard/:token/rerun-corrections", async (req, reply) => {
    const token = (req.params as { token: string }).token;
    const link = await prisma.dashboardLink.findUnique({
      where: { token },
      include: { order: true }
    });
    if (!link) {
      reply.code(404).send({ error: "Dashboard not found" });
      return;
    }
    const order = link.order;
    if (order.productType !== "WORKBOOK") {
      reply.code(400).send({ error: "Corrections only available for workbook" });
      return;
    }

    const latestRun = await prisma.generationRun.findFirst({
      where: { orderId: order.id },
      orderBy: { runIndex: "desc" }
    });
    const rawInput = latestRun?.inputFormJson ?? order.parentOptions ?? {};
    const envelope = normalizeEnvelope(rawInput, order.productType);
    const form = extractFormFromEnvelope(envelope);
    const seasonId = normalizeSeasonId(
      latestRun?.seasonId ?? (form as any)?.season?.seasonId ?? null
    );
    const identityJson =
      (latestRun?.identityJson as Record<string, unknown> | null) ??
      ((envelope.form as any)?.identity ?? null);

    const run = await createGenerationRun({
      orderId: order.id,
      productType: order.productType,
      inputFormJson: envelope,
      identityJson,
      seasonId
    });

    await enqueueTextGenerationJob({
      orderId: order.id,
      sessionId: order.onboardingSessionId,
      runId: run.runId,
      includeCorrections: true,
      stage: "text"
    });

    await prisma.order.update({
      where: { id: order.id },
      data: { status: "QUEUED", errorCode: null, errorMessage: null }
    });

    reply.send({ runId: run.runId, runIndex: run.runIndex, status: "QUEUED" });
  });

  app.get("/d/:token", async (req, reply) => {
    const token = (req.params as { token: string }).token;
    try {
      const data = await getDashboardData(token);
      if (!data) {
        reply.code(404).type("text/html").send("<h1>Dashboard not found</h1>");
        return;
      }
      const html = renderHtml(data);
      reply.type("text/html").send(html);
    } catch {
      reply.code(503).type("text/html").send("<h1>Dashboard unavailable</h1>");
    }
  });

  app.get("/r/:token", async (req, reply) => {
    const token = (req.params as { token: string }).token;
    const verified = verifyRedirectToken(token);
    if (!verified) {
      reply.code(400).type("text/html").send("<h1>Lien invalide</h1>");
      return;
    }
    const order = await prisma.order.findUnique({
      where: { id: verified.orderId },
      select: { id: true, orderNumber: true }
    });
    if (!order) {
      reply.code(404).type("text/html").send("<h1>Lien introuvable</h1>");
      return;
    }
    const currentUser = await getSessionUser(req);
    const base = (env.PUBLIC_BASE_URL ?? env.APP_BASE_URL ?? `http://localhost:${env.PORT}`).replace(
      /\/$/,
      ""
    );
    if (currentUser) {
      const destination = order.orderNumber ?? order.id;
      reply.redirect(`${base}/dashboard/orders/${encodeURIComponent(destination)}`);
      return;
    }
    const claimToken = await ensureClaimToken(order.id);
    reply.redirect(buildClaimUrl(claimToken));
  });
}
