import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { requireDevTools } from "../../infra/dev-guard.js";
import { env } from "../../infra/env.js";
import { markOrderPaid } from "../../orchestration/services/orders.js";
import { resetByOrder, resetBySession } from "../../orchestration/services/devtools.js";
import { createGenerationRun } from "../../orchestration/runs.js";
import { redis } from "../../infra/redis.js";
import { imageGenerationQueue, printPrepQueue, textGenerationQueue } from "../../orchestration/queues/index.js";
import { enqueueTextGenerationJob } from "../../orchestration/queues/textJobs.js";
import { buildWorkbookPlan } from "../../domain/workbook/planBuilder.js";
import { buildWorkbookPromptsFromPlan } from "../../domain/workbook/planToPrompts.js";
import { VISUAL_STYLES } from "../../domain/styles/visualStyles.js";
import { styleToBookPrompt } from "../../domain/styles/styleFragments.js";
import { styleToWorkbookPrompt } from "../../domain/styles/workbookStyleFragments.js";
import { CHILD_AGES, CHILD_GENDERS } from "../../domain/catalogs/child.js";
import {
  HAIR_STYLES,
  HAIR_COLORS,
  EYE_COLORS,
  SKIN_TONES,
  GLASSES,
  HEARING_AIDS,
  MOBILITY,
  SIGNATURE_MARKS
} from "../../domain/catalogs/avatar.js";
import { COMFORT_OBJECT_TYPES, PET_TYPES, REFUGE_PHRASE_PRESETS } from "../../domain/catalogs/anchors.js";
import {
  INCLUSION_THEMES,
  INCLUSIVE_COMPANION_NAME_PRESETS,
  MAGICAL_TOOLS,
  INCLUSION_POWERS
} from "../../domain/catalogs/inclusion.js";
import {
  UNIVERSE_CATEGORIES,
  NARRATIVE_ARCHETYPES,
  PASSIONS,
  FEAR_TO_SOLVE,
  AURA_COLORS,
  MAGIC_SYMBOLS,
  FINAL_BADGES
} from "../../domain/catalogs/story.js";
import { visualStyleCatalog, COLOR_PALETTES } from "../../domain/catalogs/style.js";
import { LANGUAGES } from "../../domain/catalogs/language.js";
import { TOTAL_PAGES, CLIMAX_PAGES_COUNTS } from "../../domain/catalogs/structure.js";
import { PEGI_LEVELS } from "../../domain/catalogs/safety.js";
import {
  WORKBOOK_ACTIVITIES,
  WORKBOOK_COMPLEXITIES,
  WORKBOOK_LINE_ART_STYLES,
  WORKBOOK_PAGE_COUNTS,
  ANSWER_SHEET_MODES,
  WORKBOOK_CORRECTION_POLICIES
} from "../../domain/catalogs/workbook.js";
import { SEASONS } from "../../domain/catalogs/season.js";
import {
  SCHEMA_VERSION,
  buildClosedBookExample,
  buildClosedWorkbookExample
} from "../../domain/contracts/closedForm.v1.js";
import { buildDashboardUrl, ensureDashboardToken } from "../../orchestration/services/dashboard.js";
import { findOrderByNumber } from "../../services/orderLookup.js";
import { getImageModeForPage } from "../../config/imagePlan.js";

const prismaAny = prisma as any;
const TEXT_QUEUE_PREFIX = "bull:text-generation";

async function purgeDevTextQueueJobsForOrder(orderId: string) {
  const jobIdPrefix = `order__${orderId}`;
  const listKeys = [
    `${TEXT_QUEUE_PREFIX}:active`,
    `${TEXT_QUEUE_PREFIX}:wait`,
    `${TEXT_QUEUE_PREFIX}:paused`
  ];
  const zsetKeys = [
    `${TEXT_QUEUE_PREFIX}:delayed`,
    `${TEXT_QUEUE_PREFIX}:prioritized`,
    `${TEXT_QUEUE_PREFIX}:marker`
  ];
  const keys = await redis.keys(`${TEXT_QUEUE_PREFIX}:${jobIdPrefix}*`);

  for (const key of keys) {
    const suffix = key.slice(`${TEXT_QUEUE_PREFIX}:`.length);
    if (!suffix.startsWith(jobIdPrefix)) continue;
    for (const listKey of listKeys) {
      await redis.lrem(listKey, 0, suffix);
    }
    for (const zsetKey of zsetKeys) {
      await redis.zrem(zsetKey, suffix);
    }
    await redis.del(key);
  }
}

export async function devRoutes(app: FastifyInstance) {
  app.addHook("onRequest", requireDevTools);

  function requireDevSecret(req: any, reply: any) {
    if (!env.ODYSSEY_DEV_SECRET) {
      reply.code(503).send({ error: "ODYSSEY_DEV_SECRET not configured" });
      return false;
    }
    const header = req.headers?.["x-odyssey-dev-secret"];
    if (!header || header !== env.ODYSSEY_DEV_SECRET) {
      reply.code(401).send({ error: "Unauthorized" });
      return false;
    }
    return true;
  }

  app.get("/api/dev/ping", async () => "pong");

  app.get("/api/dev/health", async () => {
    const withTimeout = async <T>(p: Promise<T>, ms: number, label: string) => {
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`${label}_TIMEOUT`)), ms)
      );
      try {
        const value = await Promise.race([p, timeout]);
        return { ok: true, value };
      } catch (err: any) {
        return { ok: false, error: String(err?.message ?? err) };
      }
    };

    const db = await withTimeout(prisma.$queryRaw`SELECT 1 as ok`, 2000, "DB");
    const redisPing = await withTimeout(redis.ping(), 2000, "REDIS");
    const [textQueue, imageQueue, printQueue] = await Promise.all([
      withTimeout(textGenerationQueue.getJobCounts(), 2000, "QUEUE_TEXT"),
      withTimeout(imageGenerationQueue.getJobCounts(), 2000, "QUEUE_IMAGE"),
      withTimeout(printPrepQueue.getJobCounts(), 2000, "QUEUE_PRINT")
    ]);

    return {
      ok: db.ok && redisPing.ok && textQueue.ok && imageQueue.ok && printQueue.ok,
      db,
      redis: redisPing,
      queues: { text: textQueue, image: imageQueue, print: printQueue }
    };
  });

  app.get("/api/admin/queue", async () => {
    const [textCounts, imageCounts, printCounts] = await Promise.all([
      textGenerationQueue.getJobCounts(),
      imageGenerationQueue.getJobCounts(),
      printPrepQueue.getJobCounts()
    ]);
    const [textFailed, imageFailed, printFailed] = await Promise.all([
      textGenerationQueue.getFailed(0, 2),
      imageGenerationQueue.getFailed(0, 2),
      printPrepQueue.getFailed(0, 2)
    ]);
    const scrubFailed = (jobs: any[]) =>
      jobs.map((job) => ({
        id: job?.id ?? null,
        failedAt: job?.finishedOn ?? job?.processedOn ?? null
      }));
    return {
      queues: {
        text: { counts: textCounts, failed: scrubFailed(textFailed) },
        image: { counts: imageCounts, failed: scrubFailed(imageFailed) },
        print: { counts: printCounts, failed: scrubFailed(printFailed) }
      }
    };
  });

  app.get("/api/admin/order/:orderNumber/debug", async (req, reply) => {
    if (!requireDevSecret(req, reply)) return;
    const orderNumber = (req.params as { orderNumber?: string }).orderNumber;
    if (!orderNumber) {
      reply.code(400).send({ error: "orderNumber required" });
      return;
    }
    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const totalPages =
      Array.isArray((order.storyJson as any)?.pages)
        ? (order.storyJson as any).pages.length
        : Array.isArray((order.imagePromptsJson as any)?.pages)
        ? (order.imagePromptsJson as any).pages.length
        : 0;

    const results = Array.isArray(order.imageResultsJson)
      ? (order.imageResultsJson as Array<Record<string, any>>)
      : [];
    const map = new Map<number, Record<string, any>>();
    for (const item of results) {
      const page = Number(item?.page);
      if (Number.isFinite(page)) map.set(page, item);
    }

    let pages: Array<Record<string, unknown>> = [];
    if (totalPages > 0) {
      pages = Array.from({ length: totalPages }, (_, idx) => {
        const pageNumber = idx + 1;
        const row = map.get(pageNumber);
        return {
          pageNumber,
          status: row?.status ?? (row?.url ? "OK" : "PENDING"),
          provider: typeof row?.provider === "string" ? row.provider : null,
          promptVersion: typeof row?.promptVersion === "string" ? row.promptVersion : null,
          mode: getImageModeForPage(idx, totalPages)
        };
      });
    } else {
      const imageRows = await prismaAny.image.findMany({
        where: { orderId: order.id },
        orderBy: { pageNumber: "asc" }
      });
      pages = imageRows.map((row: any) => ({
        pageNumber: row.pageNumber,
        status: row.status,
        provider: null,
        promptVersion: row.promptVersion ?? null,
        mode: row.mode ?? null
      }));
    }
    reply.send({
      orderNumber: (order as any).orderNumber ?? orderNumber,
      status: order.status,
      images: { total: pages.length, pages }
    });
  });

  app.post("/api/dev/mark-paid", async (req, reply) => {
    if (env.NODE_ENV === "production" || !env.DEV_TOOLS_ENABLED) {
      reply.code(404).send({ error: "Not Found" });
      return;
    }
    const body = req.body as { orderNumber?: string };
    if (!body?.orderNumber) {
      reply.code(400).send({ error: "orderNumber required" });
      return;
    }
    const order = await findOrderByNumber(body.orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const updated = await markOrderPaid(order.id);
    return { orderNumber: body.orderNumber, status: updated.status };
  });

  app.post("/api/dev/simulate-payment", async (req, reply) => {
    if (env.NODE_ENV === "production" || !env.ODYSSEY_E2E_MODE) {
      reply.code(404).send({ error: "Not Found" });
      return;
    }
    if (!requireDevSecret(req, reply)) return;
    const body = req.body as { orderNumber?: string };
    if (!body?.orderNumber) {
      reply.code(400).send({ error: "orderNumber required" });
      return;
    }
    const order = await findOrderByNumber(body.orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const updated = await markOrderPaid(order.id);
    return { ok: true, orderNumber: body.orderNumber, status: updated.status };
  });

  app.post("/api/dev/orders/:id/mark-paid", async (req, reply) => {
    if (env.NODE_ENV === "production" || !env.DEV_TOOLS_ENABLED) {
      reply.code(404).send({ error: "Not Found" });
      return;
    }
    const orderNumber = (req.params as { id?: string }).id;
    if (!orderNumber) {
      reply.code(400).send({ error: "orderNumber required" });
      return;
    }
    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const updated = await markOrderPaid(order.id);
    return { orderNumber, status: updated.status };
  });

  app.post("/api/dev/reset", async (req) => {
    const body = req.body as { sessionId?: string; orderNumber?: string };
    if (body.sessionId) {
      await resetBySession(body.sessionId);
    }
    if (body.orderNumber) {
      const order = await findOrderByNumber(body.orderNumber);
      if (order) {
        await resetByOrder(order.id);
      }
    }
    return { ok: true };
  });

  app.post("/api/dev/retry-order", async (req, reply) => {
    const body = req.body as { orderNumber?: string; force?: boolean };
    if (!body?.orderNumber) {
      reply.code(400).send({ error: "orderNumber required" });
      return;
    }
    const order = await findOrderByNumber(body.orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (order.status !== "ERROR" && !(body.force && order.status === "DONE")) {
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
    const inputFormJson = envelope as Record<string, unknown>;
    const identityJson = (envelope.form as any)?.identity ?? null;
    const seasonId = (envelope.form as any)?.season?.seasonId ?? null;

    const run = await createGenerationRun({
      orderId: order.id,
      productType: order.productType,
      inputFormJson,
      identityJson,
      seasonId
    });

    if (body.force && order.status === "DONE") {
      await prisma.stepRun.deleteMany({ where: { orderId: order.id } });
    }

    const cleanedAssets =
      body.force && order.status === "DONE" && order.assetsJson && typeof order.assetsJson === "object"
        ? (() => {
            const next = { ...(order.assetsJson as Record<string, unknown>) };
            delete (next as any).bookPdfKey;
            delete (next as any).bookPdfUrl;
            delete (next as any).pdfKey;
            delete (next as any).pdfUrl;
            delete (next as any).packPdfKey;
            delete (next as any).packPdfUrl;
            return next;
          })()
        : undefined;
    const cleanedMetadata =
      body.force && order.status === "DONE" && order.metadata && typeof order.metadata === "object"
        ? (() => {
            const next = { ...(order.metadata as Record<string, unknown>) } as Record<string, any>;
            if (next.ops && typeof next.ops === "object") {
              next.ops = { ...next.ops };
              if (next.ops.steps && typeof next.ops.steps === "object") {
                next.ops.steps = { ...next.ops.steps };
                delete next.ops.steps.interiorPdf;
                delete next.ops.steps.pdf;
              }
            }
            return next;
          })()
        : undefined;
    const baseMetadata =
      (cleanedMetadata ??
        (order.metadata && typeof order.metadata === "object" ? { ...(order.metadata as Record<string, unknown>) } : {})) as Record<string, any>;
    const previousOps =
      baseMetadata.ops && typeof baseMetadata.ops === "object" ? { ...(baseMetadata.ops as Record<string, unknown>) } : {};
    const nowIso = new Date().toISOString();
    const nextMetadata: Record<string, unknown> = {
      ...baseMetadata,
      ops: {
        ...previousOps,
        runId: run.runId,
        generationRunId: run.runId,
        currentStep: "text",
        startedAt: nowIso,
        lastProgressAt: nowIso,
        progress: {
          totalPages: 12,
          message: "queued:text"
        }
      }
    };

    await purgeDevTextQueueJobsForOrder(order.id);

    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: "QUEUED",
        finishedAt: null,
        errorCode: null,
        errorMessage: null,
        metadata: nextMetadata as any,
        ...(body.force && order.status === "DONE"
          ? {
              bookPdfUrl: null,
              workbookPdfUrl: null,
              packPdfUrl: null,
              ...(cleanedAssets ? { assetsJson: cleanedAssets as any } : {})
            }
          : {})
      }
    });

    await enqueueTextGenerationJob({
      orderId: order.id,
      sessionId: order.onboardingSessionId,
      runId: run.runId,
      stage: "text"
    });

    reply.send({ ok: true, orderNumber: body.orderNumber });
  });

  app.get("/api/dev/styles", async () => {
    return VISUAL_STYLES.map((style) => ({
      id: style.id,
      labelFr: style.labelFr,
      category: style.category,
      bookFragment: styleToBookPrompt(style.id),
      workbookFragment: styleToWorkbookPrompt(style.id)
    }));
  });

  app.get("/api/dev/contracts/v1", async () => {
    const baseBookExample = buildClosedBookExample();
    const baseWorkbookExample = buildClosedWorkbookExample();
    const uploadBookExample = {
      ...baseBookExample,
      uploads: {
        childPhoto: { mode: "upload", assetId: "asset_child_example" }
      },
      identity: {
        likenessTarget: "high",
        consentConfirmed: true
      }
    };
    const uploadWorkbookExample = {
      ...baseWorkbookExample,
      uploads: {
        childPhoto: { mode: "upload", assetId: "asset_child_example" }
      },
      identity: {
        likenessTarget: "high",
        consentConfirmed: true
      }
    };
    return {
      schemaVersion: SCHEMA_VERSION,
      catalogs: {
        child: {
          ages: CHILD_AGES,
          genders: CHILD_GENDERS
        },
        avatar: {
          hairStyle: HAIR_STYLES,
          hairColor: HAIR_COLORS,
          eyeColor: EYE_COLORS,
          skinTone: SKIN_TONES,
          glasses: GLASSES,
          hearingAid: HEARING_AIDS,
          mobility: MOBILITY,
          signatureMark: SIGNATURE_MARKS
        },
        anchors: {
          comfortObjectType: COMFORT_OBJECT_TYPES,
          petType: PET_TYPES,
          refugePhrasePreset: REFUGE_PHRASE_PRESETS
        },
        inclusion: {
          themes: INCLUSION_THEMES,
          companionPresets: INCLUSIVE_COMPANION_NAME_PRESETS,
          magicalTools: MAGICAL_TOOLS,
          powers: INCLUSION_POWERS
        },
        story: {
          universeCategory: UNIVERSE_CATEGORIES,
          narrativeArchetype: NARRATIVE_ARCHETYPES,
          passions: PASSIONS,
          fearToSolve: FEAR_TO_SOLVE,
          auraColor: AURA_COLORS,
          magicSymbol: MAGIC_SYMBOLS,
          finalBadge: FINAL_BADGES
        },
        style: {
          visualStyle: visualStyleCatalog,
          colorPalette: COLOR_PALETTES
        },
        language: {
          languages: LANGUAGES
        },
        structure: {
          totalPages: TOTAL_PAGES,
          climaxPagesCount: CLIMAX_PAGES_COUNTS
        },
        safety: {
          pegiLevels: PEGI_LEVELS
        },
        seasons: {
          seasons: SEASONS
        },
        workbook: {
          activities: WORKBOOK_ACTIVITIES,
          complexities: WORKBOOK_COMPLEXITIES,
          lineArtStyles: WORKBOOK_LINE_ART_STYLES,
          pageCounts: WORKBOOK_PAGE_COUNTS,
          answerSheetModes: ANSWER_SHEET_MODES,
          correctionPolicies: WORKBOOK_CORRECTION_POLICIES
        }
      },
      examples: {
        book: {
          schemaVersion: SCHEMA_VERSION,
          productType: "BOOK",
          form: baseBookExample
        },
        book_with_upload: {
          schemaVersion: SCHEMA_VERSION,
          productType: "BOOK",
          form: uploadBookExample
        },
        workbook: {
          schemaVersion: SCHEMA_VERSION,
          productType: "WORKBOOK",
          form: baseWorkbookExample
        },
        workbook_with_upload: {
          schemaVersion: SCHEMA_VERSION,
          productType: "WORKBOOK",
          form: uploadWorkbookExample
        }
      }
    };
  });

  app.get("/api/dev/workbook/plan-preview", async (req) => {
    const query = req.query as {
      age?: string;
      universe?: string;
      pages?: string;
      answerSheetMode?: "grouped10" | "perPage50";
    };
    const age = Number(query.age ?? 7);
    const totalPages = query.pages ? Number(query.pages) : 50;
    const universe = query.universe ?? "SPACE";
    const includeTracing = age >= 6;
    const answerSheetMode = query.answerSheetMode ?? "grouped10";

    const plan = buildWorkbookPlan({
      childAge: age,
      agingMode: age <= 5 ? "COCON" : age <= 9 ? "ACTION" : "HEROIQUE",
      universeCategory: universe,
      passions: ["music", "sports"],
      languagePrimary: "fr",
      includeTracing,
      totalPages,
      answerSheetMode
    });

    const prompts = buildWorkbookPromptsFromPlan(
      {
        childAge: age,
        agingMode: plan.agingMode,
        universeCategory: universe,
        passions: ["music", "sports"],
        languagePrimary: "fr",
        visualStyle: "ligne_claire",
        lineArtStyle: "worksheet_bw"
      },
      plan
    );

    return prompts;
  });

  app.get("/api/dev/orders/:id/images", async (req, reply) => {
    const params = req.params as { id?: string };
    if (!params.id) {
      reply.code(400).send({ error: "orderNumber required" });
      return;
    }
    const order = await findOrderByNumber(params.id);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    return {
      orderNumber: (order as any).orderNumber ?? params.id,
      status: order.status,
      imageResults: order.imageResultsJson,
      workbookImageResults: order.workbookImageResultsJson
    };
  });

  app.get("/api/dev/dashboard/:orderId", async (req, reply) => {
    const params = req.params as { orderId?: string };
    if (!params.orderId) {
      reply.code(400).send({ error: "orderNumber required" });
      return;
    }
    const order = await findOrderByNumber(params.orderId);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const token = await ensureDashboardToken(order.id);
    return {
      orderNumber: (order as any).orderNumber ?? params.orderId,
      dashboardUrl: buildDashboardUrl(token),
      token
    };
  });

  app.get("/api/dev/runs/:orderId", async (req, reply) => {
    const params = req.params as { orderId?: string };
    if (!params.orderId) {
      reply.code(400).send({ error: "orderNumber required" });
      return;
    }
    const order = await findOrderByNumber(params.orderId);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const runs = await prisma.generationRun.findMany({
      where: { orderId: order.id },
      orderBy: { runIndex: "asc" }
    });
    const safeRuns = runs.map((item: any) => {
      const { orderId: _orderId, ...rest } = item ?? {};
      return rest;
    });
    return { orderNumber: (order as any).orderNumber ?? params.orderId, runs: safeRuns };
  });
}
