import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { redis } from "../../infra/redis.js";
import { env } from "../../infra/env.js";
import { createStorageProvider } from "../../providers/storage.js";
import { getMetricsSnapshot } from "../../infra/observability.js";
import { getMetricsWindow } from "../../infra/metricsStore.js";
import { createEmailProvider } from "../../providers/email.js";
import {
  buildGenerationJobOptions,
  textGenerationQueue,
  imageGenerationQueue,
  printPrepQueue,
  regenQueue,
  QUEUE_PRIORITIES
} from "../../orchestration/queues/index.js";
import { createGenerationRun } from "../../orchestration/runs.js";
import { findOrderByNumber } from "../../services/orderLookup.js";
import { getImageModeForPage } from "../../config/imagePlan.js";
import { enqueueTextGenerationJob } from "../../orchestration/queues/textJobs.js";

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

function requireInternalKey(req: any, reply: any) {
  if (!env.INTERNAL_ADMIN_KEY) return true;
  const header = req.headers?.["x-admin-key"] ?? req.headers?.["x-internal-key"];
  if (header !== env.INTERNAL_ADMIN_KEY) {
    reply.code(401).send({ error: "Unauthorized" });
    return false;
  }
  return true;
}

function requireDevSecret(req: any, reply: any) {
  if (env.NODE_ENV === "production") {
    reply.code(404).send({ error: "Not found" });
    return false;
  }
  if (!env.ODYSSEY_DEV_SECRET) {
    reply.code(503).send({ error: "ODYSSEY_DEV_SECRET not configured" });
    return false;
  }
  const header = req.headers?.["x-odyssey-dev-secret"];
  if (header !== env.ODYSSEY_DEV_SECRET) {
    reply.code(401).send({ error: "Unauthorized" });
    return false;
  }
  return true;
}

export async function internalRoutes(app: FastifyInstance) {
  app.get("/api/health", async (_req, reply) => {
    const checks: Record<string, any> = {
      db: { ok: false },
      redis: { ok: false },
      storage: { ok: false }
    };
    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.db.ok = true;
    } catch (err: any) {
      checks.db.error = err?.message ?? String(err);
    }
    try {
      const pong = await redis.ping();
      checks.redis.ok = pong === "PONG";
    } catch (err: any) {
      checks.redis.error = err?.message ?? String(err);
    }
    try {
      const storage = createDefaultStorageProvider();
      await storage.healthCheck();
      checks.storage.ok = true;
    } catch (err: any) {
      checks.storage.error = err?.message ?? String(err);
    }
    const ok = Object.values(checks).every((item: any) => item.ok);
    reply.code(ok ? 200 : 503).send({ ok, checks });
  });

  app.get("/internal/health", async (_req, reply) => {
    const checks: Record<string, any> = {
      db: { ok: false },
      redis: { ok: false },
      storage: { ok: false }
    };
    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.db.ok = true;
    } catch (err: any) {
      checks.db.error = err?.message ?? String(err);
    }
    try {
      const pong = await redis.ping();
      checks.redis.ok = pong === "PONG";
    } catch (err: any) {
      checks.redis.error = err?.message ?? String(err);
    }
    try {
      const storage = createDefaultStorageProvider();
      await storage.healthCheck();
      checks.storage.ok = true;
    } catch (err: any) {
      checks.storage.error = err?.message ?? String(err);
    }
    const ok = Object.values(checks).every((item: any) => item.ok);
    reply.code(ok ? 200 : 503).send({ ok, checks });
  });

  app.get("/internal/metrics", async (_req, reply) => {
    const snapshot = await getMetricsSnapshot();
    const queues = {
      text: await textGenerationQueue.getJobCounts(),
      image: await imageGenerationQueue.getJobCounts(),
      print: await printPrepQueue.getJobCounts(),
      regen: await regenQueue.getJobCounts()
    };
    reply.send({ ...snapshot, queues });
  });

  app.get("/internal/metrics/window", async (req, reply) => {
    if (env.INTERNAL_ADMIN_KEY && !requireInternalKey(req, reply)) return;
    const hoursRaw = Number((req.query as any)?.hours ?? 24);
    const hours = Number.isFinite(hoursRaw) ? hoursRaw : 24;
    try {
      const window = await getMetricsWindow({ hoursBack: hours });
      reply.send(window);
    } catch (err: any) {
      reply.code(503).send({ error: err?.message ?? "metrics unavailable" });
    }
  });

  app.get("/internal/ops", async (req, reply) => {
    if (env.INTERNAL_ADMIN_KEY && !requireInternalKey(req, reply)) return;
    const queues = {
      text: await textGenerationQueue.getJobCounts(),
      image: await imageGenerationQueue.getJobCounts(),
      print: await printPrepQueue.getJobCounts(),
      regen: await regenQueue.getJobCounts()
    };
    let window: any = null;
    try {
      window = await getMetricsWindow({ hoursBack: 1 });
    } catch {
      window = null;
    }
    const counters = Array.isArray(window?.counters) ? window.counters : [];
    const failures = counters.reduce((sum: number, item: any) => {
      const metric = String(item?.metric ?? "");
      if (metric.includes("fail")) return sum + Number(item?.value || 0);
      return sum;
    }, 0);
    const provider429 = counters.reduce((sum: number, item: any) => {
      const metric = String(item?.metric ?? "");
      if (metric.includes("provider_429")) return sum + Number(item?.value || 0);
      return sum;
    }, 0);
    const ok = failures === 0;
    reply.send({
      mode: env.NODE_ENV,
      queues,
      last60min: {
        failures,
        provider429
      },
      ok
    });
  });

  app.post("/internal/alerts/test", async (req, reply) => {
    if (!requireInternalKey(req, reply)) return;
    if (!env.ALERT_EMAIL) {
      reply.code(400).send({ error: "ALERT_EMAIL not configured" });
      return;
    }
    const email = createEmailProvider({
      provider: env.EMAIL_PROVIDER,
      from: env.EMAIL_FROM,
      smtp:
        env.EMAIL_PROVIDER === "smtp"
          ? {
              host: env.SMTP_HOST ?? "",
              port: env.SMTP_PORT,
              user: env.SMTP_USER ?? "",
              pass: env.SMTP_PASS ?? ""
            }
          : undefined
    });
    await email.send({
      to: env.ALERT_EMAIL,
      subject: "ODYSSEY alert test",
      text: "ODYSSEY alert test"
    });
    reply.send({ ok: true });
  });


  app.get("/api/internal/orders/:orderNumber/debug-images", async (req, reply) => {
    if (!requireDevSecret(req, reply)) return;
    const orderNumber = (req.params as { orderNumber: string }).orderNumber;
    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const imageResults = Array.isArray(order.imageResultsJson)
      ? (order.imageResultsJson as Array<Record<string, any>>)
      : [];
    const total = Array.isArray((order.imagePromptsJson as any)?.pages)
      ? (order.imagePromptsJson as any).pages.length
      : Array.isArray((order.storyJson as any)?.pages)
      ? (order.storyJson as any).pages.length
      : 0;
    const pageMap = new Map<number, Record<string, any>>();
    for (const item of imageResults) {
      const n = Number(item?.page);
      if (Number.isFinite(n)) pageMap.set(n, item);
    }
    const pages = Array.from({ length: total }, (_, idx) => {
      const pageNumber = idx + 1;
      const row = pageMap.get(pageNumber);
      return {
        pageNumber,
        status: row?.status === "ERROR" ? "ERROR" : row?.status === "OK" || row?.url ? "OK" : "PENDING",
        mode: getImageModeForPage(idx, total),
        provider: typeof row?.provider === "string" ? row.provider : null,
        promptVersion: typeof row?.promptVersion === "string" ? row.promptVersion : null,
        storageKey: typeof row?.storageKey === "string" ? row.storageKey : null
      };
    });
    reply.send({ orderNumber, total, done: pages.filter((p) => p.status === "OK").length, pages });
  });

  app.post("/internal/orders/:orderId/retry", async (req, reply) => {
    if (!requireInternalKey(req, reply)) return;
    const orderNumber = (req.params as { orderId: string }).orderId;
    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (!["PAID", "QUEUED", "GENERATING", "PRINTING", "SHIPPED", "ERROR", "DONE"].includes(order.status)) {
      reply.code(400).send({ error: "Order not eligible for retry" });
      return;
    }
    const parentOptions = (order.parentOptions ?? {}) as Record<string, any>;
    const envelope =
      parentOptions &&
      typeof parentOptions === "object" &&
      parentOptions.schemaVersion === 1 &&
      parentOptions.form
        ? parentOptions
        : {
            schemaVersion: 1,
            productType: order.productType,
            form: parentOptions ?? {}
          };
    const run = await createGenerationRun({
      orderId: order.id,
      productType: order.productType,
      inputFormJson: envelope as Record<string, unknown>,
      identityJson: (envelope as any).form?.identity ?? null,
      seasonId: (envelope as any).form?.season?.seasonId ?? null
    });
    await prisma.order.update({
      where: { id: order.id },
      data: { status: "QUEUED", errorCode: null, errorMessage: null }
    });
    await enqueueTextGenerationJob({
      orderId: order.id,
      sessionId: order.onboardingSessionId,
      runId: run.runId,
      stage: "text"
    });
    reply.send({ ok: true, orderNumber: (order as any).orderNumber ?? orderNumber });
  });

  app.post("/internal/orders/:orderId/retry-print", async (req, reply) => {
    if (!requireInternalKey(req, reply)) return;
    const orderNumber = (req.params as { orderId: string }).orderId;
    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (!order.printIncluded) {
      reply.code(400).send({ error: "Print not included" });
      return;
    }
    try {
      await printPrepQueue.add(
        "print-prep",
        { orderId: order.id, sessionId: order.onboardingSessionId, stage: "print" },
        buildGenerationJobOptions({
          jobId: `order:${order.id}`,
          priority: QUEUE_PRIORITIES.print
        })
      );
    } catch (err: any) {
      const message = String(err?.message ?? "");
      if (err?.name !== "JobExistsError" && !message.includes("Job exists")) {
        throw err;
      }
    }
    reply.send({ ok: true, orderNumber: (order as any).orderNumber ?? orderNumber });
  });

  app.post("/internal/orders/:orderId/reconcile-assets", async (req, reply) => {
    if (!requireInternalKey(req, reply)) return;
    const orderNumber = (req.params as { orderId: string }).orderId;
    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const assets = (order.assetsJson ?? {}) as Record<string, any>;
    const artifactList = await prisma.artifact.findMany({ where: { orderId: order.id } });
    const byType = new Map<string, string>();
    for (const item of artifactList) {
      if (item.storageKey) {
        byType.set(item.type, item.storageKey);
      }
    }
    const updatedAssets = {
      ...assets,
      bookPdfKey: assets.bookPdfKey ?? byType.get("PDF_BOOK") ?? null,
      workbookPdfKey: assets.workbookPdfKey ?? byType.get("PDF_WORKBOOK") ?? null,
      packPdfKey: assets.packPdfKey ?? byType.get("PDF_PACK") ?? null
    };
    await prisma.order.update({
      where: { id: order.id },
      data: { assetsJson: updatedAssets }
    });
    reply.send({ ok: true, assets: updatedAssets });
  });
}
