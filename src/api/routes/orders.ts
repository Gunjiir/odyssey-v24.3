import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { buildDashboardUrl } from "../../orchestration/services/dashboard.js";
import { createOrder } from "../../orchestration/services/orders.js";
import { getPrintSteps } from "../../domain/print/printSteps.js";
import { z } from "zod";
import { regenQueue } from "../../orchestration/queues/index.js";
import { buildGenerationInputV1 } from "../../domain/generation/inputBuilder.js";
import { buildLockedPromptV1 } from "../../domain/generation/promptBuilder.js";
import { type GenerationInputV1 } from "../../domain/generation/generationInput.js";
import { validateGenerationInput } from "../../domain/generation/validateGenerationInput.js";
import { createImagePromptsOutputSchema } from "../../domain/generation/imagePromptsOutput.schema.js";
import { buildPrompt } from "../../domain/prompts/promptBuilder.js";
import { IMAGE_SCENERY_PROMPT_VERSION } from "../../domain/prompts/image.scenery.v1.js";
import { IMAGE_IDENTITY_PROMPT_VERSION } from "../../domain/prompts/image.identity.v1.js";
import { WORKBOOK_MASTER_PROMPT_VERSION } from "../../domain/prompts/workbook.master.js";
import { buildWorkbookPagePrompt } from "../../domain/workbook/prompts.js";
import { generateWorkbookPlan } from "../../domain/workbook/plan.js";
import { workbookFormSchema, type WorkbookFormV1 } from "../../domain/contracts/workbookForm.schema.js";
import { computeDefaultLineArtStyle, validateWorkbookFormOrThrow } from "../../domain/workbook/rules.js";
import { seasonPromptAddon } from "../../domain/prompts/season.js";
import { normalizeSeasonId } from "../../domain/catalogs/season.js";
import { hashPrompt, isFreeRegen, normalizeRegenIndex } from "../../orchestration/regeneration.js";
import { normalizeUniverseId } from "../../domain/rules/universe.js";
import { getImageModeForPage } from "../../config/imagePlan.js";
import { checkRateLimit, checkRateLimitTokenBucket } from "../../infra/rateLimit.js";
import { env } from "../../infra/env.js";
import { createStorageProvider } from "../../providers/storage.js";
import { getSessionUser } from "../auth/session.js";
import { getClaimContext } from "../../services/claimAccess.js";
import { sendPdfReadyEmail } from "../../services/pdfReadyEmail.js";
import { assignOrderNumber } from "../../services/orderNumberService.js";
import { findOrderByNumber } from "../../services/orderLookup.js";
import { buildContinuityForOrder } from "../../services/seriesContinuity.js";
import { getClientIp } from "../../utils/request.js";

function mapExternalStatus(order: {
  status: string;
  printIncluded: boolean;
  printStatus: string;
}) {
  if (order.status === "ERROR") return "ERROR";
  if (order.status === "PENDING") return "CREATED";
  if (order.status === "QUEUED") return "GENERATING";
  if (order.status === "GENERATING") return "GENERATING";
  if (order.status === "DONE") {
    if (order.printIncluded) {
      if (order.printStatus === "SHIPPED" || order.printStatus === "DELIVERED") return "SHIPPED";
      if (order.printStatus === "SUBMITTED" || order.printStatus === "IN_PRODUCTION") return "PRINTING";
      if (order.printStatus === "FAILED") return "ERROR";
      return "READY_FOR_PRINT";
    }
    return "READY_FOR_PRINT";
  }
  return "PAID";
}

function normalizeClosedEnvelope(raw: unknown, productType: "BOOK" | "WORKBOOK" | "PACK") {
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

function extractChildAge(parentOptions: unknown): number | null {
  if (!parentOptions || typeof parentOptions !== "object") return null;
  const obj = parentOptions as Record<string, any>;
  const maybeForm =
    obj.schemaVersion === 1 && obj.form && typeof obj.form === "object"
      ? (obj.form as Record<string, any>)
      : obj;
  const raw = maybeForm.childAge ?? maybeForm.CHILD_AGE ?? maybeForm.child_age ?? null;
  if (raw === null || raw === undefined || raw === "") return null;
  const ageNum = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(ageNum)) return null;
  return Math.trunc(ageNum);
}

function safeString(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return fallback;
  return String(value);
}


function toImageStatus(order: any) {
  const imageResults = Array.isArray(order.imageResultsJson)
    ? (order.imageResultsJson as Array<Record<string, any>>)
    : [];
  const totalImagePages = Array.isArray((order.imagePromptsJson as any)?.pages)
    ? (order.imagePromptsJson as any).pages.length
    : Array.isArray((order.storyJson as any)?.pages)
    ? (order.storyJson as any).pages.length
    : 0;
  const pageMap = new Map<number, Record<string, any>>();
  for (const item of imageResults) {
    const pageNum = Number(item?.page);
    if (Number.isFinite(pageNum)) pageMap.set(pageNum, item);
  }
  const pages = Array.from({ length: totalImagePages }, (_, idx) => {
    const pageNumber = idx + 1;
    const row = pageMap.get(pageNumber);
    const status = row?.status === "ERROR" ? "ERROR" : row?.status === "OK" || row?.url ? "OK" : "PENDING";
    return {
      pageNumber,
      status,
      mode: getImageModeForPage(idx, totalImagePages),
      provider: typeof row?.provider === "string" ? row.provider : null,
      promptVersion: typeof row?.promptVersion === "string" ? row.promptVersion : null
    };
  });
  const done = pages.filter((p) => p.status === "OK").length;
  return { done, total: totalImagePages, pages };
}

type ProgressSteps = {
  text: "pending" | "GENERATING" | "done" | "skipped";
  images: "pending" | "GENERATING" | "done" | "skipped";
  layout: "pending" | "GENERATING" | "done" | "skipped";
  print: "pending" | "GENERATING" | "done" | "skipped";
};

function defaultProgressSteps(order: { productType: string; printIncluded: boolean }): ProgressSteps {
  const isWorkbook = order.productType === "WORKBOOK";
  return {
    text: "pending",
    images: isWorkbook ? "skipped" : "pending",
    layout: "pending",
    print: order.printIncluded ? "pending" : "skipped"
  };
}

function normalizeStepsForStatus(
  order: {
    status: string;
    printIncluded: boolean;
    metadata?: unknown;
  },
  steps: ProgressSteps
): ProgressSteps {
  if (order.status !== "ERROR") {
    return steps;
  }

  const normalized: ProgressSteps = {
    text: steps.text === "GENERATING" ? "pending" : steps.text,
    images: steps.images === "GENERATING" ? "pending" : steps.images,
    layout: steps.layout === "GENERATING" ? "pending" : steps.layout,
    print: steps.print === "GENERATING" ? "pending" : steps.print
  };

  const ops = order.metadata && typeof order.metadata === "object" ? (order.metadata as any).ops : null;
  const failedStep = String(ops?.lastError?.step ?? ops?.currentStep ?? "").toLowerCase();

  if (failedStep === "story" || failedStep === "text") {
    normalized.text = "pending";
  } else if (failedStep === "images" || failedStep === "image") {
    normalized.text = "done";
    normalized.images = "pending";
  } else if (failedStep === "layout" || failedStep === "pdf" || failedStep === "print_pdf") {
    normalized.text = "done";
    if (normalized.images !== "skipped") normalized.images = "done";
    normalized.layout = "pending";
  } else if (failedStep === "print") {
    normalized.text = "done";
    if (normalized.images !== "skipped") normalized.images = "done";
    normalized.layout = "done";
    if (order.printIncluded) normalized.print = "pending";
  }

  return normalized;
}

function computeProgressPercent(steps: ProgressSteps): number {
  const values = Object.values(steps);
  const total = values.length;
  const done = values.filter((s) => s === "done" || s === "skipped").length;
  return Math.round((done / total) * 100);
}

function computeStage(steps: ProgressSteps, printIncluded: boolean) {
  if (steps.text !== "done") return "TEXT";
  if (steps.images !== "done" && steps.images !== "skipped") return "IMAGES";
  if (steps.layout !== "done") return "PDF";
  if (printIncluded && steps.print !== "done" && steps.print !== "skipped") return "PRINT";
  return "PDF";
}

function userMessageForStage(stage: string, state: "processing" | "ready" | "issue") {
  if (state === "issue") {
    return "Un léger délai est en cours. Votre création est sécurisée.";
  }
  if (state === "ready") {
    return "Votre création est prête.";
  }
  if (stage === "TEXT") return "Nous écrivons l’histoire…";
  if (stage === "IMAGES") return "Nous illustrons les scènes…";
  if (stage === "PDF") return "Nous mettons en page le livre…";
  if (stage === "PRINT") return "L’impression est en cours…";
  return "Votre commande est en cours de création.";
}function buildPageImageRenderPrompt(params: {
  pagePrompt: string;
  input: GenerationInputV1;
  orderId: string;
  seasonAddon: string;
  identityHint: string;
  mode: "IDENTITY" | "SCENERY";
}) {
  return buildPrompt({
    templateId: params.mode === "IDENTITY" ? "image_identity" : "image_scenery",
    version: params.mode === "IDENTITY" ? IMAGE_IDENTITY_PROMPT_VERSION : IMAGE_SCENERY_PROMPT_VERSION,
    context: {
      variables: {
        VISUAL_STYLE: safeString(params.input.visual.style, "storybook"),
        UNIVERSE_CATEGORY: safeString(params.input.narrative.universeCategory, "forest"),
        AVATAR_DESCRIPTION: safeString(params.input.child.avatarDescription, "child hero"),
        COMFORT_OBJECT_NAME: safeString(params.input.anchors.comfortObject.name, "comfort object"),
        COMFORT_OBJECT_TYPE: safeString(params.input.anchors.comfortObject.type, "object"),
        PET_NAME: safeString(params.input.anchors.pet.name, "pet"),
        PET_TYPE: safeString(params.input.anchors.pet.type, "pet"),
        AURA_COLOR: safeString(params.input.symbolism.auraColor, "soft blue"),
        DESCRIPTION_SCENE_PAGE: params.pagePrompt,
        SEASON_ADDON: params.seasonAddon || "none",
        IDENTITY_HINT: params.identityHint || "standard consistency"
      }
    }
  });
}

function toWorkbookUniverse(value: string | null | undefined) {
  return normalizeUniverseId(value) ?? "FOREST";
}

function buildWorkbookFormFromContext(
  form: Record<string, any>,
  baseInput: GenerationInputV1
): WorkbookFormV1 {
  const languagePrimary = (baseInput.languages.primary ?? "fr") as WorkbookFormV1["languagePrimary"];
  const rawTheme =
    baseInput.narrative.universeCategory ?? form?.universe ?? form?.themePage ?? "FOREST";
  const correctionPolicy = form?.workbook?.correctionPolicy ?? "auto_by_aging";
  const answerSheetMode = form?.workbook?.answerSheetMode;
  const zoneEcriture =
    languagePrimary === "ar" ? "ar" : languagePrimary === "zh" ? "zh" : "latin";
  const lineArtStyle = computeDefaultLineArtStyle(baseInput.aging.mode as any);
  const candidate = {
    totalPages: 50,
    agingMode: baseInput.aging.mode,
    languagePrimary,
    universe: toWorkbookUniverse(String(rawTheme)),
    themePage: toWorkbookUniverse(String(rawTheme)),
    lineArtStyle,
    zoneEcritureLangue: zoneEcriture,
    correctionPolicy,
    answerSheetMode,
    dashboard: form?.dashboard ?? { enabled: true, qrPlacement: "end" }
  };
  return workbookFormSchema.parse(candidate);
}

function getDashboardToken(req: any) {
  const header =
    req.headers?.["x-dashboard-token"] ??
    req.headers?.["X-Dashboard-Token"] ??
    req.headers?.["x-dashboard-token".toLowerCase()];
  const query = (req.query as any)?.token;
  const body = (req.body as any)?.dashboardToken;
  const token = typeof header === "string" ? header : typeof query === "string" ? query : typeof body === "string" ? body : null;
  return token;
}

async function ensureOrderOwnership(orderNumber: string, token: string | null) {
  if (!token) return false;
  const order = await findOrderByNumber(orderNumber);
  if (!order) return false;
  if (order.dashboardToken === token) return true;
  const link = await prisma.dashboardLink.findUnique({ where: { token } });
  return link?.orderId === order.id;
}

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

async function canAccessOrderForEmail(req: any, order: any) {
  const user = await getSessionUser(req);
  if (user) {
    const owns = order.userId === user.id;
    const emailMatch =
      order.payerEmail &&
      user.email &&
      order.payerEmail.toLowerCase() === user.email.toLowerCase();
    if (owns || emailMatch) return true;
  }
  const claim = await getClaimContext(req);
  if (claim && claim.orderId === order.id) return true;
  return false;
}

function resolvePdfKey(order: any, kind: string) {
  const assets = (order.assetsJson ?? {}) as Record<string, any>;
  if (kind === "book") return assets.bookPdfKey ?? null;
  if (kind === "activity" || kind === "workbook") return assets.workbookPdfKey ?? null;
  if (kind === "pack") return assets.packPdfKey ?? null;
  return null;
}

function logDownload(orderNumber: string, kind: string, status: string) {
  console.log(JSON.stringify({ tag: "[DOWNLOAD]", orderNumber, kind, status }));
}

async function handleTokenDownload(params: {
  orderNumber: string;
  kind: string;
  token: string;
  reply: any;
}) {
  const { orderNumber, kind, token, reply } = params;
  const allowed = await ensureOrderOwnership(orderNumber, token);
  if (!allowed) {
    reply.code(403).send({ error: "Not authorized" });
    return;
  }
  const order = await findOrderByNumber(orderNumber);
  if (!order) {
    reply.code(404).send({ error: "Order not found" });
    return;
  }
  let storageKey = resolvePdfKey(order, kind);
  if (kind === "corrections") {
    const artifact = await prisma.artifact.findFirst({
      where: { orderId: order.id, type: "PDF_CORRECTIONS" },
      orderBy: { createdAt: "desc" }
    });
    storageKey = artifact?.storageKey ?? null;
  }
  if (!storageKey) {
    reply.code(404).send({ error: "Artifact not available" });
    logDownload(orderNumber, kind, "not_found");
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
    if (!storage.getSignedDownloadUrl) {
      reply.code(400).send({ error: "Signed URLs not supported" });
      return;
    }
    const ttl = Math.min(600, Math.max(300, env.SIGNED_URL_TTL_SECONDS ?? 600));
    const signedUrl = await storage.getSignedDownloadUrl(storageKey, ttl, {
      filename,
      contentType: "application/pdf"
    });
    if (!signedUrl) {
      reply.code(404).send({ error: "Artifact not available" });
      logDownload(orderNumber, kind, "not_found");
      return;
    }
    reply.header("Cache-Control", "private, max-age=0, no-store");
    reply.redirect(302, signedUrl);
    logDownload(orderNumber, kind, "redirect");
    return;
  }
  const buffer = await storage.getObjectBuffer(storageKey);
  reply.header("Cache-Control", "private, max-age=0, no-store");
  reply.header("Content-Type", "application/pdf");
  reply.header("Content-Disposition", `attachment; filename=\"${filename}\"`);
  reply.send(buffer);
  logDownload(orderNumber, kind, "stream");
}

function sanitizeArtifact(item: any) {
  if (!item || typeof item !== "object") return item;
  const { orderId: _orderId, outputUrl: _outputUrl, ...rest } = item;
  return rest;
}

const regenRequestSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("IMAGE"),
    index: z.number().int().min(1),
    reason: z.string().trim().max(500).optional()
  }),
  z.object({
    type: z.literal("WORKBOOK"),
    index: z.number().int().min(1),
    reason: z.string().trim().max(500).optional()
  }),
  z.object({
    type: z.literal("STORY"),
    scope: z.enum(["CLIMAX", "ALL"]).default("ALL"),
    reason: z.string().trim().max(500).optional()
  })
]);

export async function orderRoutes(app: FastifyInstance) {
  app.get("/api/orders/by-token/:token", async (req, reply) => {
    const token = (req.params as { token: string }).token;
    const order = await prisma.order.findUnique({
      where: { orderToken: token },
      include: { printOrder: true }
    });
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (!(order as any).orderNumber) {
      await assignOrderNumber(order.id);
    }
    const steps =
      order.progressSteps && typeof order.progressSteps === "object"
        ? (order.progressSteps as ProgressSteps)
        : defaultProgressSteps(order);
    reply.send({
      orderNumber: (order as any).orderNumber ?? null,
      status: order.status,
      progress: {
        percent: computeProgressPercent(steps),
        steps
      },
      artifacts: {
        bookPdfAvailable: Boolean((order.assetsJson as any)?.bookPdfKey),
        workbookPdfAvailable: Boolean((order.assetsJson as any)?.workbookPdfKey),
        packPdfAvailable: Boolean((order.assetsJson as any)?.packPdfKey)
      },
      print: {
        included: order.printIncluded,
        status: order.printStatus ?? null,
        trackingUrl: order.trackingUrl ?? order.printOrder?.trackingUrl ?? null
      },
      claimToken: null,
      qrAvailable: Boolean(order.qrUrl),
      qrUrl: order.qrUrl ?? null
    });
  });
  const createOrderHandler = async (req: any, reply: any) => {
    const schema = z
      .object({
        onboarding_session_id: z.string().min(1),
        parent_options: z.any().optional(),
        productType: z.enum(["BOOK", "WORKBOOK", "PACK"]).optional()
      })
      .strict();
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      reply.code(400).send({ error: "Invalid order payload" });
      return;
    }
    const body = parsed.data;
    const ip = getClientIp(req);
    const perMin = await checkRateLimitTokenBucket({
      key: `orders:min:${ip}`,
      limit: env.RATE_LIMIT_ORDERS_PER_MIN,
      windowSec: 60
    });
    const perDay = await checkRateLimitTokenBucket({
      key: `orders:day:${ip}`,
      limit: env.RATE_LIMIT_ORDERS_PER_DAY,
      windowSec: 24 * 60 * 60
    });
    if (!perMin.ok || !perDay.ok) {
      reply.code(429).send({ error: "Rate limit exceeded" });
      return;
    }
    try {
      const session = await prisma.onboardingSession.findUnique({
        where: { id: body.onboarding_session_id }
      });
      if (!session) {
        reply.code(404).send({ error: "Onboarding session not found" });
        return;
      }
      if (!session.consentAt) {
        reply.code(403).send({ error: "Parent consent required" });
        return;
      }
      if (body.parent_options) {
        const age = extractChildAge(body.parent_options);
        if (age !== null && (age < 3 || age > 12)) {
          reply
            .code(400)
            .send({ error: "Invalid personalization payload", details: "childAge must be 3-12" });
          return;
        }
      }
      const user = await getSessionUser(req);
      const order = await createOrder(
        body.onboarding_session_id,
        body.parent_options,
        body.productType ?? "BOOK",
        { parentUserId: user?.id ?? null, parentEmail: user?.email ?? null }
      );
      req.log.info({
        event: "order.created",
        orderNumber: (order as any).orderNumber ?? null,
        productType: order.productType
      });
      return {
        orderNumber: (order as any).orderNumber ?? null,
        status: order.status,
        orderToken: order.orderToken,
        claimToken: null,
        checkoutUrl: null
      };
    } catch (err: any) {
      reply.code(404).send({ error: err?.message ?? "Onboarding session not found" });
    }
  };

  app.post("/api/orders", createOrderHandler);
  app.post("/api/orders/create", createOrderHandler);

  app.get("/api/orders/:orderNumber", async (req, reply) => {
    const orderNumber = (req.params as { orderNumber: string }).orderNumber;
    const order = await findOrderByNumber(orderNumber, {
      include: { printOrder: true }
    });
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const dashboardUrl = order.dashboardToken ? buildDashboardUrl(order.dashboardToken) : null;
    const workbook =
      order.productType === "WORKBOOK"
        ? {
            plan: order.workbookPlanJson ?? null,
            prompts: order.workbookPromptsJson ?? null,
            images: order.workbookImageResultsJson ?? null,
            pdfAvailable: Boolean((order.assetsJson as any)?.workbookPdfKey)
          }
        : null;
    const baseLinks =
      order.links && typeof order.links === "object"
        ? (order.links as Record<string, any>)
        : {};
    const links = {
      dashboardUrl,
      qrAvailable: Boolean(order.qrUrl),
      pdfAvailable: Boolean((order.assetsJson as any)?.bookPdfKey),
      workbookPdfAvailable: Boolean((order.assetsJson as any)?.workbookPdfKey),
      imageStageStatus: baseLinks.imageStageStatus ?? null,
      imagesStatus: baseLinks.imagesStatus ?? null,
      imagesFailureRatio: baseLinks.imagesFailureRatio ?? null,
      needsReview: baseLinks.needsReview ?? null,
      pdfStatus: baseLinks.pdfStatus ?? null,
      printStatus: baseLinks.printStatus ?? null
    };
    const hasPdf = Boolean(links.pdfAvailable || links.workbookPdfAvailable);
    const printSteps = order.printIncluded ? getPrintSteps(order.printStatus, hasPdf) : [];
    return {
      status: order.status,
      productType: order.productType,
      printIncluded: order.printIncluded,
      printStatus: order.printStatus,
      printTrackingUrl: order.printOrder?.trackingUrl ?? null,
      printSteps,
      links,
      workbook,
      errorCode: order.errorCode ?? null,
      errorMessage: order.errorMessage ?? null
    };
  });

  app.get("/api/order/:orderNumber/status", async (req, reply) => {
    const orderNumber = (req.params as { orderNumber: string }).orderNumber;
    const order = await findOrderByNumber(orderNumber, {
      include: { printOrder: true }
    });
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (order.status === "PENDING") {
      reply.code(409).send({ error: "Order not paid yet" });
      return;
    }
    const externalStatus = mapExternalStatus({
      status: order.status,
      printIncluded: order.printIncluded,
      printStatus: order.printStatus
    });
    const imageStatus = toImageStatus(order);
    const links = order.links && typeof order.links === "object" ? (order.links as any) : {};

    reply.send({
      status: externalStatus,
      printStatus: order.printStatus,
      trackingUrl: order.printOrder?.trackingUrl ?? null,
      imageStageStatus: links.imageStageStatus ?? null,
      imageProgress: {
        done: imageStatus.done,
        total: imageStatus.total,
        errors: imageStatus.pages.filter((p) => p.status === "ERROR").length
      },
      images: imageStatus
    });
  });

  app.get("/api/orders/:orderNumber/status", async (req, reply) => {
    const orderNumber = (req.params as { orderNumber: string }).orderNumber;
    const order = await findOrderByNumber(orderNumber, {
      include: { printOrder: true }
    });
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const bookPdfAvailable = Boolean((order.assetsJson as any)?.bookPdfKey);
    const workbookPdfAvailable = Boolean((order.assetsJson as any)?.workbookPdfKey);
    const printStatus = order.printStatus ?? null;
    let state: "processing" | "ready" | "issue" = "processing";
    if (order.status === "ERROR") {
      state = "issue";
    } else if (order.status === "DONE" && (bookPdfAvailable || workbookPdfAvailable)) {
      state = "ready";
    }
    const rawSteps =
      order.progressSteps && typeof order.progressSteps === "object"
        ? (order.progressSteps as ProgressSteps)
        : defaultProgressSteps(order);
    const steps = normalizeStepsForStatus(order, rawSteps);
    const stage = computeStage(steps, order.printIncluded);
    const message = userMessageForStage(stage, state);
    const imageStatus = toImageStatus(order);
    reply.send({
      state,
      message,
      stage,
      progress: {
        percent: computeProgressPercent(steps),
        steps
      },
      bookPdfAvailable,
      workbookPdfAvailable,
      printStatus,
      images: imageStatus
    });
  });

  app.post("/api/orders/:orderNumber/regenerate", async (req, reply) => {
    const orderNumber = (req.params as { orderNumber: string }).orderNumber;
    const token = getDashboardToken(req);
    if (!(await ensureOrderOwnership(orderNumber, token))) {
      reply.code(403).send({ error: "Not authorized" });
      return;
    }

    const parsed = regenRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ error: "Invalid request", details: parsed.error.format() });
      return;
    }

    const order = await findOrderByNumber(orderNumber);
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const orderId = order.id;

    const payload = parsed.data;
    if (payload.type === "WORKBOOK" && !["WORKBOOK", "PACK"].includes(order.productType)) {
      reply.code(400).send({ error: "WORKBOOK regen only valid for workbook orders" });
      return;
    }
    if ((payload.type === "STORY" || payload.type === "IMAGE") && !["BOOK", "PACK"].includes(order.productType)) {
      reply.code(400).send({ error: "STORY/IMAGE regen only valid for book orders" });
      return;
    }

    const parentEnvelope = normalizeClosedEnvelope(order.parentOptions ?? {}, order.productType);
    const form = extractFormFromEnvelope(parentEnvelope) as Record<string, any>;
    const events = await prisma.onboardingEvent.findMany({
      where: { sessionId: order.onboardingSessionId },
      orderBy: { createdAt: "asc" }
    });
    const input =
      order.generationInputJson !== null && order.generationInputJson !== undefined
        ? validateGenerationInput(order.generationInputJson)
        : validateGenerationInput(
            buildGenerationInputV1({
              parentForm: parentEnvelope,
              onboardingEvents: events as unknown as Record<string, unknown>[]
            })
          );
    if (!order.generationInputJson) {
      await prisma.order.update({
        where: { id: orderId },
        data: { generationInputJson: input }
      });
    }
    const seasonId = normalizeSeasonId(form?.season?.seasonId ?? null);
    const seasonAddon = seasonId ? seasonPromptAddon(seasonId, input.languages.primary ?? "fr") : "";

    let promptVersion: string | null = null;
    let promptHash = "";
    let indexKey: number | null = null;
    let scope: "CLIMAX" | "ALL" | null = null;

    if (payload.type === "IMAGE") {
      if (!order.imagePromptsJson) {
        reply.code(409).send({ error: "Image prompts not available yet" });
        return;
      }
      const imagePrompts = createImagePromptsOutputSchema({
        totalPages: input.book.totalPages,
        climaxPagesCount: input.book.climaxPagesCount
      }).parse(order.imagePromptsJson);
      const page = imagePrompts.pages.find((p) => p.page === payload.index);
      if (!page) {
        reply.code(400).send({ error: "Image page not found" });
        return;
      }
      const mode = getImageModeForPage(page.page - 1, input.book.totalPages);
      const rendered = buildPageImageRenderPrompt({
        pagePrompt: page.illustration_prompt,
        input,
        orderId,
        seasonAddon,
        identityHint: imagePrompts.identity?.likeness_target === "high" ? "use_reference_assets" : "",
        mode
      });
      promptVersion = mode === "IDENTITY" ? IMAGE_IDENTITY_PROMPT_VERSION : IMAGE_SCENERY_PROMPT_VERSION;
      promptHash = hashPrompt(rendered);
      indexKey = payload.index;
    } else if (payload.type === "WORKBOOK") {
      const workbookFormParsed =
        workbookFormSchema.safeParse(form).success
          ? (form as WorkbookFormV1)
          : buildWorkbookFormFromContext(form, input);
      const workbookFormValidated = validateWorkbookFormOrThrow(workbookFormParsed);
      const plan = generateWorkbookPlan(workbookFormValidated, orderId);
      const target = plan.pages.find((p) => p.pageIndex === payload.index);
      if (!target) {
        reply.code(400).send({ error: "Workbook page not found" });
        return;
      }
      const promptOut = buildWorkbookPagePrompt(target, workbookFormValidated);
      promptVersion = WORKBOOK_MASTER_PROMPT_VERSION;
      promptHash = hashPrompt(promptOut.prompt);
      indexKey = payload.index;
    } else {
      const continuity = await buildContinuityForOrder({
        orderId,
        fallbackVolumeNumber: input.volumeNumber ?? 1
      });
      const prompt = buildLockedPromptV1(
        input,
        seasonAddon || undefined,
        continuity.continuityBlock
      );
      promptVersion = prompt.promptVersion;
      scope = payload.scope ?? "ALL";
      indexKey = normalizeRegenIndex("STORY", null, scope);
      promptHash = hashPrompt(`${prompt.system}\n${prompt.user}\nscope:${scope}`);
    }

    const artifactKey = {
      orderId,
      type: payload.type,
      index: indexKey,
      promptVersion,
      promptHash
    };

    const existing = await prisma.generationArtifact.findUnique({
      where: {
        orderId_type_index_promptVersion_promptHash: artifactKey as any
      }
    });

    if (existing) {
      reply.send({
        artifactId: existing.id,
        status: existing.status,
        enqueued: false,
        paymentRequired: existing.requiresPayment
      });
      return;
    }

    const free = isFreeRegen(order.regenFreeCount);
    const created = await prisma.$transaction(async (tx) => {
      const artifact = await tx.generationArtifact.create({
        data: {
          orderId,
          type: payload.type,
          index: indexKey,
          scope,
          status: "PENDING",
          promptVersion,
          promptHash,
          reason: payload.reason ?? null,
          isFree: free,
          requiresPayment: !free
        }
      });
      if (free) {
        await tx.order.update({
          where: { id: orderId },
          data: { regenFreeCount: { increment: 1 } }
        });
      }
      return artifact;
    });

    if (!free) {
      reply.send({
        artifactId: created.id,
        status: created.status,
        enqueued: false,
        paymentRequired: true
      });
      return;
    }

    const jobId = `regen-${orderId}-${payload.type}-${indexKey ?? "all"}-${promptHash}`;
    await regenQueue.add(
      "regen",
      {
        orderId,
        artifactId: created.id,
        type: payload.type,
        index: indexKey,
        scope
      },
      {
        jobId,
        attempts: 3,
        removeOnComplete: true,
        removeOnFail: 100
      }
    );

    reply.send({
      artifactId: created.id,
      status: created.status,
      enqueued: true,
      paymentRequired: false
    });
  });

    app.get("/api/orders/:orderNumber/artifacts", async (req, reply) => {
      const orderNumber = (req.params as { orderNumber: string }).orderNumber;
      const token = getDashboardToken(req);
      if (!(await ensureOrderOwnership(orderNumber, token))) {
        reply.code(403).send({ error: "Not authorized" });
        return;
      }
      const order = await findOrderByNumber(orderNumber);
      if (!order) {
        reply.code(404).send({ error: "Order not found" });
        return;
      }
      const artifacts = await prisma.generationArtifact.findMany({
        where: { orderId: order.id },
        orderBy: { createdAt: "desc" }
      });
      const safeArtifacts = artifacts.map(sanitizeArtifact);
      reply.send({ orderNumber: order.orderNumber ?? null, artifacts: safeArtifacts });
    });

    app.get("/api/orders/:orderNumber/download/:kind", async (req, reply) => {
      const { orderNumber, kind } = req.params as { orderNumber: string; kind: string };
      const token = getDashboardToken(req);
      if (!token) {
        reply.code(403).send({ error: "Not authorized" });
        return;
      }
      await handleTokenDownload({ orderNumber, kind, token, reply });
    });

    app.post("/api/orders/:orderNumber/resend-email", async (req, reply) => {
      const { orderNumber } = req.params as { orderNumber: string };
      const order = await findOrderByNumber(orderNumber);
      if (!order) {
        reply.code(404).send({ error: "Order not found" });
        return;
      }
      const orderId = order.id as string;
      const allowed = await canAccessOrderForEmail(req, order);
      if (!allowed) {
        reply.code(403).send({ error: "Not authorized" });
        return;
      }
      if (!order.payerEmail) {
        reply.code(400).send({ error: "Missing payer email" });
        return;
      }
      if (!env.EMAIL_SOLO_MODE) {
        const rate = await checkRateLimit({
          key: `resend-email:${orderNumber}`,
          limit: 1,
          windowSec: 600
        });
        if (!rate.ok) {
          reply.code(429).send({ error: "Too many requests" });
          return;
        }
        if (order.pdfReadyEmailSentAt) {
          const elapsedMs = Date.now() - new Date(order.pdfReadyEmailSentAt).getTime();
          if (elapsedMs < 10 * 60 * 1000) {
            reply.code(429).send({ error: "Too many requests" });
            return;
          }
        }
      }
      const result = await sendPdfReadyEmail({ orderId, force: true });
      if (!result.sent) {
        reply.code(400).send({ error: "Email not sent" });
        return;
      }
      console.log(JSON.stringify({ tag: "[EMAIL]", messageId: result.messageId ?? null }));
      reply.send({ ok: true });
    });
  }
