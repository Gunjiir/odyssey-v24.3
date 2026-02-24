import { FastifyInstance } from "fastify";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { prisma } from "../../infra/prisma.js";
import { getSessionUser } from "../auth/session.js";
import { assertUserOwnsOrder } from "../../services/ownership.js";
import { findOrderByNumber } from "../../services/orderLookup.js";
import { checkRateLimitTokenBucket } from "../../infra/rateLimit.js";
import { env } from "../../infra/env.js";
import { createStorageProvider } from "../../providers/storage.js";
import { getClaimContext } from "../../services/claimAccess.js";
import { incCounter } from "../../infra/observability.js";
import { getClientIp } from "../../utils/request.js";
import { getSignedDownloadUrl as presignDownloadUrl } from "../../services/r2Presign.js";
import { logInfo } from "../../observability/logger.js";

const DOWNLOAD_LIMIT_PER_MIN = 30;
const ARTIFACT_KINDS = ["book", "workbook", "corrections"] as const;

function createDefaultStorageProvider() {
  const base = env.STORAGE_PUBLIC_BASE_URL || env.APP_BASE_URL || `http://localhost:${env.PORT}`;
  return createStorageProvider({
    provider: env.STORAGE_PROVIDER,
    localDir: env.STORAGE_LOCAL_DIR,
    publicBaseUrl: env.STORAGE_PROVIDER === "s3" ? env.S3_PUBLIC_BASE_URL ?? base : base,
    s3:
      env.STORAGE_PROVIDER === "s3"
        ? {
            endpoint: env.S3_ENDPOINT ?? "",
            region: env.S3_REGION ?? "",
            bucket: env.S3_BUCKET ?? "",
            accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
            secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
            forcePathStyle: env.S3_FORCE_PATH_STYLE
          }
        : undefined
  });
}

function resolvePdfKey(order: any, kind: string) {
  const assets = (order.assetsJson ?? {}) as Record<string, any>;
  if (kind === "book") return assets.bookPdfKey ?? null;
  if (kind === "activity" || kind === "workbook") return assets.workbookPdfKey ?? null;
  if (kind === "pack") return assets.packPdfKey ?? null;
  return null;
}

function getDashboardToken(req: any) {
  const header =
    req.headers?.["x-dashboard-token"] ??
    req.headers?.["X-Dashboard-Token"] ??
    req.headers?.["x-dashboard-token".toLowerCase()];
  const query = (req.query as any)?.token;
  if (typeof header === "string") return header;
  if (typeof query === "string") return query;
  return null;
}

async function hasDashboardAccess(order: any, token: string | null) {
  if (!token) return false;
  if (order.dashboardToken === token) return true;
  const link = await prisma.dashboardLink.findUnique({ where: { token } });
  return link?.orderId === order.id;
}

async function getAccessDecision(req: any, order: any, dashboardToken: string | null) {
  const user = await getSessionUser(req);
  if (user) {
    const owns = order.userId === user.id;
    const emailMatch =
      order.payerEmail &&
      user.email &&
      order.payerEmail.toLowerCase() === user.email.toLowerCase();
    return { allowed: owns || emailMatch, hasAuth: true };
  }
  const claim = await getClaimContext(req);
  if (claim) {
    return { allowed: claim.orderId === order.id, hasAuth: true };
  }
  const dashboardAccess = await hasDashboardAccess(order, dashboardToken);
  if (dashboardAccess) {
    return { allowed: true, hasAuth: true };
  }
  return { allowed: false, hasAuth: false };
}

function logDownload(orderNumber: string, kind: string, status: string, requestId?: string) {
  logInfo("download", { orderNumber, kind, status }, requestId);
}

async function handlePdfDownload(params: {
  order: any;
  kind: string;
  reply: any;
  rateKey: string;
  requestId?: string;
}) {
  const { order, kind, reply, rateKey, requestId } = params;
  const orderId = order.id as string;
  const orderNumber = order.orderNumber ?? "order";
  try {
    if (!env.EMAIL_SOLO_MODE) {
      const rate = await checkRateLimitTokenBucket({
        key: rateKey,
        limit: env.RATE_LIMIT_DOWNLOADS_PER_MIN ?? DOWNLOAD_LIMIT_PER_MIN,
        windowSec: 60
      });
      if (!rate.ok) {
        incCounter("download_error", { kind, status: 429 });
        incCounter("download_4xx", { kind, status: 429 });
        logDownload(orderNumber, kind, "rate_limited", requestId);
        reply.code(429).send({ error: "Too many requests" });
        return;
      }
    }
    let storageKey = resolvePdfKey(order, kind);
    if (kind === "corrections") {
      const artifact = await prisma.artifact.findFirst({
        where: { orderId, type: "PDF_CORRECTIONS" },
        orderBy: { createdAt: "desc" }
      });
      storageKey = artifact?.storageKey ?? null;
    }
    if (!storageKey) {
      if (env.NODE_ENV !== "production") {
        const dummyPath = path.resolve(process.cwd(), "public", "dev", "dummy.pdf");
        if (existsSync(dummyPath)) {
          const buffer = await readFile(dummyPath);
          reply.header("Content-Type", "application/pdf");
          reply.header("Content-Disposition", `attachment; filename="odyssey-dev.pdf"`);
          logDownload(orderNumber, kind, "dev_dummy", requestId);
          reply.send(buffer);
          return;
        }
      }
      incCounter("download_error", { kind, status: 404 });
      incCounter("download_4xx", { kind, status: 404 });
      logDownload(orderNumber, kind, "not_found", requestId);
      reply.code(404).send({ error: "Artifact not available" });
      return;
    }
    const storage = createDefaultStorageProvider();
    const filename =
      kind === "book"
        ? `odyssey-${orderNumber}-book.pdf`
        : kind === "activity" || kind === "workbook"
        ? `odyssey-${orderNumber}-workbook.pdf`
        : kind === "corrections"
        ? `odyssey-${orderNumber}-corrections.pdf`
        : `odyssey-${orderNumber}-pack.pdf`;
    if (env.USE_SIGNED_URLS) {
      const ttl = Math.min(900, Math.max(300, env.SIGNED_URL_TTL_SECONDS ?? 900));
      let signedUrl =
        env.STORAGE_PROVIDER === "s3"
          ? await presignDownloadUrl({
              key: storageKey,
              expiresSeconds: ttl,
              filename,
              contentType: "application/pdf"
            })
          : null;
      if (!signedUrl && storage.getSignedDownloadUrl) {
        signedUrl = await storage.getSignedDownloadUrl(storageKey, ttl, {
          filename,
          contentType: "application/pdf"
        });
      }
      if (!signedUrl) {
        incCounter("download_error", { kind, status: 404 });
        incCounter("download_4xx", { kind, status: 404 });
        logDownload(orderNumber, kind, "not_found", requestId);
        reply.code(404).send({ error: "Artifact not available" });
        return;
      }
      incCounter("download_redirect", { kind });
      logDownload(orderNumber, kind, "redirect", requestId);
      reply.header("Cache-Control", "private, max-age=0, no-store");
      reply.redirect(302, signedUrl);
      return;
    }
    const buffer = await storage.getObjectBuffer(storageKey);
    incCounter("download_stream", { kind });
    logDownload(orderNumber, kind, "stream", requestId);
    reply.header("Cache-Control", "private, max-age=0, no-store");
    reply.header("Content-Type", "application/pdf");
    reply.header("Content-Disposition", `attachment; filename="${filename}"`);
    reply.send(buffer);
  } catch (err) {
    incCounter("download_5xx", { kind });
    logDownload(orderNumber, kind, "error", requestId);
    throw err;
  }
}

export async function artifactRoutes(app: FastifyInstance) {
  app.get("/api/me/orders/:orderNumber/artifacts", async (req, reply) => {
    const user = await getSessionUser(req);
    if (!user) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const orderNumber = (req.params as { orderNumber: string }).orderNumber;
    const order = await assertUserOwnsOrder(user.id, orderNumber);
    const corrections = await prisma.artifact.findFirst({
      where: { orderId: order.id, type: "PDF_CORRECTIONS" },
      orderBy: { createdAt: "desc" }
    });
    reply.send({
      bookPdf: { available: Boolean(resolvePdfKey(order, "book")) },
      activityPdf: { available: Boolean(resolvePdfKey(order, "activity")) },
      workbookPdf: { available: Boolean(resolvePdfKey(order, "workbook")) },
      correctionsPdf: { available: Boolean(corrections?.storageKey) },
      packPdf: { available: Boolean(resolvePdfKey(order, "pack")) },
      print: { status: order.printStatus ?? null }
    });
  });

  app.get("/api/me/orders/:orderNumber/artifacts/:kind/download", async (req, reply) => {
    const user = await getSessionUser(req);
    if (!user) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const { orderNumber, kind } = req.params as { orderNumber: string; kind: string };
    const order = await assertUserOwnsOrder(user.id, orderNumber);
    const ip = getClientIp(req);
    const rateKey = `download:${order.orderNumber ?? order.id}:${ip}`;
    await handlePdfDownload({ order, kind, reply, rateKey, requestId: req.id });
  });

  app.get("/api/me/orders/:orderNumber/download/:kind", async (req, reply) => {
    const user = await getSessionUser(req);
    if (!user) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const { orderNumber, kind } = req.params as { orderNumber: string; kind: string };
    const order = await assertUserOwnsOrder(user.id, orderNumber);
    const ip = getClientIp(req);
    const rateKey = `download:${order.orderNumber ?? order.id}:${ip}`;
    await handlePdfDownload({ order, kind, reply, rateKey, requestId: req.id });
  });

  app.get("/api/download/:orderId/:kind", async (req, reply) => {
    const { orderId: orderNumber, kind } = req.params as { orderId: string; kind: string };
    if (!ARTIFACT_KINDS.includes(kind as (typeof ARTIFACT_KINDS)[number])) {
      reply.code(400).send({ error: "Invalid artifact type" });
      return;
    }
    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const dashboardToken = getDashboardToken(req);
    const access = await getAccessDecision(req, order, dashboardToken);
    if (!access.hasAuth) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    if (!access.allowed) {
      logDownload(order.orderNumber ?? "order", kind, "forbidden", req.id);
      reply.code(403).send({ error: "Not authorized" });
      return;
    }
    const ip = getClientIp(req);
    const rateKey = `download:${order.orderNumber ?? order.id}:${ip}`;
    await handlePdfDownload({ order, kind, reply, rateKey, requestId: req.id });
  });

  app.get("/api/me/orders/:orderNumber/artifacts/:kind/signed-url", async (req, reply) => {
    const user = await getSessionUser(req);
    if (!user) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const { orderNumber, kind } = req.params as { orderNumber: string; kind: string };
    const order = await assertUserOwnsOrder(user.id, orderNumber);
    let storageKey = resolvePdfKey(order, kind);
    if (kind === "corrections") {
      const artifact = await prisma.artifact.findFirst({
        where: { orderId: order.id, type: "PDF_CORRECTIONS" },
        orderBy: { createdAt: "desc" }
      });
      storageKey = artifact?.storageKey ?? null;
    }
    if (!storageKey) {
      incCounter("download_error", { kind, status: 404 });
      reply.code(404).send({ error: "Artifact not available" });
      return;
    }
    const storage = createDefaultStorageProvider();
    if (!storage.getSignedDownloadUrl) {
      incCounter("download_error", { kind, status: 400 });
      reply.code(400).send({ error: "Signed URLs not supported" });
      return;
    }
    const expiresSec = Math.min(600, Math.max(300, env.SIGNED_URL_TTL_SECONDS ?? 600));
    reply.send({
      downloadUrl: `/api/me/orders/${encodeURIComponent(order.orderNumber ?? "order")}/download/${kind}`,
      expiresAt: Date.now() + expiresSec * 1000
    });
  });
}
