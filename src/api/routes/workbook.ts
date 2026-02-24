import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { createOrder } from "../../orchestration/services/orders.js";
import { requireDevTools } from "../../infra/dev-guard.js";
import {
  buildGenerationJobOptions,
  imageGenerationQueue,
  QUEUE_PRIORITIES
} from "../../orchestration/queues/index.js";
import { env } from "../../infra/env.js";
import { buildDashboardUrl } from "../../orchestration/services/dashboard.js";
import { createGenerationRun } from "../../orchestration/runs.js";
import { normalizeSeasonId } from "../../domain/catalogs/season.js";
import { findOrderByNumber } from "../../services/orderLookup.js";
import { assignOrderNumber } from "../../services/orderNumberService.js";
import { getSessionUser } from "../auth/session.js";

export async function workbookRoutes(app: FastifyInstance) {
  app.post("/api/workbook/create", async (req, reply) => {
    const body = req.body as {
      sessionId?: string;
      parent_options?: unknown;
      parentOptions?: unknown;
    };
    if (!body?.sessionId) {
      reply.code(400).send({ error: "sessionId required" });
      return;
    }
    try {
      const parentOptions = body.parent_options ?? body.parentOptions;
      const user = await getSessionUser(req);
      const order = await createOrder(body.sessionId, parentOptions, "WORKBOOK", {
        parentUserId: user?.id ?? null,
        parentEmail: user?.email ?? null
      });
      return { orderNumber: (order as any).orderNumber ?? null, status: order.status };
    } catch (err: any) {
      reply.code(404).send({ error: err?.message ?? "Onboarding session not found" });
    }
  });

  app.get("/api/workbook/:orderNumber/preview", async (req, reply) => {
    const orderNumber = (req.params as { orderNumber: string }).orderNumber;
    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (order.productType !== "WORKBOOK") {
      reply.code(400).send({ error: "Order is not a workbook" });
      return;
    }
    const dashboardUrl = order.dashboardToken ? buildDashboardUrl(order.dashboardToken) : null;
    const promptsJson = order.workbookPromptsJson as any;
    const prompts =
      promptsJson && typeof promptsJson === "object" && "activities" in promptsJson
        ? promptsJson.activities
        : promptsJson;
    const solutions =
      promptsJson && typeof promptsJson === "object" && "solutions" in promptsJson
        ? promptsJson.solutions
        : null;
    return {
      orderNumber: (order as any).orderNumber ?? null,
      status: order.status,
      plan: order.workbookPlanJson ?? null,
      prompts: prompts ?? null,
      solutions,
      images: order.workbookImageResultsJson ?? null,
      pdfAvailable: Boolean((order.assetsJson as any)?.workbookPdfKey),
      dashboardUrl
    };
  });

  app.post("/api/workbook/:orderNumber/generate-images", async (req, reply) => {
    await requireDevTools(req, reply);
    if (reply.sent) return;

    if (!env.ENABLE_WORKBOOK_IMAGES) {
      reply.code(409).send({ error: "ENABLE_WORKBOOK_IMAGES disabled" });
      return;
    }

    const orderNumber = (req.params as { orderNumber: string }).orderNumber;
    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (order.productType !== "WORKBOOK") {
      reply.code(400).send({ error: "Order is not a workbook" });
      return;
    }

    if (!(order as any).orderNumber) {
      await assignOrderNumber(order.id);
    }
    await prisma.order.update({
      where: { id: order.id },
      data: { status: "QUEUED", errorCode: null, errorMessage: null }
    });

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
      inputFormJson: envelope,
      identityJson: (envelope.form as any)?.identity ?? null,
      seasonId: normalizeSeasonId((envelope.form as any)?.season?.seasonId ?? null)
    });

    try {
      await imageGenerationQueue.add(
        "image-generation",
        { orderId: order.id, sessionId: order.onboardingSessionId, runId: run.runId, stage: "image" },
        buildGenerationJobOptions({
          jobId: `order:${order.id}`,
          priority: QUEUE_PRIORITIES.image
        })
      );
    } catch (err: any) {
      const message = String(err?.message ?? "");
      if (err?.name !== "JobExistsError" && !message.includes("Job exists")) {
        throw err;
      }
    }

    return { ok: true, status: "QUEUED" };
  });
}

