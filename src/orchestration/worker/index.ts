import { Job, Worker } from "bullmq";
import {
  buildGenerationJobOptions,
  imageGenerationQueue,
  printPrepQueue,
  QUEUE_PRIORITIES,
  regenQueue,
  textGenerationQueue
} from "../queues/index.js";
import { enqueueTextGenerationJob } from "../queues/textJobs.js";
import { prisma } from "../../infra/prisma.js";
import { ArtifactType, Prisma, type GenerationRun } from "@prisma/client";
import { env } from "../../infra/env.js";
import { assertRedisAvailable } from "../../infra/redis.js";
import { createStorageProvider } from "../../providers/storage.js";
import { sendPdfReadyEmail } from "../../services/pdfReadyEmail.js";
import { sendOrderEmailOnce } from "../../services/transactionalEmail.js";
import { safeError } from "../../utils/logSanitizer.js";
import { assertNoForbiddenTerms } from "../../domain/safety/promptSanitizer.js";
import { buildGenerationInputV1 } from "../../domain/generation/inputBuilder.js";
import type { GenerationInputV1 } from "../../domain/generation/generationInput.js";
import { buildStoryPrompt, getActiveStoryPromptVersion } from "../../domain/generation/promptBuilder.js";
import { buildCoverPromptLockedV1 } from "../../domain/generation/coverPromptBuilder.js";
import { generateImagePrompts } from "../../domain/generation/flowB_imagePrompts.js";
import { compileImagePrompt, compileWorkbookPrompt } from "../../domain/generation/compiler.js";
import { validateGenerationInput } from "../../domain/generation/contract.js";
import { createImageGenerator, type ImageReferenceGroups } from "../../providers/image/imageGenerator.js";
import { createLLMProvider, type LLMProvider } from "../../providers/llm/factory.js";
import { ImageRouter } from "../../providers/image/imageRouter.js";
import {
  createIdentityProvider,
  createSceneryProvider,
  isReplicateIdentityEnabled
} from "../../providers/image/imageProvider.js";
import { workbookFormSchema, type WorkbookFormV1 } from "../../domain/contracts/workbookForm.schema.js";
import {
  computeAnswerSheetMode as computeAnswerSheetModeV1,
  computeDefaultLineArtStyle,
  validateWorkbookFormOrThrow,
  validateZoneEcritureLangue
} from "../../domain/workbook/rules.js";
import { generateWorkbookPlan } from "../../domain/workbook/plan.js";
import { buildWorkbookPrompts, buildWorkbookPagePrompt } from "../../domain/workbook/prompts.js";
import { WORKBOOK_THEME_PAGE_IDS, WORKBOOK_ACTIVITY_TYPE_IDS } from "../../domain/catalogs/workbookEnums.js";
import { normalizeSeasonId } from "../../domain/catalogs/season.js";
import { normalizeUniverseId, ensureUniverseMatch } from "../../domain/rules/universe.js";
import {
  generateActivityPdf,
  generateBookPdf,
  generateCorrectionsPdf,
  generateWrapCoverPdf
} from "../../pdf/pdfGenerator.js";
import { sanitizeImageResultsForPdf } from "../../pdf/imageFramingGuard.js";
import { generateStoryWithFallback } from "../../services/textGenerator.js";
import { normalizeStoryOutput } from "../../domain/generation/normalizeStoryOutput.js";
import {
  detectStoryShape,
  stripCompatMirrorsFromV3Candidate
} from "../../domain/generation/storyOutput.schema.js";
import {
  buildFallbackStoryTitle,
  sanitizeStoryTitle,
  validateStoryTitle
} from "../../domain/story/title.js";
import {
  findPdfStructuralViolations,
  resolvePdfStoryFinalFromOrder
} from "../../domain/story/pdfStorySource.js";
import {
  generateBackCoverSummary,
  BACK_COVER_SUMMARY_PROMPT_VERSION
} from "../../services/backCoverSummary.js";
import { generateImageWithFallback, getOrCreatePlaceholderUrl } from "../../services/imageFallback.js";
import { IMAGE_FAILURE_THRESHOLD_RATIO } from "../../config/reliability.js";
import { PRINT } from "../../domain/catalogs/printRules.js";
import { closedBookFormSchemaV1, closedWorkbookFormSchemaV1 } from "../../domain/contracts/closedForm.v1.js";
import { IdentityContext } from "../../imageIdentity/identityStrategy.js";
import { getAssetPublicUrl, saveAsset, saveGeneratedImageFromUrl } from "../../providers/assets/storage.js";
import { generateQrPng } from "../../qr/qr.js";
import { buildRedirectUrl, issueRedirectToken } from "../../services/redirectTokenService.js";
import { buildDashboardUrl, ensureDashboardToken } from "../services/dashboard.js";
import { buildClaimUrl, ensureClaimToken } from "../services/claim.js";
import { resolveCoverStoryMeta } from "../../services/coverStoryMeta.js";
import { createGenerationRun } from "../runs.js";
import { seasonPromptAddon } from "../../domain/prompts/season.js";
import { submitPrintIfNeeded, sweepStuckGelatoOrders } from "../../providers/print/print.js";
import { IMAGE_MASTER_PROMPT_VERSION } from "../../domain/prompts/image.master.js";
import { WORKBOOK_MASTER_PROMPT_VERSION } from "../../domain/prompts/workbook.master.js";
import { IMAGE_SCENERY_PROMPT_VERSION } from "../../domain/prompts/image.scenery.v1.js";
import { IMAGE_IDENTITY_PROMPT_VERSION } from "../../domain/prompts/image.identity.v1.js";
import { buildPrompt, DEFAULT_PROMPT_VERSIONS } from "../../domain/prompts/promptBuilder.js";
import { inspectPdfX } from "../../domain/print/pdfValidation.js";
import { tryConvertToPdfX4 } from "../../domain/print/pdfxConvert.js";
import { BOOK_INTERIOR_SPEC, WORKBOOK_INTERIOR_SPEC } from "../../domain/pdf/spec.js";
import { mergePdfBuffers } from "../../domain/pdf/merge.js";
import {
  assertGenerationInput,
  assertImagePromptsForInput,
  assertStoryOutputForInput,
  assertWorkbookPlan,
  assertWorkbookPromptsEnvelope
} from "../../domain/validation/storedJson.js";
import { getImageModeForPage, STORY_IMAGE_PAGES_TOTAL } from "../../config/imagePlan.js";
import { composeImagePromptWithMode, type ImageMode } from "../../domain/prompts/image.modeBlocks.v1.js";
import { hashPrompt } from "../regeneration.js";
import { buildPrompt as buildMasterPrompt } from "../../domain/prompts/masterPromptBuilder.js";
import type { GenerationContext } from "../../domain/types/generationContext.js";
import { planPagesFromStory } from "../../domain/planning/pagePlanner.js";
import { toPromptVars } from "../../domain/planning/pageVars.js";
import { mockStoryResponse, mockWorkbookResponse } from "../../providers/llm.mock.js";
import { mockImageUrl } from "../../providers/image.mock.js";
import { mockPdfBuffer } from "../../providers/pdf.mock.js";
import { incCounter, logError, logStep, observeTimer } from "../../infra/observability.js";
import { withRetry } from "../../utils/retry.js";
import {
  getStoryWarnings,
  type StoryLlmCallEvent
} from "../../domain/generation/flowA_story.js";
import { runImageWithMetrics } from "../imageMetrics.js";
import { buildContinuityForOrder } from "../../services/seriesContinuity.js";
import { extractCanon } from "../../services/canonExtraction.js";
import { storeCanon } from "../../services/seriesService.js";
import { ensureArtifact } from "../../services/artifactService.js";
import { generateImagesForOrder } from "../../services/imagePipeline.js";
import { exportPageArtifacts } from "../../services/pageArtifactExporter.js";
import { ProviderCircuitOpenError } from "../../services/providerGovernor.js";
import { assertVariationPools } from "../../domain/story/variationPools.js";
import { toPromptArtStyle } from "../../domain/styles/visualStyles.js";
import { buildCommonWorkerOptions, buildTextWorkerOptions } from "./workerOptions.js";
import { computeVariationSeed } from "../../domain/variation/seed.js";
import { buildVariationPack } from "../../domain/variation/variationPack.js";
import { formatVariationBlock } from "../../domain/variation/variationPack.js";
import { computeStoryFingerprint } from "../../domain/variation/fingerprint.js";
import { selectVariationPackForOrder, storeStoryFingerprint } from "../../services/variationService.js";
import { runNarrativeQaLoop } from "../../domain/story/qa/loop.js";
import { validateStoryEngineV2 } from "../../domain/generation/storyEngineV2.js";
import {
  createImageDirectiveContextFromInput,
  getSpreadDirective
} from "../../domain/generation/imageDirectives.js";
import { resolveStoryVisualCoherence } from "../../domain/generation/visualCoherence.js";
import {
  buildSceneryPrompt,
  buildSpreadSceneryDirectives,
  getUniverseVisualProfile,
  resolveImageReferenceSpecs
} from "../../domain/image/promptAdaptation.js";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { OPS_TIMEOUTS } from "../../domain/ops/timeouts.js";
import {
  markFailedTimeout,
  setDone as setOpsDone,
  setError as setOpsError,
  setStep as setOpsStep,
  updateProgress as updateOpsProgress
} from "../../domain/ops/heartbeat.js";
import { withTimeout as withOpsTimeout } from "../../domain/ops/withTimeout.js";
import { assertProgressFresh, assertWithinOrderDuration } from "../../domain/ops/stuckDetector.js";
import { precheckPdfResources } from "../../domain/ops/pdfPrecheck.js";
import { assertSpreadAssetBarrier } from "../../domain/ops/assetBarrier.js";
import {
  initProviderUsage,
  registerProviderCall,
  withProvidersInMetadata
} from "../providerUsage.js";
import { acquireGenerationLock } from "./generationLock.js";
import {
  getOpsSteps,
  getPendingSpreadIndexes,
  getSpreadItemProvider,
  getSpreadItemUrl,
  markBackCoverDone,
  markCoverImageDone,
  markCoverPdfDone,
  markInteriorPdfDone,
  markSpreadDone,
  shouldSkipBackCover,
  shouldSkipCoverImages,
  shouldSkipCoverPdf,
  shouldSkipInteriorPdf
} from "./stepIdempotence.js";

type AssetRefs = {
  child_ref?: string;
  style_refs?: string[];
  comfort_object_ref?: string;
  pet_ref?: string;
  hero_master_ref?: string;
  hero_lora_id?: string | null;
  hero_lora_strength?: number | null;
};

type JobData = {
  orderId: string;
  sessionId?: string;
  runId?: string;
  includeCorrections?: boolean;
  correctionsOnly?: boolean;
  stage?: "text" | "image" | "print";
};

type SessionReferenceUrls = {
  childPhotoUrls: string[];
  parentPhotoUrls: string[];
  comfortObjectUrls: string[];
  petPhotoUrls: string[];
};

type RegenJobData = {
  orderId: string;
  artifactId: string;
  type: "STORY" | "IMAGE" | "WORKBOOK";
  index?: number | null;
  scope?: "CLIMAX" | "ALL" | null;
};

type ProgressStepStatus = "pending" | "running" | "done" | "skipped";
type ProgressSteps = {
  text: ProgressStepStatus;
  images: ProgressStepStatus;
  layout: ProgressStepStatus;
  print: ProgressStepStatus;
};

function hasFinalPdfReady(order: {
  productType: string;
  bookPdfUrl?: string | null;
  workbookPdfUrl?: string | null;
}) {
  if (order.productType === "PACK") {
    return Boolean(order.bookPdfUrl && order.workbookPdfUrl);
  }
  return Boolean(order.bookPdfUrl || order.workbookPdfUrl);
}

let imageActive = 0;
let imageMaxObserved = 0;
const IMAGE_DEFAULT_SIZE = 1024;
const STALE_STEP_RUN_MS = 15 * 60 * 1000;
const AUTO_RECOVERY_SWEEP_INTERVAL_MS = 90 * 1000;
const AUTO_RECOVERY_MIN_DELAY_MS = 2 * 60 * 1000;
const PRINT_STUCK_SWEEP_INTERVAL_MS = 10 * 60 * 1000;

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function parseIsoTimestamp(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function safeOpsUpdate(action: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (err) {
    console.warn(
      JSON.stringify({
        event: "ops_heartbeat_failed",
        action,
        error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
      })
    );
  }
}

async function touchStepHeartbeat(
  orderId: string,
  stepName: "story" | "images" | "pdf" | "upload" | "done",
  progress?: { totalSpreads?: number; totalPages?: number; message?: string }
) {
  await safeOpsUpdate("setStep", () =>
    setOpsStep(orderId, stepName, {
      totalSpreads: progress?.totalSpreads,
      totalPages: progress?.totalPages,
      message: progress?.message
    })
  );
}

async function touchProgressHeartbeat(
  orderId: string,
  payload: {
    spreadsDone?: number;
    totalSpreads?: number;
    pagesDone?: number;
    totalPages?: number;
    message?: string;
  }
) {
  await safeOpsUpdate("updateProgress", () => updateOpsProgress(orderId, payload));
}

function createStoryLlmHeartbeatHooks(orderId: string) {
  const timers = new Map<string, NodeJS.Timeout>();
  const clearTimer = (requestId: string) => {
    const timer = timers.get(requestId);
    if (timer) {
      clearInterval(timer);
      timers.delete(requestId);
    }
  };
  return {
    onLlmCallEvent: async (event: StoryLlmCallEvent) => {
      if (event.phase === "start") {
        await touchProgressHeartbeat(orderId, {
          totalPages: 12,
          message: `story_openai_inflight:${event.stage}:${event.requestId}`
        });
        const timer = setInterval(() => {
          void touchProgressHeartbeat(orderId, {
            totalPages: 12,
            message: `story_openai_inflight:${event.stage}:${event.requestId}`
          });
        }, 10_000);
        timers.set(event.requestId, timer);
        return;
      }
      clearTimer(event.requestId);
      await touchProgressHeartbeat(orderId, {
        totalPages: 12,
        message:
          event.phase === "success"
            ? `story_openai_done:${event.stage}:${event.requestId}`
            : `story_openai_error:${event.stage}:${event.requestId}`
      });
    },
    clearAll() {
      for (const timer of timers.values()) clearInterval(timer);
      timers.clear();
    }
  };
}

async function assertWithinTotalTimeout(params: {
  orderId: string;
  stepName: "story" | "images" | "pdf" | "upload";
  startedAtMs: number;
  timeoutMs: number;
  orderStartedAtMs: number;
  details?: Record<string, unknown>;
}) {
  await assertWithinOrderDuration({
    orderId: params.orderId,
    stepName: params.stepName,
    startedAtMs: params.orderStartedAtMs,
    maxDurationMs: OPS_TIMEOUTS.OPS_MAX_ORDER_DURATION_MS
  });
  const elapsedMs = Date.now() - params.startedAtMs;
  if (elapsedMs <= params.timeoutMs) return;
  await markFailedTimeout({
    orderId: params.orderId,
    stepName: params.stepName,
    message: `Step timeout reached for ${params.stepName} (${params.timeoutMs}ms)`,
    details: {
      elapsedMs,
      timeoutMs: params.timeoutMs,
      ...(params.details ?? {})
    }
  });
  const err = new Error(`Step timeout reached for ${params.stepName}`);
  (err as any).code = "FAILED_TIMEOUT";
  throw err;
}

function sleepMs(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableWorkerError(err: unknown): boolean {
  const source = err as Record<string, unknown>;
  const status =
    typeof source?.status === "number"
      ? source.status
      : typeof source?.statusCode === "number"
      ? source.statusCode
      : typeof (source?.response as Record<string, unknown> | undefined)?.status === "number"
      ? ((source.response as Record<string, unknown>).status as number)
      : null;
  if (typeof status === "number") {
    if (status >= 500) return true;
    if (status === 429 || status === 408) return true;
    return false;
  }
  const code = String(source?.code ?? "").toUpperCase();
  if (
    code === "ETIMEDOUT" ||
    code === "ECONNRESET" ||
    code === "ECONNREFUSED" ||
    code === "EAI_AGAIN" ||
    code === "ENOTFOUND" ||
    code === "ERR_NETWORK"
  ) {
    return true;
  }
  if (code === "FAILED_TIMEOUT") return true;
  const message = String(source?.message ?? "").toLowerCase();
  if (message.includes("timeout")) return true;
  if (message.includes("network")) return true;
  if (message.includes("temporarily unavailable")) return true;
  return false;
}

async function sendPdfReadyEmailIfNeeded(orderId: string) {
  const result = await sendPdfReadyEmail({ orderId });
  if (!result.sent) return;
  console.log(
    JSON.stringify({
      tag: "[EMAIL]",
      messageId: result.messageId ?? null
    })
  );
}

await assertRedisAvailable();
assertVariationPools(env.NODE_ENV === "production");
startAutoRecoveryTicker();
startPrintStuckTicker();

async function withImageConcurrency<T>(fn: () => Promise<T>) {
  const limit = Math.max(1, env.IMAGE_WORKER_CONCURRENCY);
  while (imageActive >= limit) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  imageActive += 1;
  imageMaxObserved = Math.max(imageMaxObserved, imageActive);
  try {
    return await fn();
  } finally {
    imageActive -= 1;
  }
}

export function getImageConcurrencyStats() {
  return { active: imageActive, maxObserved: imageMaxObserved, limit: env.IMAGE_WORKER_CONCURRENCY };
}

type OrderWithRelations = Prisma.OrderGetPayload<{
  include: { shippingAddress: true; printOrder: true };
}>;

type StageContext = {
  order: OrderWithRelations;
  run: GenerationRun;
  generationJobId: string | null;
  stage: "text" | "image" | "print";
  startedAt: number;
  orderStartedAt: number;
  parentEnvelope: Record<string, unknown>;
  form: Record<string, any>;
  identityContext: IdentityContext | null;
  dashboardConfig: { enabled: boolean; qrPlacement: "end" | "inside_cover" | "both" };
  qrPng: Buffer | null;
  qrUrl: string | null;
  qrTargetUrl: string | null;
  dashboardUrl: string | null;
  events: Array<Record<string, unknown>>;
  runMetrics: Record<string, unknown> | null;
};

function defaultProgressSteps(order: { productType: string; printIncluded: boolean }): ProgressSteps {
  return {
    text: "pending",
    images: order.productType === "WORKBOOK" ? "skipped" : "pending",
    layout: "pending",
    print:
      order.printIncluded && env.PRINT_ENABLED && !env.ODYSSEY_SIM_SKIP_PRINT
        ? "pending"
        : "skipped"
  };
}

function buildBackCoverAgeLine(age: number | null): string | null {
  if (age === null || age === undefined || Number.isNaN(age)) return null;
  if (age >= 3 && age <= 5) return "Pensé pour les jeunes lecteurs de 3 à 5 ans.";
  if (age >= 6 && age <= 9) return "Pensé pour les jeunes lecteurs de 6 à 9 ans.";
  if (age >= 10 && age <= 12) return "Pensé pour les jeunes lecteurs de 10 à 12 ans.";
  return null;
}

export const __test__buildBackCoverAgeLine = buildBackCoverAgeLine;

function mergeProgressSteps(
  current: unknown,
  order: { productType: string; printIncluded: boolean },
  next: Partial<ProgressSteps>
): ProgressSteps {
  const base =
    current && typeof current === "object" ? (current as ProgressSteps) : defaultProgressSteps(order);
  return { ...base, ...next };
}

function normalizeStoryPages(storyJson: any): Array<{ page: number; text: string }> {
  if (!storyJson) return [];
  if (Array.isArray(storyJson)) return storyJson as Array<{ page: number; text: string }>;
  if (Array.isArray(storyJson.pages)) return storyJson.pages as Array<{ page: number; text: string }>;
  if (Array.isArray(storyJson.story_pages)) return storyJson.story_pages as Array<{ page: number; text: string }>;
  return [];
}

function spreadStorageKey(orderId: string, page: number): string {
  return `orders/${orderId}/spreads/${String(Math.max(0, Math.trunc(page))).padStart(2, "0")}.png`;
}

function coverStorageKey(orderId: string, side: "front" | "back"): string {
  return `orders/${orderId}/covers/${side}.png`;
}

function normalizeImageResults(results: any): Array<{ page: number; url?: string | null }> {
  if (!Array.isArray(results)) return [];
  return results
    .map((item) => ({
      page: Number(item?.page),
      url: typeof item?.url === "string" ? item.url : null
    }))
    .filter((item) => Number.isFinite(item.page));
}

function shouldUseDeterministicQaMode() {
  return env.NODE_ENV === "test" || env.ODYSSEY_SIM_MODE || env.LLM_PROVIDER === "mock";
}

function shouldRunNarrativeQaRewrites() {
  return shouldUseDeterministicQaMode() || isTruthyEnvFlag(process.env.LOCAL_PROSE_EXPANSION_ENABLED);
}

function isTruthyEnvFlag(value: string | undefined): boolean {
  const normalized = String(value ?? "")
    .trim()
    .toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

function shouldRequireQaFinalOk() {
  if (env.NODE_ENV === "test") return false;
  return !isTruthyEnvFlag(process.env.STORY_QA_ALLOW_BEST_EFFORT);
}

function assertQaFinalOkOrThrow(params: {
  orderId: string;
  phase: "story" | "story_regen";
  qaLoop: { finalValidation: { ok: boolean; issues: Array<{ code: string; page: number }> } };
}) {
  if (params.qaLoop.finalValidation.ok || !shouldRequireQaFinalOk()) return;
  const issueTags = params.qaLoop.finalValidation.issues
    .slice(0, 8)
    .map((issue) => `${issue.code}@${issue.page}`);
  const err = new Error(
    `FAILED_QUALITY: QA final validation failed (${params.phase})` +
      (issueTags.length ? ` [${issueTags.join(", ")}]` : "")
  );
  (err as any).code = "FAILED_QUALITY";
  throw err;
}

function createQaLlmProvider(): LLMProvider | undefined {
  if (shouldUseDeterministicQaMode()) return undefined;
  return createLLMProvider({
    provider: env.LLM_PROVIDER,
    apiKey: env.OPENAI_API_KEY,
    baseUrl: env.OPENAI_BASE_URL,
    model: env.OPENAI_MODEL,
    timeoutMs: env.LLM_TIMEOUT_MS
  });
}

async function ensureVariationSeed(order: OrderWithRelations): Promise<string> {
  const existing = typeof (order as any).variationSeed === "string" ? (order as any).variationSeed : null;
  if (existing && existing.trim()) return existing;
  const computed = computeVariationSeed(order.id, order.createdAt, env.SEED_SALT ?? "dev");
  await prisma.order.update({
    where: { id: order.id },
    data: { variationSeed: computed } as Prisma.OrderUncheckedUpdateInput
  });
  return computed;
}

function extractVariationMeta(order: OrderWithRelations): {
  seedBase?: string;
  bump?: number;
} {
  const promptJson =
    order.generationPromptJson && typeof order.generationPromptJson === "object"
      ? (order.generationPromptJson as Record<string, any>)
      : null;
  const variation = promptJson?.variation ?? null;
  const seedBase =
    typeof variation?.seedBase === "string"
      ? variation.seedBase
      : typeof variation?.seedUsed === "string"
      ? variation.seedUsed
      : undefined;
  const bump = typeof variation?.bump === "number" ? variation.bump : undefined;
  return { seedBase, bump };
}


function getStepName(stage: "text" | "image" | "print", productType: string) {
  if (stage === "text") {
    return productType === "WORKBOOK" ? "workbook" : "story";
  }
  if (stage === "image") return "images";
  return "pdf";
}

function shouldSkipStage(order: OrderWithRelations, stage: "text" | "image" | "print") {
  if (stage === "text") {
    if (order.productType === "WORKBOOK") return Boolean(order.workbookJson);
    if (order.productType === "PACK") {
      return Boolean(order.storyJson && order.imagePromptsJson && order.workbookJson);
    }
    return Boolean(order.storyJson && order.imagePromptsJson);
  }
  if (stage === "image") {
    return Boolean(order.imageResultsJson);
  }
  if (stage === "print") {
    if (order.productType === "PACK") {
      return Boolean(order.bookPdfUrl && order.workbookPdfUrl);
    }
    return Boolean(order.bookPdfUrl || order.workbookPdfUrl);
  }
  return false;
}

function resolvePipelineStep(stage: "text" | "image" | "print", productType: string) {
  if (stage === "text") return productType === "WORKBOOK" ? "WORKBOOK" : "TEXT";
  if (stage === "image") return "IMAGE";
  if (productType === "WORKBOOK") return "PDF_WORKBOOK";
  if (productType === "PACK") return "PDF_PACK";
  return "PDF_BOOK";
}

async function claimStepRun(params: {
  orderId: string;
  step: "TEXT" | "IMAGE" | "PDF_BOOK" | "PDF_WORKBOOK" | "PDF_PACK" | "PRINT" | "WORKBOOK";
  version: string;
  allowSteal: boolean;
  generationRunId?: string | null;
}) {
  const { orderId, step, version, allowSteal, generationRunId } = params;
  try {
    const created = await prisma.stepRun.create({
      data: { orderId, step, version, status: "RUNNING" }
    });
    return {
      shouldSkip: false,
      stepRunId: created.id,
      reason: "created" as const,
      existingStatus: null as string | null
    };
  } catch (err: any) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const existing = await prisma.stepRun.findUnique({
        where: { orderId_step_version: { orderId, step, version } }
      });
      if (!existing) {
        return {
          shouldSkip: false,
          stepRunId: null,
          reason: "missing_after_conflict" as const,
          existingStatus: null as string | null
        };
      }
      if (existing.status === "DONE") {
        return {
          shouldSkip: true,
          stepRunId: existing.id,
          reason: "already_done" as const,
          existingStatus: existing.status
        };
      }
      const staleRunning =
        existing.status === "RUNNING" &&
        existing.updatedAt.getTime() < Date.now() - STALE_STEP_RUN_MS;
      let replacedByNewRun = false;
      if (existing.status === "RUNNING" && generationRunId) {
        const order = await prisma.order.findUnique({
          where: { id: orderId },
          select: { metadata: true }
        });
        const ops =
          order?.metadata && typeof order.metadata === "object" && !Array.isArray(order.metadata)
            ? ((order.metadata as Record<string, unknown>).ops as Record<string, unknown> | undefined)
            : undefined;
        const activeGenerationRunId =
          typeof ops?.generationRunId === "string" ? ops.generationRunId.trim() : null;
        const activeStartedAt =
          typeof ops?.startedAt === "string" ? Date.parse(ops.startedAt) : Number.NaN;
        replacedByNewRun =
          activeGenerationRunId === generationRunId &&
          Number.isFinite(activeStartedAt) &&
          activeStartedAt > existing.updatedAt.getTime();
      }
      if (existing.status === "ERROR" || allowSteal || staleRunning || replacedByNewRun) {
        const updated = await prisma.stepRun.update({
          where: { orderId_step_version: { orderId, step, version } },
          data: { status: "RUNNING", startedAt: new Date(), finishedAt: null }
        });
        return {
          shouldSkip: false,
          stepRunId: updated.id,
          reason:
            existing.status === "ERROR"
              ? "recover_error"
              : staleRunning
                ? "recover_stale"
                : replacedByNewRun
                  ? "recover_replaced_run"
                  : "steal",
          existingStatus: existing.status
        };
      }
      return {
        shouldSkip: true,
        stepRunId: existing.id,
        reason: "running_locked",
        existingStatus: existing.status
      };
    }
    throw err;
  }
}
async function markStepRunDone(stepRunId: string | null, status: "DONE" | "ERROR") {
  if (!stepRunId) return;
  await prisma.stepRun.update({
    where: { id: stepRunId },
    data: { status, finishedAt: status === "DONE" ? new Date() : undefined }
  });
}

async function processWorkbookStage(ctx: StageContext): Promise<Record<string, unknown> | null> {
  const { order, run, stage, startedAt, orderStartedAt, parentEnvelope, form, events } = ctx;
  let runMetrics = ctx.runMetrics;
  const orderId = order.id;

  const closedEnvelope = extractClosedFormEnvelope(parentEnvelope);
  const workbookForm = closedEnvelope?.productType === "WORKBOOK" ? closedEnvelope.form : null;
  const formUniverse = normalizeUniverseId(form?.universe ?? form?.universeCategory);
  const lastBookUniverse = await fetchLastBookUniverse(order.onboardingSessionId);
  let resolvedUniverse = formUniverse ?? lastBookUniverse;
  if (!resolvedUniverse) {
    throw new Error("Universe is required for workbook");
  }
  if (lastBookUniverse) {
    resolvedUniverse = ensureUniverseMatch(lastBookUniverse, resolvedUniverse, env);
  }
  form.universe = resolvedUniverse;
  form.themePage = resolvedUniverse;
  if (workbookForm && !("universe" in workbookForm)) {
    (workbookForm as any).universe = resolvedUniverse;
    (workbookForm as any).themePage = resolvedUniverse;
  } else if (workbookForm && (workbookForm as any).universe) {
    (workbookForm as any).universe = resolvedUniverse;
    (workbookForm as any).themePage = resolvedUniverse;
  }

  const baseInput = await getOrBuildGenerationInput({
    order,
    parentEnvelope,
    events
  });
  const contractInput = buildContractInput(baseInput);

  if (stage === "text") {
    await touchStepHeartbeat(orderId, "story", {
      totalPages: contractInput.book.totalPages
    });
    if (order.workbookJson) {
      if (!order.workbookCorrectionsJson && (order.workbookJson as any)?.corrections) {
        await prisma.order.update({
          where: { id: orderId },
          data: { workbookCorrectionsJson: (order.workbookJson as any).corrections as Prisma.InputJsonValue }
        });
      }
      logStage("workbook_text_skip", { orderId, stage });
      await prisma.order.update({
        where: { id: orderId },
        data: { progressSteps: mergeProgressSteps(order.progressSteps, order, { text: "done", images: "skipped" }) }
      });
      if (order.productType === "WORKBOOK") {
        await enqueuePrintStage({ orderId, sessionId: order.onboardingSessionId, runId: run.id });
      }
      return runMetrics;
    }
    const compiled = compileWorkbookPrompt(contractInput);
    const workbookPayload = mockWorkbookResponse();
    const validated = assertWorkbookPayload(workbookPayload);
    const existingPromptJson =
      order.generationPromptJson && typeof order.generationPromptJson === "object"
        ? (order.generationPromptJson as Record<string, unknown>)
        : {};
    await prisma.order.update({
      where: { id: orderId },
      data: {
        generationInputJson: contractInput,
        generationPromptJson: {
          ...existingPromptJson,
          workbookPrompt: compiled
        } as Prisma.InputJsonValue,
        workbookPromptsJson: validated as Prisma.InputJsonValue,
        workbookJson: validated as Prisma.InputJsonValue,
        workbookCorrectionsJson: validated.corrections as Prisma.InputJsonValue,
        status: "QUEUED",
        progressSteps: mergeProgressSteps(order.progressSteps, order, { text: "done", images: "skipped" })
      }
    });
    logStage("workbook_text_done_contract", { orderId, stage });
    if (order.productType === "WORKBOOK") {
      await enqueuePrintStage({ orderId, sessionId: order.onboardingSessionId, runId: run.id });
    }
    return runMetrics;
  }

  if (stage === "image") {
    await touchStepHeartbeat(orderId, "images", { message: "workbook_image_stage_skipped" });
    logStage("workbook_images_skip", { orderId, stage });
    await prisma.order.update({
      where: { id: orderId },
      data: { progressSteps: mergeProgressSteps(order.progressSteps, order, { images: "skipped" }) }
    });
    return runMetrics;
  }

  if (stage === "print" && order.workbookJson && !order.workbookPlanJson) {
    await touchStepHeartbeat(orderId, "pdf", { message: "workbook_pdf_start" });
    await assertWithinTotalTimeout({
      orderId,
      stepName: "pdf",
      startedAtMs: startedAt,
      timeoutMs: OPS_TIMEOUTS.PDF_TOTAL_TIMEOUT_MS,
      orderStartedAtMs: orderStartedAt
    });
    if (order.workbookPdfUrl) {
      logStage("workbook_pdf_skip", { orderId, stage });
      await prisma.order.update({
        where: { id: orderId },
        data: {
          progressSteps: mergeProgressSteps(order.progressSteps, order, {
            text: "done",
            images: "skipped",
            layout: "done",
            print:
              order.printIncluded && env.PRINT_ENABLED && !env.ODYSSEY_SIM_SKIP_PRINT
                ? "done"
                : "skipped"
          })
        }
      });
      return runMetrics;
    }
    if (!order.workbookCorrectionsJson && (order.workbookJson as any)?.corrections) {
      await prisma.order.update({
        where: { id: orderId },
        data: { workbookCorrectionsJson: (order.workbookJson as any).corrections as Prisma.InputJsonValue }
      });
    }
    const storage = createDefaultStorageProvider();
    const workbookActivities = (order.workbookJson as any)?.activities ?? [];
    const workbookImages = sanitizeImageResultsForPdf(
      (order.workbookImageResultsJson as any)?.activities ?? [],
      "workbook"
    );
    const workbookPrecheck = precheckPdfResources({
      imageResults: workbookImages,
      totalPages: Math.max(1, workbookActivities.length),
      placeholderUrl: await getOrCreatePlaceholderUrl()
    });
    if (workbookPrecheck.missingPages.length > 0 || workbookPrecheck.missingLocalFiles.length > 0) {
      console.warn(
        JSON.stringify({
          event: "pdf_precheck_missing_workbook_images",
          orderId,
          missingPages: workbookPrecheck.missingPages.length,
          missingLocalFiles: workbookPrecheck.missingLocalFiles.length
        })
      );
    }
    await assertProgressFresh({ orderId, stepName: "pdf", ttlMs: OPS_TIMEOUTS.STUCK_TTL_MS });
    const workbookBuffer = await withOpsTimeout(
      withRetry(
        () =>
          generateActivityPdf({
            title:
              (order.metadata as any)?.coverMeta?.workbookTitle ?? "Cahier d'activites",
            activityPages: workbookActivities,
            imageResults: workbookPrecheck.normalizedResults,
            qrUrl: order.qrUrl ?? null,
            childAge: Number(contractInput.child.age ?? 7)
          }),
        {
          attempts: Math.max(1, OPS_TIMEOUTS.LLM_RETRY_MAX + 1),
          delayMs: 1000,
          backoff: 2,
          timeoutMs: OPS_TIMEOUTS.PDF_TIMEOUT_MS,
          retryOn: isRetryableWorkerError
        }
      ),
      OPS_TIMEOUTS.PDF_TIMEOUT_MS,
      { stepName: "pdf", orderId, details: { kind: "workbook" } }
    );
    await touchStepHeartbeat(orderId, "upload", { message: "workbook_pdf_upload_start" });
    const storedWorkbook = await withOpsTimeout(
      storage.savePdf(workbookBuffer, `orders/${orderId}/pdf/workbook.pdf`),
      OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
      { stepName: "upload", orderId, details: { kind: "workbook_pdf" } }
    );
    await touchProgressHeartbeat(orderId, { pagesDone: 1, totalPages: 1, message: "workbook_pdf_uploaded" });
    console.log(JSON.stringify({ tag: "[PDF]", orderId, kind: "workbook" }));
    await ensureArtifact({
      orderId,
      jobId: ctx.generationJobId,
      type: "PDF_WORKBOOK",
      url: storedWorkbook.url,
      storageKey: storedWorkbook.path,
      mimeType: "application/pdf"
    });
    let workbookPrintPdfUrl: string | null = null;
    let workbookPrintPdfKey: string | null = null;
    if (order.printIncluded && env.PRINT_ENABLED) {
      const preparedWorkbook = await withOpsTimeout(
        preparePrintPdf({
          buffer: workbookBuffer,
          storedUrl: storedWorkbook.url,
          storedKey: storedWorkbook.path,
          storage,
          filenameBase: `workbook-${orderId}`
        }),
        OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
        { stepName: "upload", orderId, details: { kind: "workbook_print_pdf" } }
      );
      workbookPrintPdfUrl = preparedWorkbook.url;
      workbookPrintPdfKey = preparedWorkbook.storageKey ?? null;
    }

    let correctionsUrl: string | null = null;
    if (order.workbookCorrectionsJson) {
      await assertWithinTotalTimeout({
        orderId,
        stepName: "pdf",
        startedAtMs: startedAt,
        timeoutMs: OPS_TIMEOUTS.PDF_TOTAL_TIMEOUT_MS,
        orderStartedAtMs: orderStartedAt
      });
      await assertProgressFresh({ orderId, stepName: "pdf", ttlMs: OPS_TIMEOUTS.STUCK_TTL_MS });
      const correctionsBuffer = await withOpsTimeout(
        withRetry(
          () =>
            generateCorrectionsPdf({
              title: "Corrections",
              corrections: order.workbookCorrectionsJson as any,
              qrUrl: order.qrUrl ?? null,
              childAge: Number(contractInput.child.age ?? 7)
            }),
          {
            attempts: Math.max(1, OPS_TIMEOUTS.LLM_RETRY_MAX + 1),
            delayMs: 1000,
            backoff: 2,
            timeoutMs: OPS_TIMEOUTS.PDF_TIMEOUT_MS,
            retryOn: isRetryableWorkerError
          }
        ),
        OPS_TIMEOUTS.PDF_TIMEOUT_MS,
        { stepName: "pdf", orderId, details: { kind: "workbook_corrections" } }
      );
      await touchStepHeartbeat(orderId, "upload", { message: "workbook_corrections_upload_start" });
      const storedCorrections = await withOpsTimeout(
        storage.savePdf(correctionsBuffer, `orders/${orderId}/pdf/workbook-corrections.pdf`),
        OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
        { stepName: "upload", orderId, details: { kind: "workbook_corrections" } }
      );
      await touchProgressHeartbeat(orderId, { pagesDone: 2, totalPages: 2, message: "workbook_corrections_uploaded" });
      console.log(JSON.stringify({ tag: "[PDF]", orderId, kind: "corrections" }));
      correctionsUrl = storedCorrections.url;
      await ensureArtifact({
        orderId,
        jobId: ctx.generationJobId,
        type: "PDF_CORRECTIONS",
        url: storedCorrections.url,
        storageKey: storedCorrections.path,
        mimeType: "application/pdf"
      });
    }

    const metadataForCover = (order.metadata ?? {}) as Record<string, any>;
    const coverMeta =
      metadataForCover.coverMeta && typeof metadataForCover.coverMeta === "object"
        ? (metadataForCover.coverMeta as Record<string, any>)
        : {};
    const assetsForCover = (order.assetsJson ?? {}) as Record<string, any>;
    let workbookCoverPdfUrl: string | null =
      typeof assetsForCover.workbookCoverPdfUrl === "string"
        ? assetsForCover.workbookCoverPdfUrl
        : null;
    let workbookCoverPdfKey: string | null =
      typeof assetsForCover.workbookCoverPdfKey === "string"
        ? assetsForCover.workbookCoverPdfKey
        : null;
    if (!workbookCoverPdfKey) {
      const storyTitleFromOrder =
        typeof (order.storyJson as any)?.title === "string"
          ? String((order.storyJson as any).title)
          : null;
      const workbookTitle =
        typeof coverMeta.workbookTitle === "string" && coverMeta.workbookTitle.trim()
          ? coverMeta.workbookTitle.trim()
          : typeof storyTitleFromOrder === "string" && storyTitleFromOrder.trim()
          ? `${storyTitleFromOrder.trim().split(/\s+/)[0]} - Cahier d'activites`
          : "Cahier d'activites";
      const storyTitle =
        typeof coverMeta.storyTitle === "string" && coverMeta.storyTitle.trim()
          ? coverMeta.storyTitle.trim()
          : "Cap sur l'horizon";
      const workbookBackBlurb =
        typeof coverMeta.workbookBackBlurb === "string" && coverMeta.workbookBackBlurb.trim()
          ? coverMeta.workbookBackBlurb.trim()
          : "Exercices progressifs en lien direct avec l'odyssee.";
      const qrTargetUrl =
        typeof metadataForCover.qrTargetUrl === "string" && metadataForCover.qrTargetUrl.trim()
          ? metadataForCover.qrTargetUrl.trim()
          : ctx.qrTargetUrl;
      if (!qrTargetUrl || !/^https?:\/\//i.test(qrTargetUrl)) {
        const qualityErr = new Error("FAILED_QUALITY: missing workbook cover QR target URL");
        (qualityErr as any).code = "FAILED_QUALITY";
        throw qualityErr;
      }
      const workbookTotalPages = Math.max(1, workbookActivities.length);
      const workbookCoverBuffer = await withOpsTimeout(
        withRetry(
          () =>
            generateWrapCoverPdf({
              productType: "WORKBOOK_A5",
              totalPages: workbookTotalPages,
              storyTitle,
              workbookTitle,
              childName: contractInput.child.name,
              subtitle: `Cahier d'activites pour ${contractInput.child.name.split(/\s+/)[0] ?? contractInput.child.name}`,
              siteUrl:
                env.SITE_URL ??
                env.PUBLIC_SITE_URL ??
                env.PUBLIC_BASE_URL ??
                env.APP_BASE_URL ??
                null,
              qrTargetUrl,
              workbookBackBlurb,
              universeId: contractInput.narrative.universeCategory
            }),
          {
            attempts: Math.max(1, OPS_TIMEOUTS.LLM_RETRY_MAX + 1),
            delayMs: 1000,
            backoff: 2,
            timeoutMs: OPS_TIMEOUTS.PDF_TIMEOUT_MS,
            retryOn: isRetryableWorkerError
          }
        ),
        OPS_TIMEOUTS.PDF_TIMEOUT_MS,
        { stepName: "pdf", orderId, details: { kind: "workbook_cover" } }
      );
      if (workbookCoverBuffer.byteLength < 8_000) {
        const qualityErr = new Error("FAILED_QUALITY: workbook cover PDF too small");
        (qualityErr as any).code = "FAILED_QUALITY";
        throw qualityErr;
      }
      const storedWorkbookCover = await withOpsTimeout(
        storage.savePdf(workbookCoverBuffer, `orders/${orderId}/pdf/workbook-cover-wrap.pdf`),
        OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
        { stepName: "upload", orderId, details: { kind: "workbook_cover" } }
      );
      workbookCoverPdfUrl = storedWorkbookCover.url;
      workbookCoverPdfKey = storedWorkbookCover.path;
      await ensureArtifact({
        orderId,
        jobId: ctx.generationJobId,
        type: "PRINT_COVER",
        url: storedWorkbookCover.url,
        storageKey: storedWorkbookCover.path,
        mimeType: "application/pdf",
        pageNumber: 2
      });
    }

    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: "DONE",
        finishedAt: new Date(),
        errorCode: null,
        errorMessage: null,
        workbookPdfUrl: storedWorkbook.url,
        assetsJson: {
          ...(order.assetsJson && typeof order.assetsJson === "object"
            ? (order.assetsJson as Record<string, unknown>)
            : {}),
          workbookPdfKey: storedWorkbook.path,
          workbookPrintPdfKey: workbookPrintPdfKey ?? undefined,
          workbookCoverPdfKey: workbookCoverPdfKey ?? undefined,
          workbookCoverPdfUrl: workbookCoverPdfUrl ?? undefined,
          correctionsPdfKey: correctionsUrl ? `orders/${orderId}/pdf/workbook-corrections.pdf` : undefined
        } as Prisma.InputJsonValue,
        metadata: {
          ...(order.metadata && typeof order.metadata === "object"
            ? (order.metadata as Record<string, unknown>)
            : {}),
          assets: {
            ...((order.metadata as any)?.assets ?? {}),
            workbook: {
              ...((order.metadata as any)?.assets?.workbook ?? {}),
              coverPdfUrl: workbookCoverPdfUrl ?? undefined,
              coverPdfKey: workbookCoverPdfKey ?? undefined
            }
          }
        } as Prisma.InputJsonValue,
        links: {
          ...(typeof order.links === "object" ? (order.links as Record<string, any>) : {}),
          workbookPdf: storedWorkbook.url,
          workbookPrintPdf: workbookPrintPdfUrl ?? undefined,
          correctionsPdf: correctionsUrl ?? undefined,
          pdfStatus: "PDF_OK"
        },
        progressSteps: mergeProgressSteps(order.progressSteps, order, {
          text: "done",
          images: "skipped",
          layout: "done",
          print:
            order.printIncluded && env.PRINT_ENABLED && !env.ODYSSEY_SIM_SKIP_PRINT
              ? "done"
              : "skipped"
        })
      }
    });
    console.log(JSON.stringify({ tag: "[ORDER]", orderId, status: "DONE" }));

    await sendPdfReadyEmailIfNeeded(orderId);

    if (order.printIncluded && env.PRINT_ENABLED && !env.ODYSSEY_SIM_SKIP_PRINT) {
      try {
        const assets = (order.assetsJson ?? {}) as Record<string, unknown>;
        const links = (order.links ?? {}) as Record<string, unknown>;
        const packBookPdfUrl =
          typeof links.bookPrintPdf === "string"
            ? links.bookPrintPdf
            : typeof order.bookPdfUrl === "string"
            ? order.bookPdfUrl
            : null;
        const packBookPdfKey =
          typeof assets.bookPrintPdfKey === "string"
            ? assets.bookPrintPdfKey
            : typeof assets.bookPdfKey === "string"
            ? assets.bookPdfKey
            : null;

        await submitPrintIfNeeded({
          order,
          shippingAddress: order.shippingAddress ?? null,
          bookPdfUrl: packBookPdfUrl,
          bookPdfKey: packBookPdfKey,
          workbookPdfUrl: workbookPrintPdfUrl ?? storedWorkbook.url,
          workbookPdfKey: workbookPrintPdfKey ?? storedWorkbook.path
        });
      } catch (err: any) {
        console.error(
          JSON.stringify({
            event: "print_submit_failed",
            orderId,
            error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
          })
        );
        await prisma.order.update({
          where: { id: orderId },
          data: {
            printStatus: "FAILED",
            progressSteps: mergeProgressSteps(order.progressSteps, order, { print: "skipped" })
          }
        });
      }
    }

    logStage("workbook_done", {
      orderId,
      stage,
      durationMs: Date.now() - startedAt
    });
    runMetrics = await recordRunMetrics({
      runId: run?.id ?? null,
      metrics: runMetrics,
      stage,
      durationMs: Date.now() - startedAt
    });
    return runMetrics;
  }

  return runMetrics;
}

async function processBookStage(ctx: StageContext): Promise<Record<string, unknown> | null> {
  const {
    order,
    run,
    stage,
    startedAt,
    orderStartedAt,
    parentEnvelope,
    form,
    identityContext,
    events
  } = ctx;
  let runMetrics = ctx.runMetrics;
  const orderId = order.id;

  const baseInput = await getOrBuildGenerationInput({
    order,
    parentEnvelope,
    events
  });
  const contractInput = buildContractInput(baseInput);
  const languagePrimary = contractInput.languages.primary ?? "fr";
  const seasonId = normalizeSeasonIdFromForm(form, run.seasonId);
  const seasonAddon = seasonId ? seasonPromptAddon(seasonId, languagePrimary) : "";

  if (stage === "text") {
    await touchStepHeartbeat(orderId, "story", {
      totalPages: contractInput.book.totalPages
    });
    if (order.storyJson && order.imagePromptsJson) {
      const volume = await prisma.volume.findUnique({ where: { orderId } });
      if (volume && !volume.canonSummary) {
        const story = normalizeStoryOutput(
          assertStoryOutputForInput(order.storyJson, contractInput)
        );
        const canon = extractCanon({ input: contractInput, story });
        await storeCanon({
          orderId,
          canonSummary: canon.summary,
          canonFacts: canon.facts as Record<string, unknown>
        });
      }
      logStage("book_text_skip", { orderId, stage });
      logPipelineTrace(orderId, "TEXT_OUTLINE_DONE", { skipped: true });
      logPipelineTrace(orderId, "TEXT_DRAFT_DONE", { skipped: true });
      logPipelineTrace(orderId, "TEXT_REFINE_DONE", { skipped: true });
      await prisma.order.update({
        where: { id: orderId },
        data: { progressSteps: mergeProgressSteps(order.progressSteps, order, { text: "done" }) }
      });
      await enqueueImageStage({ orderId, sessionId: order.onboardingSessionId, runId: run.id });
      return runMetrics;
    }

    const storyPromptVersion = getActiveStoryPromptVersion();
    const continuity = await buildContinuityForOrder({
      orderId,
      fallbackVolumeNumber: contractInput.volumeNumber ?? 1
    });
    const storedVariation = extractVariationMeta(order);
    let variationSeedUsed = storedVariation.seedBase ?? null;
    let variationPack = variationSeedUsed
      ? buildVariationPack({
          seed: variationSeedUsed,
          bump: storedVariation.bump ?? 0,
          totalPages: contractInput.book.totalPages,
          ageMode: contractInput.aging.mode,
          universeId: contractInput.narrative.universeCategory ?? "",
          seasonId
        })
      : null;
    if (!variationPack) {
      const variationSeedBase = await ensureVariationSeed(order);
      const variationSelection = await selectVariationPackForOrder({
        orderId,
        baseSeed: variationSeedBase,
        input: contractInput,
        seasonId
      });
      variationPack = variationSelection.pack;
      variationSeedUsed = variationSelection.seedUsed;
    }
    if (!variationPack || !variationSeedUsed) {
      throw new Error("VARIATION_PACK_MISSING");
    }

    await assertWithinTotalTimeout({
      orderId,
      stepName: "story",
      startedAtMs: startedAt,
      timeoutMs: OPS_TIMEOUTS.STORY_TIMEOUT_MS,
      orderStartedAtMs: orderStartedAt
    });
    const storyLlmHooks = createStoryLlmHeartbeatHooks(orderId);
    let storyResult;
    try {
      storyResult = await withOpsTimeout(
        generateStoryWithFallback(
          contractInput,
          undefined,
          continuity.continuityBlock,
          variationSeedUsed,
          {
            variationSeed: variationSeedUsed ?? undefined,
            variationPack: variationPack ?? undefined,
            seasonId
          },
          {
            ...storyLlmHooks,
            traceContext: { orderId, runId: run.id }
          }
        ),
        OPS_TIMEOUTS.STORY_TIMEOUT_MS,
        {
          stepName: "story",
          orderId,
          details: { operation: "generate_story" }
        }
      );
    } catch (err: any) {
      const candidateStory =
        err?.storyCandidate && typeof err.storyCandidate === "object" ? err.storyCandidate : null;
      if (candidateStory) {
        const storyResultLike = {
          story: candidateStory,
          status: "TEXT_ERROR_CANDIDATE",
          variation: {
            seedUsed: variationSeedUsed ?? "unknown",
            bumpUsed: variationPack?.bump ?? 0,
            templateId: variationPack?.template?.id ?? "unknown"
          },
          debug: {
            llm: err?.storyDebug ?? null,
            fallbackTrigger: {
              name: typeof err?.name === "string" ? err.name : undefined,
              code: typeof err?.code === "string" ? err.code : undefined,
              message: String(err?.message ?? "Unknown error")
            },
            validation: err?.storyValidation ?? null
          }
        } as any;
        const errorSnapshot = buildStoryJsonRawSnapshot({
          storyResult: storyResultLike,
          phase: "text",
          orderId,
          runId: run.id
        });
        await persistStoryJsonRawSnapshot({
          orderId,
          runId: run.id,
          snapshot: errorSnapshot
        });
      }
      throw err;
    } finally {
      storyLlmHooks.clearAll();
    }
    const storyJsonRawSnapshot = buildStoryJsonRawSnapshot({
      storyResult,
      phase: "text",
      orderId,
      runId: run.id
    });
    await persistStoryJsonRawSnapshot({
      orderId,
      runId: run.id,
      snapshot: storyJsonRawSnapshot
    });
    if (
      storyResult.status === "TEXT_FAILED_RECOVERED" &&
      String(process.env.STORY_ALLOW_TEMPLATE_FALLBACK ?? "").toLowerCase() !== "true"
    ) {
      const err = new Error(
        "FAILED_QUALITY: template text fallback was used after LLM generation failure/invalid JSON."
      );
      (err as any).code = "FAILED_QUALITY";
      throw err;
    }
    let story = normalizeStoryOutput(
      assertStoryOutputForInput(storyResult.story, contractInput)
    );
    logPipelineTrace(orderId, "TEXT_OUTLINE_DONE", { mode: "implicit" });
    logPipelineTrace(orderId, "TEXT_DRAFT_DONE");
    await assertWithinTotalTimeout({
      orderId,
      stepName: "story",
      startedAtMs: startedAt,
      timeoutMs: OPS_TIMEOUTS.STORY_TIMEOUT_MS,
      orderStartedAtMs: orderStartedAt,
      details: { operation: "qa_loop" }
    });
    let qaLoop: Awaited<ReturnType<typeof runNarrativeQaLoop>>;
    if (!shouldRunNarrativeQaRewrites()) {
      const validatorOnly = validateStoryEngineV2(story, contractInput);
      const validatorWarnings = getStoryWarnings(story);
      qaLoop = {
        story,
        metrics: {
          initialIssueCount: validatorWarnings.length,
          finalIssueCount: validatorWarnings.length,
          pagesRequested: [],
          pagesEdited: [],
          auditCalls: 0,
          refineCalls: 0,
          polishCalls: 0,
          rescueCalls: 0,
          skipped: true,
          passCount: 0,
          estimatedTokens: 0,
          estimatedCostEur: 0
        },
        finalValidation: { ok: validatorOnly.ok, issues: [] },
        qaMetadata: {
          qaComplete: false,
          passCount: 0,
          critiqueCalls: 0,
          refineCalls: 0,
          rescueCalls: 0,
          refinedPages: [],
          finalOk: validatorOnly.ok,
          remainingIssueCodes: validatorWarnings.map((warning) => warning.code),
          estimatedTokens: 0,
          estimatedCostEur: 0
        }
      };
    } else {
      try {
        qaLoop = await withOpsTimeout(
          withRetry(
            () =>
              runNarrativeQaLoop({
                story,
                generationInput: contractInput,
                mode: shouldUseDeterministicQaMode() ? "sim" : "live",
                llm: createQaLlmProvider(),
                existingQa:
                  order.metadata && typeof order.metadata === "object"
                    ? ((order.metadata as Record<string, unknown>).qa as Record<string, unknown> | null) ?? null
                    : null,
                force: false
              }),
            {
              attempts: Math.max(1, OPS_TIMEOUTS.LLM_RETRY_MAX + 1),
              delayMs: 1000,
              backoff: 2,
              retryOn: isRetryableWorkerError
            }
          ),
          OPS_TIMEOUTS.STORY_TIMEOUT_MS,
          {
            stepName: "story",
            orderId,
            details: { operation: "qa_loop" }
          }
        );
      } catch (qaErr) {
        console.warn(
          JSON.stringify({
            event: "story_qa_loop_failed_best_effort",
            orderId,
            error: safeError(qaErr, { includeMessage: env.NODE_ENV === "development" })
          })
        );
        qaLoop = {
          story,
          metrics: {
            initialIssueCount: 0,
            finalIssueCount: 0,
            pagesRequested: [],
            pagesEdited: [],
            auditCalls: 0,
            refineCalls: 0,
            polishCalls: 0,
            rescueCalls: 0,
            skipped: true,
            passCount: 0,
            estimatedTokens: 0,
            estimatedCostEur: 0
          },
          finalValidation: { ok: true, issues: [] },
          qaMetadata: {
            qaComplete: false,
            passCount: 0,
            critiqueCalls: 0,
            refineCalls: 0,
            rescueCalls: 0,
            refinedPages: [],
            finalOk: true,
            remainingIssueCodes: [],
            estimatedTokens: 0,
            estimatedCostEur: 0
          }
        };
      }
    }
    story = normalizeStoryOutput(assertStoryOutputForInput(qaLoop.story, contractInput));
    logPipelineTrace(orderId, "TEXT_REFINE_DONE", {
      skipped: qaLoop.metrics.skipped ?? false
    });
    if (!qaLoop.metrics.skipped) {
      logStage("book_story_qa_loop", {
        orderId,
        runId: run.id,
        stage,
        auditCalls: qaLoop.metrics.auditCalls,
        refineCalls: qaLoop.metrics.refineCalls,
        polishCalls: qaLoop.metrics.polishCalls,
        rescueCalls: qaLoop.metrics.rescueCalls ?? 0,
        pagesRequested: qaLoop.metrics.pagesRequested,
        pagesEdited: qaLoop.metrics.pagesEdited,
        issueCountBefore: qaLoop.metrics.initialIssueCount,
        issueCountAfter: qaLoop.metrics.finalIssueCount,
        passCount: qaLoop.metrics.passCount,
        estimatedTokens: qaLoop.metrics.estimatedTokens,
        estimatedCostEur: qaLoop.metrics.estimatedCostEur
      });
    }
    if (!qaLoop.finalValidation.ok) {
      console.warn(
        JSON.stringify({
          event: "story_qa_loop_best_effort",
          orderId,
          runId: run.id,
          issues: qaLoop.finalValidation.issues
            .slice(0, 8)
            .map((issue) => `${issue.code}@${issue.page}`)
        })
      );
    }
    await prisma.order.update({
      where: { id: orderId },
      data: {
        metadata: {
          ...(order.metadata && typeof order.metadata === "object"
            ? ({ ...(order.metadata as Record<string, unknown>) } as Record<string, unknown>)
            : {}),
          qa: {
            ...(qaLoop.qaMetadata as Record<string, unknown>),
            runId: run.id
          }
        } as Prisma.InputJsonValue
      }
    });
    if (shouldRunNarrativeQaRewrites()) {
      assertQaFinalOkOrThrow({ orderId, phase: "story", qaLoop });
    }
    const bumpUsed = storyResult.variation.bumpUsed ?? 0;
    const finalVariationPack =
      bumpUsed > 0
        ? buildVariationPack({
            seed: variationSeedUsed,
            bump: bumpUsed,
            totalPages: contractInput.book.totalPages,
            ageMode: contractInput.aging.mode,
            universeId: contractInput.narrative.universeCategory ?? "",
            seasonId
          })
        : variationPack;
    const variationFingerprint = computeStoryFingerprint(finalVariationPack);
    try {
      await storeStoryFingerprint({ orderId, pack: finalVariationPack, fingerprint: variationFingerprint });
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "variation_fingerprint_failed",
          orderId,
          error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
        })
      );
    }
    const canon = extractCanon({ input: contractInput, story });
    await storeCanon({
      orderId,
      canonSummary: canon.summary,
      canonFacts: canon.facts as Record<string, unknown>
    });
    const coverMeta = resolveCoverStoryMeta({ input: contractInput, story });
    const storyFinal = normalizeStoryOutput({
      ...story,
      title: coverMeta.storyTitle
    } as any);
    const storyWarnings = getStoryWarnings(storyFinal);
    const storyStructuralViolations = findPdfStructuralViolations(normalizeStoryPages(storyFinal as any));
    if (storyStructuralViolations.length > 0) {
      const first = storyStructuralViolations[0];
      if (shouldRequireQaFinalOk()) {
        const qualityErr = new Error(
          `FAILED_QUALITY: structural placeholder detected after text QA (page=${first.page}, pattern=${first.pattern}).`
        );
        (qualityErr as any).code = "FAILED_QUALITY";
        throw qualityErr;
      }
      console.warn(
        JSON.stringify({
          event: "story_structural_placeholder_best_effort",
          orderId,
          violations: storyStructuralViolations.slice(0, 8)
        })
      );
    }
    const imagePrompts = env.IMAGE_PIPELINE_V2
      ? null
      : await withRetry(
          () =>
            generateImagePrompts({
              generationInput: contractInput,
              storyJson: storyFinal,
              identityContext: identityContext ?? null
            }),
          {
            attempts: Math.max(1, OPS_TIMEOUTS.LLM_RETRY_MAX + 1),
            delayMs: 1000,
            backoff: 2,
            timeoutMs: OPS_TIMEOUTS.LLM_CALL_TIMEOUT_MS,
            retryOn: isRetryableWorkerError
          }
        );
    const metadataBeforeBackCover =
      order.metadata && typeof order.metadata === "object"
        ? ({ ...(order.metadata as Record<string, unknown>) } as Record<string, unknown>)
        : {};
    const coverMetadataBeforeBackCover =
      metadataBeforeBackCover.cover && typeof metadataBeforeBackCover.cover === "object"
        ? ({ ...(metadataBeforeBackCover.cover as Record<string, unknown>) } as Record<string, unknown>)
        : {};
    const existingBackCoverSummary =
      typeof coverMetadataBeforeBackCover.synopsis === "string"
        ? coverMetadataBeforeBackCover.synopsis.trim()
        : typeof metadataBeforeBackCover.backCoverSummary === "string"
        ? metadataBeforeBackCover.backCoverSummary.trim()
        : "";
    const skipBackCoverSummary = shouldSkipBackCover(
      metadataBeforeBackCover,
      existingBackCoverSummary || null
    );
    let backCoverSummary = existingBackCoverSummary;
    let backCoverPrompt: string | null = null;
    let metadataAfterBackCover = metadataBeforeBackCover;
    await assertWithinTotalTimeout({
      orderId,
      stepName: "story",
      startedAtMs: startedAt,
      timeoutMs: OPS_TIMEOUTS.STORY_TIMEOUT_MS,
      orderStartedAtMs: orderStartedAt,
      details: { operation: "back_cover_summary" }
    });
    if (skipBackCoverSummary) {
      logStage("back_cover_skip_checkpoint", { orderId, stage });
    } else {
      try {
        const backCover = await withOpsTimeout(
          generateBackCoverSummary({ input: contractInput, story: storyFinal }),
          OPS_TIMEOUTS.STORY_TIMEOUT_MS,
          {
            stepName: "story",
            orderId,
            details: { operation: "back_cover_summary" }
          }
        );
        backCoverSummary = backCover.summary;
        backCoverPrompt = backCover.prompt;
        metadataAfterBackCover = markBackCoverDone(metadataBeforeBackCover, {
          blurbTextHash: hashPrompt(backCover.summary),
          nowIso: new Date().toISOString()
        });
      } catch (backCoverErr) {
        console.warn(
          JSON.stringify({
            event: "back_cover_summary_failed_best_effort",
            orderId,
            error: safeError(backCoverErr, { includeMessage: env.NODE_ENV === "development" })
          })
        );
        if (!backCoverSummary) {
          backCoverSummary = String(coverMeta.bookBackBlurb ?? "").trim();
        }
      }
    }
    await touchProgressHeartbeat(orderId, {
      pagesDone: contractInput.book.totalPages,
      totalPages: contractInput.book.totalPages,
      message: "story_generated"
    });
    const compiledPrompt = buildStoryPrompt(
      contractInput,
      seasonAddon,
      continuity.continuityBlock,
      formatVariationBlock(finalVariationPack)
    );
    const styleTokenForExports = toPromptArtStyle(contractInput.visual.style) ?? "ANIM_3D_MODERNE";
    const universeForExports = contractInput.narrative.universeCategory ?? "FOREST";
    const childAvatarRefForExports =
      contractInput.child.avatarDescription ?? contractInput.child.name ?? "child";
    const exportResult = await exportPageArtifacts({
      orderId,
      orderNumber: order.orderNumber ?? null,
      generationInput: contractInput,
      story: storyFinal as Record<string, unknown>,
      seasonId: seasonId ?? null,
      styleToken: styleTokenForExports,
      universe: universeForExports,
      childAvatarRef: childAvatarRefForExports
    });
    console.log(
      JSON.stringify({
        event: "page_artifacts_exported",
        orderId,
        orderNumber: order.orderNumber ?? null,
        baseDir: exportResult.baseDir,
        storyPages: exportResult.storyPages,
        printablePages: exportResult.printablePages
      })
    );
    const promptSectionCount = (compiledPrompt.user.match(/^### [^#]+ ###$/gm) ?? []).length;
    const promptMeta = {
      version: storyPromptVersion,
      mode: String(process.env.PROMPT_MODE ?? "dev"),
      hash: hashPrompt(compiledPrompt.user),
      charLen: compiledPrompt.user.length,
      sectionIdsCount: promptSectionCount,
      stage: "draft"
    };

    await prisma.order.update({
      where: { id: orderId },
      data: {
        generationInputJson: contractInput,
        generationPromptJson: {
          storyPrompt: compiledPrompt.user,
          storyPromptVersion: compiledPrompt.promptVersion,
          variation: {
            seedBase: variationSeedUsed,
            seedUsed: finalVariationPack.seedUsed,
            bump: bumpUsed,
            templateId: finalVariationPack.template.id,
            fingerprint: variationFingerprint
          }
        } as Prisma.InputJsonValue,
        storyJson: storyFinal as Prisma.InputJsonValue,
        ...(env.IMAGE_PIPELINE_V2
          ? {}
          : { imagePromptsJson: imagePrompts as Prisma.InputJsonValue }),
        imageDirectivesJson: (storyFinal as any).image_directives as Prisma.InputJsonValue,
        status: "QUEUED",
        metadata: {
          ...metadataAfterBackCover,
          finalStoryJson: storyFinal,
          storyWarnings: storyWarnings as Prisma.InputJsonValue,
          storyJsonRaw: storyJsonRawSnapshot,
          cover: {
            ...(metadataAfterBackCover.cover && typeof metadataAfterBackCover.cover === "object"
              ? (metadataAfterBackCover.cover as Record<string, unknown>)
              : {}),
            synopsis: backCoverSummary
          },
          ops: {
            ...(typeof (metadataAfterBackCover as any).ops === "object"
              ? ((metadataAfterBackCover as any).ops as Record<string, unknown>)
              : {}),
            prompt: promptMeta,
            pageArtifacts: {
              baseDir: exportResult.baseDir,
              storyPages: exportResult.storyPages,
              printablePages: exportResult.printablePages
            }
          },
          backCoverSummary: backCoverSummary,
          coverMeta: {
            storyTitle: coverMeta.storyTitle,
            workbookTitle: coverMeta.workbookTitle,
            intensity: coverMeta.intensity,
            bookBackBlurb: coverMeta.bookBackBlurb,
            workbookBackBlurb: coverMeta.workbookBackBlurb
          },
          qa: qaLoop.qaMetadata
        } as Prisma.InputJsonValue,
        progressSteps: mergeProgressSteps(order.progressSteps, order, { text: "done" })
      }
    });
    if (backCoverPrompt) {
      const summaryIndex = -2;
      await prisma.generationArtifact.upsert({
        where: {
          orderId_type_index_promptVersion_promptHash: {
            orderId,
            type: "STORY",
            index: summaryIndex,
            promptVersion: BACK_COVER_SUMMARY_PROMPT_VERSION,
            promptHash: hashPrompt(backCoverPrompt)
          }
        },
        update: {
          status: "DONE",
          outputJson: { summary: backCoverSummary } as Prisma.InputJsonValue
        },
        create: {
          orderId,
          type: "STORY",
          index: summaryIndex,
          status: "DONE",
          promptVersion: BACK_COVER_SUMMARY_PROMPT_VERSION,
          promptHash: hashPrompt(backCoverPrompt),
          outputJson: { summary: backCoverSummary } as Prisma.InputJsonValue,
          scope: "BACK_COVER_SUMMARY"
        }
      });
    }

    logStage("book_text_done", { orderId, stage });
    await enqueueImageStage({ orderId, sessionId: order.onboardingSessionId, runId: run.id });
    return runMetrics;
  }

  if (stage === "image") {
    if (!hasPageArtifactsMetadata(order)) {
      const styleTokenForExports = toPromptArtStyle(contractInput.visual.style) ?? "ANIM_3D_MODERNE";
      const universeForExports = contractInput.narrative.universeCategory ?? "FOREST";
      const childAvatarRefForExports =
        contractInput.child.avatarDescription ?? contractInput.child.name ?? "child";
      const exportResult = await exportPageArtifacts({
        orderId,
        orderNumber: order.orderNumber ?? null,
        generationInput: contractInput,
        story: normalizeStoryOutput(assertStoryOutputForInput(order.storyJson, contractInput)) as Record<
          string,
          unknown
        >,
        seasonId: seasonId ?? null,
        styleToken: styleTokenForExports,
        universe: universeForExports,
        childAvatarRef: childAvatarRefForExports
      });
      const metadataAsRecord =
        order.metadata && typeof order.metadata === "object"
          ? ({ ...(order.metadata as Record<string, unknown>) } as Record<string, unknown>)
          : {};
      const opsRecord =
        metadataAsRecord.ops && typeof metadataAsRecord.ops === "object"
          ? ({ ...(metadataAsRecord.ops as Record<string, unknown>) } as Record<string, unknown>)
          : {};
      await prisma.order.update({
        where: { id: orderId },
        data: {
          metadata: {
            ...metadataAsRecord,
            ops: {
              ...opsRecord,
              pageArtifacts: {
                baseDir: exportResult.baseDir,
                storyPages: exportResult.storyPages,
                printablePages: exportResult.printablePages
              }
            }
          } as Prisma.InputJsonValue
        }
      });
      console.log(
        JSON.stringify({
          event: "page_artifacts_exported",
          orderId,
          orderNumber: order.orderNumber ?? null,
          baseDir: exportResult.baseDir,
          storyPages: exportResult.storyPages,
          printablePages: exportResult.printablePages,
          source: "image_stage_precheck"
        })
      );
    }
    const identityProviderEnabled = isReplicateIdentityEnabled();
    console.log("IDENTITY_PROVIDER=replicate enabled=", identityProviderEnabled);
    logStage("IDENTITY STEP", { orderId, stage, enabled: identityProviderEnabled });
      const runV2Pipeline = env.IMAGE_PIPELINE_V2;
      const skipImageGeneration = isTruthyEnvFlag(process.env.SKIP_IMAGE_GENERATION);
      const sessionRefs = mergeReferenceUrlSets(
        await getSessionReferenceUrls(order.onboardingSessionId),
        extractPhotoUrlsFromMetadata(order)
      );
      const identityMarkersPresent = hasIdentityPhotoMarkers(order);
      const identityRequiredByPhotos = hasIdentityPhotos(order, sessionRefs);
      if (identityMarkersPresent && !identityRequiredByPhotos) {
        const err = new Error(
          "IDENTITY_PHOTO_REFS_MISSING: identity hashes/spec are present but no child/parent photo URLs are available (Asset/session refs missing). Reupload photo(s) to rebuild refs before running Replicate."
        );
        (err as any).code = "FAILED_CONFIG";
        throw err;
      }
      logPipelineTrace(orderId, "IDENTITY_REQUIRED", { required: identityRequiredByPhotos });

    await touchStepHeartbeat(orderId, "images", {
      totalSpreads: Math.max(1, Math.trunc(contractInput.book.totalPages))
    });
    if (runV2Pipeline) {
      console.log("PIPELINE=V2 order=", orderId);
      logStage("SCENERY STEP", { orderId, stage, pipeline: "V2" });
      await assertWithinTotalTimeout({
        orderId,
        stepName: "images",
        startedAtMs: startedAt,
        timeoutMs: OPS_TIMEOUTS.IMAGES_TOTAL_TIMEOUT_MS,
        orderStartedAtMs: orderStartedAt
      });
      const story = normalizeStoryOutput(
        assertStoryOutputForInput(order.storyJson, contractInput)
      );
      const styleToken = toPromptArtStyle(contractInput.visual.style) ?? "ANIM_3D_MODERNE";
      const universe = contractInput.narrative.universeCategory ?? "FOREST";
      const childAvatarRef =
        contractInput.child.avatarDescription ?? contractInput.child.name ?? "child";
      if (identityRequiredByPhotos && !skipImageGeneration) {
        if (!isReplicateIdentityEnabled()) {
          const err = new Error(
            "IMAGE_IDENTITY_REPLICATE_ENABLED=true is required when identity photos are provided"
          );
          (err as any).code = "FAILED_CONFIG";
          throw err;
        }
        if (!env.REPLICATE_API_TOKEN || !env.REPLICATE_API_TOKEN.trim()) {
          const err = new Error("REPLICATE_API_TOKEN missing (identity provider cannot run)");
          (err as any).code = "FAILED_CONFIG";
          throw err;
        }
      }
      const variationMeta = extractVariationMeta(order);
      const seedBase = variationMeta.seedBase ?? null;
      if (!seedBase) {
        await ensureVariationSeed(order);
      }
      const variationSeedForImages = seedBase ?? undefined;
      const variationBump = seedBase ? variationMeta.bump ?? 0 : 0;
      const pipelineResult = await withOpsTimeout(
        generateImagesForOrder({
          orderId,
          storyJSON: story,
          styleToken,
          universe,
          season: seasonId ?? undefined,
          childAvatarRef,
          childPhotoUrls: sessionRefs.childPhotoUrls,
          parentPhotoUrls: sessionRefs.parentPhotoUrls,
          variationSeed: variationSeedForImages,
          variationBump
        }),
        OPS_TIMEOUTS.IMAGES_TOTAL_TIMEOUT_MS,
        {
          stepName: "images",
          orderId,
          details: { mode: "v2_pipeline" }
        }
      );
      const results = pipelineResult.images;
      const totalPagesForMode =
        (story as any)?.book?.total_pages ?? contractInput.book.totalPages ?? results.length;
      const latestOrder = await prisma.order.findUnique({
        where: { id: orderId },
        select: {
          imageResultsJson: true,
          metadata: true
        }
      });
      const existingResults = Array.isArray(latestOrder?.imageResultsJson)
        ? (latestOrder?.imageResultsJson as Array<Record<string, any>>)
        : [];
      const merged = new Map<number, Record<string, any>>();
      for (const item of existingResults) {
        if (typeof item?.page === "number" && item?.url) {
          merged.set(item.page, item);
        }
      }
      for (const item of results) {
        if (!item.provider) continue;
        merged.set(item.pageNumber, {
          page: item.pageNumber,
          url: item.url,
          status: "OK",
          provider: item.provider,
          mode: "SCENERY"
        });
      }
      const identityGeneratedInRun =
        sessionRefs.childPhotoUrls.length > 0 || sessionRefs.parentPhotoUrls.length > 0;
      const replicateIdentityUsedOrReused =
        (pipelineResult.providerUsage.used.replicateIdentityCalls ?? 0) > 0 ||
        pipelineResult.identityPack?.provider === "replicate";
      if (
        !skipImageGeneration &&
        identityProviderEnabled &&
        identityGeneratedInRun &&
        !replicateIdentityUsedOrReused
      ) {
        const message =
          "Replicate identity provider enabled but no Replicate identity call was made. Check IMAGE_PIPELINE_V2 and identity routing.";
        await safeOpsUpdate("setError", () => setOpsError(orderId, new Error(message), "images"));
        const err = new Error(message);
        (err as any).code = "FAILED_CONFIG";
        throw err;
      }
      const mergedList = Array.from(merged.values()).sort((a, b) => a.page - b.page);
      const checkpointReadyCount = pipelineResult.spreadCheckpoints.filter(
        (item) => typeof item.url === "string" && item.url.trim()
      ).length;
      if (
        pipelineResult.expectedSpreads > 0 &&
        checkpointReadyCount < pipelineResult.expectedSpreads
      ) {
        const err = new Error(
          `FAIL_ASSET_NOT_READY: spreads checkpoint incomplete (${checkpointReadyCount}/${pipelineResult.expectedSpreads})`
        );
        (err as any).code = "FAIL_ASSET_NOT_READY";
        throw err;
      }
      const metadataRoot = asRecord(latestOrder?.metadata ?? order.metadata);
      const metadataOps = asRecord(metadataRoot.ops);
      const metadataProviders = asRecord(metadataOps.providers);
      const metadataAssets = asRecord(metadataRoot.assets);
      const metadataSteps = asRecord(metadataOps.steps);
      const metadataSpreadsStep = asRecord(metadataSteps.spreads);
      const checkpointSpreads = pipelineResult.spreadCheckpoints;
      const checkpointIndexes = checkpointSpreads.map((item) => item.i).sort((a, b) => a - b);
      const metadataWithV2Providers = {
        ...metadataRoot,
        assets: {
          ...metadataAssets,
          identityPack: pipelineResult.identityPack
        },
        ops: {
          ...metadataOps,
          providers: {
            ...metadataProviders,
            identity: pipelineResult.providerUsage.identity,
            scenery: pipelineResult.providerUsage.scenery,
            used: { ...pipelineResult.providerUsage.used },
            spreads: pipelineResult.providerUsage.spreads.map((spread) => ({
              pageNumber: spread.pageNumber,
              provider: spread.provider,
              type: spread.type,
              ms: spread.ms,
              attempts: spread.attempts
            }))
          },
          steps: {
            ...metadataSteps,
            spreads: {
              ...metadataSpreadsStep,
              status:
                checkpointIndexes.length >= pipelineResult.expectedSpreads &&
                pipelineResult.expectedSpreads > 0
                  ? "done"
                  : "running",
              doneIndexes: checkpointIndexes,
              items: checkpointSpreads.map((spread) => ({
                i: spread.i,
                url: spread.url,
                provider: spread.provider,
                doneAt: spread.doneAt,
                attempts: spread.attempts,
                ms: spread.ms
              }))
            }
          }
        }
      };
      await prisma.order.update({
        where: { id: orderId },
        data: {
          status: "QUEUED",
          errorCode: null,
          errorMessage: null,
          imageResultsJson: mergedList as Prisma.InputJsonValue,
          metadata: metadataWithV2Providers as Prisma.InputJsonValue,
          progressSteps: mergeProgressSteps(order.progressSteps, order, {
            text: "done",
            images: "done"
          })
        }
      });
      await touchProgressHeartbeat(orderId, {
        spreadsDone: checkpointReadyCount,
        totalSpreads: pipelineResult.expectedSpreads || totalPagesForMode,
        message: "images_generated_v2"
      });
      logStage("book_images_done_v2", { orderId, stage, total: mergedList.length });
      await enqueuePrintStage({ orderId, sessionId: order.onboardingSessionId, runId: run.id });
      return runMetrics;
    }

    logStage("SCENERY STEP", { orderId, stage, pipeline: "legacy" });
    const sceneryProviderName = createSceneryProvider().name;
    const providerUsage = initProviderUsage({
      identityEnabled: identityProviderEnabled,
      sceneryProvider: sceneryProviderName
    });

    try {
      const imagePrompts = assertImagePromptsForInput(order.imagePromptsJson, contractInput);
      const story = normalizeStoryOutput(
        assertStoryOutputForInput(order.storyJson, contractInput)
      );
      const generationContext = buildGenerationContext(contractInput);
      const pagePlans = planPagesFromStory(story, generationContext);
      const planByPage = new Map(pagePlans.map((plan) => [plan.pageNumber, plan]));
      const storyTextByPage = new Map(
        story.pages.map((storyPage) => [storyPage.page, typeof storyPage.text === "string" ? storyPage.text : ""])
      );

      const assets = (order.assetsJson ?? {}) as AssetRefs;
      const identityRefs = Array.isArray(imagePrompts.identity?.reference_assets)
        ? imagePrompts.identity.reference_assets
        : [];
      const identityAssetUrlMap = new Map<string, string>();
      for (const ref of identityRefs) {
        const assetId = typeof ref?.assetId === "string" ? ref.assetId : null;
        if (!assetId) continue;
        const url = await getAssetPublicUrl(assetId);
        if (url) identityAssetUrlMap.set(assetId, url);
      }

      const identityChildUrls: string[] = [];
      const identityParentUrls: string[] = [];
      const identityComfortUrls: string[] = [];
      for (const ref of identityRefs) {
        const url = identityAssetUrlMap.get(ref.assetId);
        if (!url) continue;
        const kind = ref.kind ?? "identity_ref";
        if (kind === "child_photo" || kind === "child_ref" || kind === "hero_master") {
          identityChildUrls.push(url);
          continue;
        }
        if (kind === "parent_photo" || kind === "parent_ref") {
          identityParentUrls.push(url);
          continue;
        }
        if (kind === "comfort_object_photo" || kind === "comfort_object_ref") {
          identityComfortUrls.push(url);
          continue;
        }
      }
      const metadataRefUrls = extractPhotoUrlsFromMetadata(order);

      if (identityRequiredByPhotos) {
        if (!isReplicateIdentityEnabled()) {
          const err = new Error(
            "IMAGE_IDENTITY_REPLICATE_ENABLED=true is required when identity photos are provided"
          );
          (err as any).code = "FAILED_CONFIG";
          throw err;
        }
        if (!env.REPLICATE_API_TOKEN || !env.REPLICATE_API_TOKEN.trim()) {
          const err = new Error("REPLICATE_API_TOKEN missing (identity provider cannot run)");
          (err as any).code = "FAILED_CONFIG";
          throw err;
        }
      }
      const groupedRefs = buildImageReferenceGroups({
        heroMasterRef: assets.hero_master_ref,
        childRef: assets.child_ref,
        parentRefs: assets.style_refs,
        comfortObjectRef: assets.comfort_object_ref
      });
      if (
        sessionRefs.childPhotoUrls.length ||
        identityChildUrls.length ||
        metadataRefUrls.childPhotoUrls.length
      ) {
        groupedRefs.childFaceUrls = [
          ...(groupedRefs.childFaceUrls ?? []),
          ...sessionRefs.childPhotoUrls,
          ...identityChildUrls,
          ...metadataRefUrls.childPhotoUrls
        ];
      }
      if (
        sessionRefs.parentPhotoUrls.length ||
        identityParentUrls.length ||
        metadataRefUrls.parentPhotoUrls.length
      ) {
        groupedRefs.parentFaceUrls = [
          ...(groupedRefs.parentFaceUrls ?? []),
          ...sessionRefs.parentPhotoUrls,
          ...identityParentUrls,
          ...metadataRefUrls.parentPhotoUrls
        ];
      }
      if (
        sessionRefs.comfortObjectUrls.length ||
        identityComfortUrls.length ||
        metadataRefUrls.comfortObjectUrls.length
      ) {
        groupedRefs.comfortObjectUrls = [
          ...(groupedRefs.comfortObjectUrls ?? []),
          ...sessionRefs.comfortObjectUrls,
          ...identityComfortUrls,
          ...metadataRefUrls.comfortObjectUrls
        ];
      }
      if (sessionRefs.petPhotoUrls.length || metadataRefUrls.petPhotoUrls.length) {
        groupedRefs.comfortObjectUrls = [
          ...(groupedRefs.comfortObjectUrls ?? []),
          ...sessionRefs.petPhotoUrls,
          ...metadataRefUrls.petPhotoUrls
        ];
      }

      const pages = (imagePrompts.pages ?? []).slice(0, STORY_IMAGE_PAGES_TOTAL);
      const existingResults = Array.isArray(order.imageResultsJson)
        ? (order.imageResultsJson as Array<Record<string, any>>)
        : [];
      const existingOk = new Map<number, Record<string, any>>();
      for (const item of existingResults) {
        if (
          typeof item?.page === "number" &&
          (item?.status === "OK" || item?.status === "FALLBACK") &&
          item?.url
        ) {
          existingOk.set(item.page, item);
        }
      }
      let metadataState =
        order.metadata && typeof order.metadata === "object"
          ? ({ ...(order.metadata as Record<string, unknown>) } as Record<string, unknown>)
          : {};
      const doneFromResults = new Set<number>(Array.from(existingOk.keys()));
      const pendingPageIndexes = getPendingSpreadIndexes({
        allIndexes: pages.map((page) => page.page),
        doneFromResults,
        metadata: metadataState
      });
      const pendingPageSet = new Set(pendingPageIndexes);
      const pendingIdentityPages = pages.filter(
        (page) =>
          pendingPageSet.has(page.page) &&
          getImageModeForPage(page.page - 1, contractInput.book.totalPages) === "IDENTITY"
      ).length;
      const childPhotoRef =
        groupedRefs.childFaceUrls?.[0] ??
        sessionRefs.childPhotoUrls[0] ??
        identityChildUrls[0] ??
        null;
      const anchorPhotoRef =
        groupedRefs.comfortObjectUrls?.[0] ??
        sessionRefs.comfortObjectUrls[0] ??
        sessionRefs.petPhotoUrls[0] ??
        identityComfortUrls[0] ??
        null;
      const parentPhotoRef =
        groupedRefs.parentFaceUrls?.[0] ??
        sessionRefs.parentPhotoUrls[0] ??
        identityParentUrls[0] ??
        null;
      const imageRefSpecs = await resolveImageReferenceSpecs({
        orderId,
        input: contractInput,
        story,
        metadata: metadataState,
        childPhotoRef,
        anchorPhotoRef,
        parentPhotoRef,
        allowVisionExtraction:
          env.NODE_ENV === "production" && !env.ODYSSEY_SIM_MODE && !env.AI_SIM_MODE,
        openAiApiKey: env.OPENAI_API_KEY,
        openAiBaseUrl: env.OPENAI_BASE_URL,
        openAiModel: env.OPENAI_RESPONSES_MODEL ?? env.OPENAI_MODEL
      });
      const identitySpec = imageRefSpecs.identitySpec;
      if (imageRefSpecs.updated) {
        await prisma.order.update({
          where: { id: orderId },
          data: {
            metadata: imageRefSpecs.metadata as Prisma.InputJsonValue
          }
        });
        metadataState =
          imageRefSpecs.metadata && typeof imageRefSpecs.metadata === "object"
            ? ({ ...(imageRefSpecs.metadata as Record<string, unknown>) } as Record<string, unknown>)
            : {};
      }
      const universeProfile = getUniverseVisualProfile(contractInput.narrative.universeCategory);
      const spreadDirectives = buildSpreadSceneryDirectives({
        input: contractInput,
        story,
        totemSpec: imageRefSpecs.totemSpec,
        totemPlan: imageRefSpecs.totemPlan,
        parentCameoSpec: imageRefSpecs.parentCameoSpec
      });
      const spreadDirectiveByIndex = new Map(
        spreadDirectives.map((directive) => [directive.spreadIndex, directive])
      );
      const canonicalDirectiveContext = createImageDirectiveContextFromInput(contractInput);
      const visualCoherence = resolveStoryVisualCoherence({
        orderId,
        story,
        ageMode: contractInput.aging.mode,
        universeCategory: contractInput.narrative.universeCategory,
        narrativeArchetype: contractInput.narrative.archetype,
        heroName: contractInput.child.name,
        heroAuraColor: contractInput.symbolism.auraColor,
        heroMagicSymbol: contractInput.symbolism.magicSymbol
      });

      const sceneryProvider = createSceneryProvider();
      providerUsage.scenery = sceneryProvider.name;
      const identityProvider = createIdentityProvider();

      const imageResults: Array<Record<string, any>> = [];
      let hasImageErrors = false;
      let usedFallback = false;
      let failedPages = 0;
      const coverAssets = (order.assetsJson ?? {}) as Record<string, any>;
      let coverFrontKey: string | null = typeof coverAssets.coverFrontKey === "string" ? coverAssets.coverFrontKey : null;
      let coverBackKey: string | null = typeof coverAssets.coverBackKey === "string" ? coverAssets.coverBackKey : null;
      let coverFrontUrl: string | null = typeof coverAssets.coverFrontUrl === "string" ? coverAssets.coverFrontUrl : null;
      let coverBackUrl: string | null = typeof coverAssets.coverBackUrl === "string" ? coverAssets.coverBackUrl : null;
      let coverPromptVersion: string | null = typeof coverAssets.coverPromptVersion === "string" ? coverAssets.coverPromptVersion : null;

      const totalPagesForLog = pages.length;
      let spreadsDone = 0;
      logPipelineTrace(orderId, "SCENERY_START", {
        expectedSpreads: totalPagesForLog,
        identityRequired: identityRequiredByPhotos
      });
      for (const page of pages) {
        await assertWithinTotalTimeout({
          orderId,
          stepName: "images",
          startedAtMs: startedAt,
          timeoutMs: OPS_TIMEOUTS.IMAGES_TOTAL_TIMEOUT_MS,
          orderStartedAtMs: orderStartedAt,
          details: { page: page.page }
        });
        await assertProgressFresh({ orderId, stepName: "images", ttlMs: OPS_TIMEOUTS.STUCK_TTL_MS });
        let pageStatus: "ok" | "error" | "skipped" = "ok";
        if (!pendingPageSet.has(page.page)) {
          if (existingOk.has(page.page)) {
            imageResults.push(existingOk.get(page.page) as Record<string, any>);
          } else {
            const checkpointUrl = getSpreadItemUrl(metadataState, page.page);
            if (checkpointUrl) {
              imageResults.push({
                page: page.page,
                status: "OK",
                url: checkpointUrl,
                provider: getSpreadItemProvider(metadataState, page.page) ?? "checkpoint",
                mode: "SCENERY"
              });
            }
          }
          pageStatus = "skipped";
          console.log(
            JSON.stringify({
              tag: "[GENERATION]",
              orderId,
              page: page.page,
              total: totalPagesForLog,
              status: pageStatus
            })
          );
          spreadsDone += 1;
          await touchProgressHeartbeat(orderId, {
            spreadsDone,
            totalSpreads: totalPagesForLog,
            message: `spread:${page.page}:${pageStatus}`
          });
          continue;
        }

        const mode = getImageModeForPage(page.page - 1, contractInput.book.totalPages);
        const spreadIndex = Math.min(
          STORY_IMAGE_PAGES_TOTAL,
          Math.max(1, Math.trunc(page.page))
        );
        const directive =
          spreadDirectiveByIndex.get(spreadIndex) ??
          spreadDirectives[spreadIndex - 1] ??
          spreadDirectives[0];
        if (!directive) {
          throw new Error("IMAGE_DIRECTIVE_MISSING");
        }
        const canonicalDirective = getSpreadDirective({
          story,
          spreadIndex,
          context: canonicalDirectiveContext
        });
        const primaryProvider =
          mode === "IDENTITY" && identityProviderEnabled ? identityProvider : sceneryProvider;
        const fallbackProvider =
          mode === "IDENTITY"
            ? sceneryProvider
            : identityProviderEnabled
            ? identityProvider
            : sceneryProvider;
        const pagePlan = planByPage.get(page.page);
        const storyText = storyTextByPage.get(page.page) ?? "";
        const primaryPromptPackage = buildSceneryPrompt({
          provider: primaryProvider.name,
          mode,
          identitySpec,
          directive,
          imageDirective: canonicalDirective.directive,
          visualCoherence,
          universeProfile,
          childName: contractInput.child.name,
          storyText,
          sceneDescription: pagePlan?.descriptionScenePage,
          actionHint: pagePlan?.actionChildMain,
          companionName: contractInput.inclusion.companionName,
          comfortObjectName: contractInput.anchors.comfortObject.name,
          petName: contractInput.anchors.pet.name,
          parentName: contractInput.anchors.parent.name,
          includeCompanion: pagePlan?.includeCompanion ?? false
        });
        const fallbackPromptPackage = buildSceneryPrompt({
          provider: fallbackProvider.name,
          mode,
          identitySpec,
          directive,
          imageDirective: canonicalDirective.directive,
          visualCoherence,
          universeProfile,
          childName: contractInput.child.name,
          storyText,
          sceneDescription: pagePlan?.descriptionScenePage,
          actionHint: pagePlan?.actionChildMain,
          companionName: contractInput.inclusion.companionName,
          comfortObjectName: contractInput.anchors.comfortObject.name,
          petName: contractInput.anchors.pet.name,
          parentName: contractInput.anchors.parent.name,
          includeCompanion: pagePlan?.includeCompanion ?? false
        });
        const renderedPrompt = primaryPromptPackage.prompt;
        const renderedNegativePrompt =
          primaryPromptPackage.negativePrompt ?? DEFAULT_NEGATIVE_PROMPT;
        logPipelineTrace(orderId, "IMAGE_PROMPT_SOURCE", {
          spread: page.page,
          source: canonicalDirective.source
        });
        logPipelineTrace(orderId, "IMAGE_PROMPT_FINAL", {
          spread: page.page,
          hash: hashPrompt(renderedPrompt),
          providerKind: mode === "IDENTITY" ? "identity" : "scenery"
        });
        logPipelineTrace(
          orderId,
          mode === "IDENTITY" ? "IDENTITY_PROMPT_HASH" : "SCENERY_PROMPT_HASH",
          {
            spread: page.page,
            hash: hashPrompt(renderedPrompt)
          }
        );
        const promptVersion =
          mode === "IDENTITY" ? IMAGE_IDENTITY_PROMPT_VERSION : IMAGE_SCENERY_PROMPT_VERSION;
        const seed =
          typeof primaryPromptPackage.params?.seed === "number"
            ? Math.trunc(primaryPromptPackage.params.seed)
            : hashSeed(`${orderId}:${page.page}`);
        logPipelineTrace(orderId, "IMAGE_SEED_USED", {
          spread: page.page,
          kind: mode === "IDENTITY" ? "identity" : "scenery",
          provider: primaryProvider.name,
          seed
        });

        await prisma.generationArtifact.upsert({
          where: {
            orderId_type_index_promptVersion_promptHash: {
              orderId,
              type: "IMAGE",
              index: page.page,
              promptVersion,
              promptHash: hashPrompt(renderedPrompt)
            }
          },
          update: { status: "RUNNING", scope: mode },
          create: {
            orderId,
            type: "IMAGE",
            index: page.page,
            status: "RUNNING",
            promptVersion,
            promptHash: hashPrompt(renderedPrompt),
            scope: mode,
            isFree: true,
            requiresPayment: false
          }
        });
        try {
          const pageRefs =
            Object.keys(groupedRefs).length > 0 ? groupedRefs : undefined;
          const buildInput = (
            prompt: string,
            promptPackage: {
              negativePrompt?: string;
              params?: { seed?: number; guidanceScale?: number };
            }
          ) => ({
            prompt,
            negativePrompt: promptPackage.negativePrompt ?? DEFAULT_NEGATIVE_PROMPT,
            seed:
              typeof promptPackage.params?.seed === "number"
                ? Math.trunc(promptPackage.params.seed)
                : seed,
            width: 1024,
            height: 1024,
            pageIndex: page.page,
            orderId,
            guidanceScale:
              typeof promptPackage.params?.guidanceScale === "number"
                ? promptPackage.params.guidanceScale
                : undefined,
            referenceStrength:
              imagePrompts.identity?.likeness_target === "high"
                ? env.IMAGE_REFERENCE_STRENGTH
                : undefined
          });
          const gen = await withOpsTimeout(
            runImageWithMetrics({
              providerHint: primaryProvider.name,
              mode,
              run: () =>
                withRetry(
                  () =>
                    generateImageWithFallback({
                      input: contractInput,
                      primaryPrompt: renderedPrompt,
                      generate: (prompt) => {
                        registerProviderCall(providerUsage, {
                          provider: primaryProvider.name,
                          role: mode === "IDENTITY" ? "identity" : "scenery"
                        });
                        return primaryProvider.generate({
                          ...buildInput(prompt, primaryPromptPackage),
                          references: pageRefs
                        });
                      },
                      fallbackGenerate:
                        mode === "IDENTITY" && identityProviderEnabled
                          ? undefined
                          : () => {
                              registerProviderCall(providerUsage, {
                                provider: fallbackProvider.name,
                                role: "scenery"
                              });
                              return fallbackProvider.generate({
                                ...buildInput(fallbackPromptPackage.prompt, fallbackPromptPackage),
                                references: pageRefs
                              });
                            }
                    }),
                  {
                    attempts: Math.max(1, OPS_TIMEOUTS.IMAGE_RETRY_MAX + 1),
                    delayMs: 1000,
                    backoff: 2,
                    timeoutMs: OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
                    retryOn: isRetryableWorkerError
                  }
                )
            }),
            OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
            {
              stepName: "images",
              orderId,
              details: { page: page.page, mode }
            }
          );
          if (gen.usedFallback || gen.usedPlaceholder) {
            usedFallback = true;
          }
          if (gen.usedPlaceholder) {
            failedPages += 1;
          }
          await touchStepHeartbeat(orderId, "upload", {
            message: `image_upload_page_${page.page}`
          });
          const storedImage = await withOpsTimeout(
            saveGeneratedImageFromUrl({
              url: gen.result.imageUrl,
              sessionId: order.onboardingSessionId,
              filenamePrefix: `book-${orderId}-page-${page.page}`,
              storageKey: spreadStorageKey(orderId, page.page),
              pageIndex: page.page,
              version: promptVersion
            }),
            OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
            {
              stepName: "upload",
              orderId,
              details: { page: page.page, type: "image_page" }
            }
          );
          imageResults.push({
            page: page.page,
            status: "OK",
            assetId: storedImage.assetId,
            url: storedImage.url,
            storageKey: storedImage.storageKey,
            provider: gen.result.provider,
            providerUsed: gen.result.provider,
            mode,
            seed,
            prompt: renderedPrompt,
            negativePrompt: renderedNegativePrompt,
            promptVersion,
            meta: {
              ...(gen.result.providerMeta ?? {}),
              width: IMAGE_DEFAULT_SIZE,
              height: IMAGE_DEFAULT_SIZE
            }
          });
          await ensureArtifact({
            orderId,
            jobId: ctx.generationJobId,
            type: "IMAGE_PAGE",
            url: storedImage.url,
            storageKey: storedImage.storageKey,
            mimeType: "image/png",
            pageNumber: page.page
          });
          metadataState = markSpreadDone(metadataState, {
            index: page.page,
            url: storedImage.url,
            provider: gen.result.provider,
            nowIso: new Date().toISOString()
          });
          await prisma.order.update({
            where: { id: orderId },
            data: {
              imageResultsJson: imageResults as Prisma.InputJsonValue,
              metadata: metadataState as Prisma.InputJsonValue
            }
          });
          await prisma.generationArtifact.update({
            where: {
              orderId_type_index_promptVersion_promptHash: {
                orderId,
                type: "IMAGE",
                index: page.page,
                promptVersion,
                promptHash: hashPrompt(renderedPrompt)
              }
            },
            data: {
              status: "DONE",
              outputUrl: storedImage.url,
              outputJson: {
                page: page.page,
                assetId: storedImage.assetId,
                provider: gen.result.provider
              } as Prisma.InputJsonValue
            }
          });
          pageStatus = "ok";
        } catch (err: any) {
          hasImageErrors = true;
          failedPages += 1;
          const errorCode = mapImageErrorCode(err);
          const errorMessage =
            env.NODE_ENV === "development" ? String(err?.message ?? err) : null;
          let placeholderStored:
            | { url: string; storageKey: string | null; assetId: string | null }
            | null = null;
          try {
            const placeholderUrl = await getOrCreatePlaceholderUrl();
            if (placeholderUrl) {
              placeholderStored = await withOpsTimeout(
                saveGeneratedImageFromUrl({
                  url: placeholderUrl,
                  sessionId: order.onboardingSessionId,
                  filenamePrefix: `book-${orderId}-page-${page.page}-fallback`,
                  storageKey: spreadStorageKey(orderId, page.page),
                  pageIndex: page.page,
                  version: promptVersion
                }),
                OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
                {
                  stepName: "upload",
                  orderId,
                  details: { page: page.page, type: "image_placeholder" }
                }
              );
            }
          } catch {
            placeholderStored = null;
          }

          if (placeholderStored) {
            usedFallback = true;
            imageResults.push({
              page: page.page,
              status: "FALLBACK",
              assetId: placeholderStored.assetId,
              url: placeholderStored.url,
              storageKey: placeholderStored.storageKey,
              provider: "placeholder",
              providerUsed: "placeholder",
              errorCode,
              mode,
              seed,
              meta: { width: IMAGE_DEFAULT_SIZE, height: IMAGE_DEFAULT_SIZE }
            });
            await ensureArtifact({
              orderId,
              jobId: ctx.generationJobId,
              type: "IMAGE_PAGE",
              url: placeholderStored.url,
              storageKey: placeholderStored.storageKey,
              mimeType: "image/png",
              pageNumber: page.page
            });
            metadataState = markSpreadDone(metadataState, {
              index: page.page,
              url: placeholderStored.url,
              provider: "placeholder",
              nowIso: new Date().toISOString()
            });
            await prisma.order.update({
              where: { id: orderId },
              data: {
                imageResultsJson: imageResults as Prisma.InputJsonValue,
                metadata: metadataState as Prisma.InputJsonValue
              }
            });
            await prisma.generationArtifact.update({
              where: {
                orderId_type_index_promptVersion_promptHash: {
                  orderId,
                  type: "IMAGE",
                  index: page.page,
                  promptVersion,
                  promptHash: hashPrompt(renderedPrompt)
                }
              },
              data: {
                status: "DONE",
                outputUrl: placeholderStored.url,
                outputJson: {
                  page: page.page,
                  assetId: placeholderStored.assetId,
                  provider: "placeholder",
                  errorCode
                } as Prisma.InputJsonValue
              }
            });
            pageStatus = "ok";
          } else {
            imageResults.push({
              page: page.page,
              status: "ERROR",
              errorCode,
              errorMessage,
              mode,
              seed,
              providerUsed: "error"
            });
            await prisma.generationArtifact.update({
              where: {
                orderId_type_index_promptVersion_promptHash: {
                  orderId,
                  type: "IMAGE",
                  index: page.page,
                  promptVersion,
                  promptHash: hashPrompt(renderedPrompt)
                }
              },
              data: {
                status: "ERROR",
                errorCode,
                errorMessage
              }
            });
            pageStatus = "error";
          }
        }
        console.log(
          JSON.stringify({
            tag: "[GENERATION]",
            orderId,
            page: page.page,
            total: totalPagesForLog,
            status: pageStatus
          })
        );
        logPipelineTrace(orderId, "SPREAD_DONE", {
          i: page.page,
          status: pageStatus
        });
        spreadsDone += 1;
        await touchProgressHeartbeat(orderId, {
          spreadsDone,
          totalSpreads: totalPagesForLog,
          message: `spread:${page.page}:${pageStatus}`
        });
      }
      logPipelineTrace(orderId, "SCENERY_DONE", {
        spreadsDone,
        expectedSpreads: totalPagesForLog
      });

      if (
        identityProviderEnabled &&
        pendingIdentityPages > 0 &&
        (providerUsage.used.replicateIdentityCalls ?? 0) === 0
      ) {
        const message =
          "Replicate identity provider enabled but no Replicate identity call was made. Check IMAGE_PIPELINE_V2 and identity routing.";
        await safeOpsUpdate("setError", () => setOpsError(orderId, new Error(message), "images"));
        const err = new Error(message);
        (err as any).code = "FAILED_CONFIG";
        throw err;
      }

      const coverStepState = getOpsSteps(metadataState).cover;
      if (!coverFrontUrl && typeof coverStepState?.coverImageUrl === "string") {
        coverFrontUrl = coverStepState.coverImageUrl;
      }
      const skipCoverFromCheckpoint = shouldSkipCoverImages({
        metadata: metadataState,
        coverFrontUrl,
        coverBackUrl
      });
      if (!skipCoverFromCheckpoint && (!coverFrontKey || !coverBackKey)) {
          await assertWithinTotalTimeout({
            orderId,
            stepName: "images",
            startedAtMs: startedAt,
            timeoutMs: OPS_TIMEOUTS.IMAGES_TOTAL_TIMEOUT_MS,
            orderStartedAtMs: orderStartedAt,
            details: { section: "cover_generation" }
          });
          const frontPrompt = buildCoverPromptLockedV1({ input: contractInput, cover: "front" });
          const backPrompt = buildCoverPromptLockedV1({ input: contractInput, cover: "back" });
          coverPromptVersion = frontPrompt.promptVersion;
          assertNoForbiddenTerms("cover.front", frontPrompt.prompt);
          assertNoForbiddenTerms("cover.back", backPrompt.prompt);
          const sceneryProvider = createSceneryProvider();
          const identityProvider = createIdentityProvider();
        const frontGen = await withOpsTimeout(
          runImageWithMetrics({
            providerHint: sceneryProvider.name,
            mode: "SCENERY_COVER",
            run: () =>
              withRetry(
                () =>
                  generateImageWithFallback({
                    input: contractInput,
                    primaryPrompt: frontPrompt.prompt,
                    generate: (prompt) => {
                      registerProviderCall(providerUsage, {
                        provider: sceneryProvider.name,
                        role: "scenery"
                      });
                      return sceneryProvider.generate({
                        prompt,
                        negativePrompt: DEFAULT_NEGATIVE_PROMPT,
                        seed: hashSeed(`${orderId}:cover-front`),
                        width: 1024,
                        height: 1024,
                        pageIndex: 0,
                        orderId
                      });
                    },
                    fallbackGenerate: (prompt) => {
                      registerProviderCall(providerUsage, {
                        provider: identityProvider.name,
                        role: "scenery"
                      });
                      return identityProvider.generate({
                        prompt,
                        negativePrompt: DEFAULT_NEGATIVE_PROMPT,
                        seed: hashSeed(`${orderId}:cover-front`),
                        width: 1024,
                        height: 1024,
                        pageIndex: 0,
                        orderId
                      });
                    }
                  }),
                {
                  attempts: Math.max(1, OPS_TIMEOUTS.IMAGE_RETRY_MAX + 1),
                  delayMs: 1000,
                  backoff: 2,
                  timeoutMs: OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
                  retryOn: isRetryableWorkerError
                }
              )
          }),
          OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
          { stepName: "images", orderId, details: { page: "cover-front" } }
        );
        const backGen = await withOpsTimeout(
          runImageWithMetrics({
            providerHint: sceneryProvider.name,
            mode: "SCENERY_COVER",
            run: () =>
              withRetry(
                () =>
                  generateImageWithFallback({
                    input: contractInput,
                    primaryPrompt: backPrompt.prompt,
                    generate: (prompt) => {
                      registerProviderCall(providerUsage, {
                        provider: sceneryProvider.name,
                        role: "scenery"
                      });
                      return sceneryProvider.generate({
                        prompt,
                        negativePrompt: DEFAULT_NEGATIVE_PROMPT,
                        seed: hashSeed(`${orderId}:cover-back`),
                        width: 1024,
                        height: 1024,
                        pageIndex: -1,
                        orderId
                      });
                    },
                    fallbackGenerate: (prompt) => {
                      registerProviderCall(providerUsage, {
                        provider: identityProvider.name,
                        role: "scenery"
                      });
                      return identityProvider.generate({
                        prompt,
                        negativePrompt: DEFAULT_NEGATIVE_PROMPT,
                        seed: hashSeed(`${orderId}:cover-back`),
                        width: 1024,
                        height: 1024,
                        pageIndex: -1,
                        orderId
                      });
                    }
                  }),
                {
                  attempts: Math.max(1, OPS_TIMEOUTS.IMAGE_RETRY_MAX + 1),
                  delayMs: 1000,
                  backoff: 2,
                  timeoutMs: OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
                  retryOn: isRetryableWorkerError
                }
              )
          }),
          OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
          { stepName: "images", orderId, details: { page: "cover-back" } }
        );

        await touchStepHeartbeat(orderId, "upload", { message: "cover_assets_upload_start" });
        const storedFront = await withOpsTimeout(
          saveGeneratedImageFromUrl({
            url: frontGen.result.imageUrl,
            sessionId: order.onboardingSessionId,
            filenamePrefix: `book-${orderId}-cover-front`,
            storageKey: coverStorageKey(orderId, "front"),
            pageIndex: 0,
            version: coverPromptVersion
          }),
          OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
          { stepName: "upload", orderId, details: { type: "cover_front" } }
        );
        const storedBack = await withOpsTimeout(
          saveGeneratedImageFromUrl({
            url: backGen.result.imageUrl,
            sessionId: order.onboardingSessionId,
            filenamePrefix: `book-${orderId}-cover-back`,
            storageKey: coverStorageKey(orderId, "back"),
            pageIndex: -1,
            version: coverPromptVersion
          }),
          OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
          { stepName: "upload", orderId, details: { type: "cover_back" } }
        );
        coverFrontKey = storedFront.storageKey;
        coverBackKey = storedBack.storageKey;
        coverFrontUrl = storedFront.url;
        coverBackUrl = storedBack.url;
        metadataState = markCoverImageDone(metadataState, {
          coverImageUrl: storedFront.url,
          coverPdfUrl: null,
          nowIso: new Date().toISOString()
        });
        await prisma.order.update({
          where: { id: orderId },
          data: {
            assetsJson: {
              ...(order.assetsJson && typeof order.assetsJson === "object"
                ? (order.assetsJson as Record<string, unknown>)
                : {}),
              coverFrontKey: coverFrontKey ?? undefined,
              coverBackKey: coverBackKey ?? undefined,
              coverFrontUrl: coverFrontUrl ?? undefined,
              coverBackUrl: coverBackUrl ?? undefined,
              coverPromptVersion: coverPromptVersion ?? undefined
            } as Prisma.InputJsonValue,
            metadata: metadataState as Prisma.InputJsonValue
          }
        });

        await prisma.generationArtifact.upsert({
          where: {
            orderId_type_index_promptVersion_promptHash: {
              orderId,
              type: "IMAGE",
              index: 0,
              promptVersion: coverPromptVersion,
              promptHash: hashPrompt(frontPrompt.prompt)
            }
          },
          update: { status: "DONE", outputUrl: storedFront.url },
          create: {
            orderId,
            type: "IMAGE",
            index: 0,
            status: "DONE",
            promptVersion: coverPromptVersion,
            promptHash: hashPrompt(frontPrompt.prompt),
            outputUrl: storedFront.url,
            scope: "COVER_FRONT"
          }
        });
        await prisma.generationArtifact.upsert({
          where: {
            orderId_type_index_promptVersion_promptHash: {
              orderId,
              type: "IMAGE",
              index: -1,
              promptVersion: coverPromptVersion,
              promptHash: hashPrompt(backPrompt.prompt)
            }
          },
          update: { status: "DONE", outputUrl: storedBack.url },
          create: {
            orderId,
            type: "IMAGE",
            index: -1,
            status: "DONE",
            promptVersion: coverPromptVersion,
            promptHash: hashPrompt(backPrompt.prompt),
            outputUrl: storedBack.url,
            scope: "COVER_BACK"
          }
        });
      } else if (skipCoverFromCheckpoint) {
        logStage("cover_images_skip_checkpoint", { orderId, stage });
      }

      const totalPages = pages.length || imageResults.length || contractInput.book.totalPages;
      const failureRatio = totalPages ? failedPages / totalPages : 0;
      const imagesFlag =
        failureRatio > IMAGE_FAILURE_THRESHOLD_RATIO
          ? "IMAGES_FAILED_MANY"
          : usedFallback
          ? "IMAGES_FALLBACK_USED"
          : hasImageErrors
          ? "IMAGES_PARTIAL"
          : "IMAGES_OK";
      for (const item of imageResults) {
        if (typeof item?.page !== "number" || typeof item?.url !== "string") continue;
        if (item?.status !== "OK" && item?.status !== "FALLBACK") continue;
        metadataState = markSpreadDone(metadataState, {
          index: item.page,
          url: item.url,
          provider: typeof item.provider === "string" ? item.provider : undefined,
          nowIso: new Date().toISOString()
        });
      }
      if (coverFrontUrl) {
        metadataState = markCoverImageDone(metadataState, {
          coverImageUrl: coverFrontUrl,
          coverPdfUrl: getOpsSteps(metadataState).cover?.coverPdfUrl ?? null,
          nowIso: new Date().toISOString()
        });
      }

      await prisma.order.update({
        where: { id: orderId },
        data: {
          imageResultsJson: imageResults as Prisma.InputJsonValue,
          assetsJson: {
            ...(order.assetsJson && typeof order.assetsJson === "object"
              ? (order.assetsJson as Record<string, unknown>)
              : {}),
            coverFrontKey: coverFrontKey ?? undefined,
            coverBackKey: coverBackKey ?? undefined,
            coverFrontUrl: coverFrontUrl ?? undefined,
            coverBackUrl: coverBackUrl ?? undefined,
            coverPromptVersion: coverPromptVersion ?? undefined
          } as Prisma.InputJsonValue,
          metadata: withProvidersInMetadata(
            {
              ...metadataState,
              assets: {
                ...((metadataState as any)?.assets ?? {}),
                book: {
                  ...((metadataState as any)?.assets?.book ?? {}),
                  coverImageUrl: coverFrontUrl ?? undefined,
                  backCoverImageUrl: coverBackUrl ?? undefined
                }
              }
            },
            providerUsage
          ) as Prisma.InputJsonValue,
          status: "QUEUED",
          links: {
            ...(order.links && typeof order.links === "object"
              ? (order.links as Record<string, unknown>)
              : {}),
            imageStageStatus: hasImageErrors ? "IMAGES_ERROR" : "IMAGES_DONE",
            imagesStatus: imagesFlag,
            imagesFailureRatio: Number(failureRatio.toFixed(3)),
            needsReview: failureRatio > IMAGE_FAILURE_THRESHOLD_RATIO
          } as Prisma.InputJsonValue,
          progressSteps: mergeProgressSteps(order.progressSteps, order, {
            text: "done",
            images: "done"
          })
        }
      });
      await touchProgressHeartbeat(orderId, {
        spreadsDone: totalPages,
        totalSpreads: totalPages,
        message: "images_stage_completed"
      });

      logStage("book_images_done", {
        orderId,
        stage,
        durationMs: Date.now() - startedAt
      });
      runMetrics = await recordRunMetrics({
        runId: run?.id ?? null,
        metrics: runMetrics,
        stage,
        durationMs: Date.now() - startedAt
      });
      await enqueuePrintStage({ orderId, sessionId: order.onboardingSessionId, runId: run.id });
      return runMetrics;
    } catch (err: any) {
      const latestOrder = await prisma.order.findUnique({
        where: { id: orderId },
        select: { metadata: true }
      });
      await prisma.order.update({
        where: { id: orderId },
        data: {
          metadata: withProvidersInMetadata(
            latestOrder?.metadata ?? order.metadata,
            providerUsage
          ) as Prisma.InputJsonValue
        }
      });
      logStage("book_images_failed", {
        orderId,
        stage,
        errorCode: mapErrorCode(err),
        message: String(err?.message ?? err)
      });
      throw err;
    }
  }

  if (stage === "print") {
    await touchStepHeartbeat(orderId, "pdf", {
      totalPages: contractInput.book.totalPages,
      message: "book_pdf_start"
    });
    await assertWithinTotalTimeout({
      orderId,
      stepName: "pdf",
      startedAtMs: startedAt,
      timeoutMs: OPS_TIMEOUTS.PDF_TOTAL_TIMEOUT_MS,
      orderStartedAtMs: orderStartedAt
    });
    const orderForPdf = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        storyJson: true,
        generationPromptJson: true,
        metadata: true,
        imageResultsJson: true,
        assetsJson: true
      }
    });
    if (!orderForPdf) {
      throw new Error(`ORDER_NOT_FOUND_FOR_PDF:${orderId}`);
    }
    const storySource = resolvePdfStoryFinalFromOrder({
      orderLike: orderForPdf,
      generationInput: contractInput
    });
    let metadataForPrint =
      orderForPdf.metadata && typeof orderForPdf.metadata === "object"
        ? ({ ...(orderForPdf.metadata as Record<string, unknown>) } as Record<string, unknown>)
        : {};
    const storyPagesForPdf = normalizeStoryPages(storySource.story);
    const structuralViolations = findPdfStructuralViolations(storyPagesForPdf);
    if (structuralViolations.length > 0) {
      const first = structuralViolations[0];
      if (shouldRequireQaFinalOk()) {
        const qualityErr = new Error(
          `FAILED_QUALITY: structural placeholder detected in storyFinal (page=${first.page}, pattern=${first.pattern}). Ensure refined storyFinal is persisted to storyJson before PDF.`
        );
        (qualityErr as any).code = "FAILED_QUALITY";
        throw qualityErr;
      }
      console.warn(
        JSON.stringify({
          event: "pdf_story_structural_placeholder_best_effort",
          orderId,
          violations: structuralViolations.slice(0, 8)
        })
      );
    }
    const localBase =
      env.STORAGE_PUBLIC_BASE_URL || env.APP_BASE_URL || `http://localhost:${env.PORT}`;
    const storageBase = env.STORAGE_PROVIDER === "s3" ? env.S3_PUBLIC_BASE_URL : localBase;
    const storage = createStorageProvider({
      provider: env.STORAGE_PROVIDER,
      localDir: env.STORAGE_LOCAL_DIR,
      publicBaseUrl: storageBase ?? localBase,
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

    const targetBookPages =
      (storySource.story as any)?.book?.total_pages ?? contractInput.book.totalPages;
    const spreadSteps = getOpsSteps(orderForPdf.metadata).spreads;
    const spreadItems = Array.isArray(spreadSteps?.items) ? spreadSteps.items : [];
    const expectedSpreadCount = Math.min(
      STORY_IMAGE_PAGES_TOTAL,
      Math.max(1, Math.trunc(contractInput.book.totalPages))
    );
    const checkpointSpreadResults = Array.from({ length: expectedSpreadCount }, (_, idx) => {
      const page = idx + 1;
      const found = spreadItems.find((item) => item.i === page);
      return { page, url: found?.url ?? null };
    });
    const metadataOpsForPrint = asRecord(metadataForPrint.ops);
    const identityRequiredForPdf = Boolean(metadataOpsForPrint.identityRequired);
    if (identityRequiredForPdf) {
      const identityPack = asRecord(asRecord(metadataForPrint.assets).identityPack);
      const identityPackReady = identityPack.status === "done";
      if (!identityPackReady) {
        console.log("ASSET_BARRIER_FAIL missing=", JSON.stringify(["identityPack"]));
        logPipelineTrace(orderId, "ASSET_BARRIER_FAIL", { missing: ["identityPack"] });
        const barrierErr = new Error("FAILED_ASSET_NOT_READY: identity pack is required before PDF");
        (barrierErr as any).code = "FAILED_ASSET_NOT_READY";
        throw barrierErr;
      }
    }
    console.log("ASSET_BARRIER_START expected=", expectedSpreadCount);
    logPipelineTrace(orderId, "ASSET_BARRIER_START", { expected: expectedSpreadCount });
    try {
      await assertSpreadAssetBarrier({
        expected: expectedSpreadCount,
        spreads: checkpointSpreadResults.map((item) => ({ i: item.page, url: item.url }))
      });
      console.log("ASSET_BARRIER_OK");
      logPipelineTrace(orderId, "ASSET_BARRIER_OK", { expected: expectedSpreadCount });
    } catch (err: any) {
      const missing = Array.isArray(err?.missing) ? err.missing : [];
      console.log("ASSET_BARRIER_FAIL missing=", JSON.stringify(missing));
      logPipelineTrace(orderId, "ASSET_BARRIER_FAIL", { missing });
      const barrierErr = new Error(
        `FAILED_ASSET_NOT_READY: missing/unavailable spread assets [${missing.join(",")}]`
      );
      (barrierErr as any).code = "FAILED_ASSET_NOT_READY";
      throw barrierErr;
    }
    const imageResults = sanitizeImageResultsForPdf(checkpointSpreadResults, "book");
    const imagePrecheck = precheckPdfResources({
      imageResults,
      totalPages: targetBookPages,
      placeholderUrl: await getOrCreatePlaceholderUrl()
    });
    const fontPrecheck = precheckPdfResources({
      imageResults: [],
      totalPages: 1,
      fontPaths: [
        "assets/fonts/EBGaramond-Regular.ttf",
        "assets/fonts/EBGaramond-Italic.ttf",
        "assets/fonts/EBGaramond-SemiBold.ttf"
      ]
    });
    if (fontPrecheck.missingFonts.length > 0) {
      console.warn(
        JSON.stringify({
          event: "pdf_font_fallback_enabled",
          orderId,
          missingFonts: fontPrecheck.missingFonts
        })
      );
    }
    if (imagePrecheck.missingPages.length > 0 || imagePrecheck.missingLocalFiles.length > 0) {
      console.warn(
        JSON.stringify({
          event: "pdf_precheck_missing_book_images",
          orderId,
          missingPages: imagePrecheck.missingPages.length,
          missingLocalFiles: imagePrecheck.missingLocalFiles.length
        })
      );
    }
    logPipelineTrace(orderId, "PDF_RENDER_START", { stage });
    console.log("PDF_PHASE=PRE_RENDER order=", orderId);
    console.log(
      "PDF_STORY_SOURCE order=",
      orderId,
      "field=",
      storySource.sourceField,
      "keys=",
      storySource.sourceKeys.join(","),
      "metaVersion=",
      storySource.metaVersion ?? "unknown"
    );
    console.log("PDF_PAGE1_PREVIEW order=", orderId, "text=", storySource.page1Preview);
    try {
      const pdfRenderInput = {
        orderId,
        stage,
        source: {
          field: storySource.sourceField,
          keys: storySource.sourceKeys,
          metaVersion: storySource.metaVersion ?? null
        },
        renderer: {
          title:
            sanitizeStoryTitle(
              typeof (storySource.story as any)?.title === "string"
                ? (storySource.story as any).title
                : ""
            ) || buildFallbackStoryTitle(contractInput),
          childAge: contractInput.child.age,
          totalPages: targetBookPages,
          locale: contractInput.languages.primary ?? "fr",
          qrUrl: order.qrUrl ?? null
        },
        storyPages: storyPagesForPdf.map((page) => ({
          page: typeof (page as any)?.page === "number" ? (page as any).page : null,
          text: typeof (page as any)?.text === "string" ? (page as any).text : "",
          textChars:
            typeof (page as any)?.text === "string" ? String((page as any).text).length : 0
        })),
        imageResults: imagePrecheck.normalizedResults.map((item) => ({
          page: typeof (item as any)?.page === "number" ? (item as any).page : null,
          url: typeof (item as any)?.url === "string" ? (item as any).url : null
        }))
      };
      console.log(
        JSON.stringify({
          event: "PDF_RENDER_PAYLOAD_SUMMARY",
          orderId,
          stage,
          storyPages: pdfRenderInput.storyPages.length,
          imageResults: pdfRenderInput.imageResults.length,
          firstPageChars: pdfRenderInput.storyPages[0]?.textChars ?? 0,
          lastPageChars:
            pdfRenderInput.storyPages[pdfRenderInput.storyPages.length - 1]?.textChars ?? 0
        })
      );
      if (env.NODE_ENV !== "production") {
        const debugPayloadBuffer = Buffer.from(JSON.stringify(pdfRenderInput, null, 2), "utf8");
        const debugStored = await storage.saveBuffer({
          buffer: debugPayloadBuffer,
          key: `orders/${orderId}/debug/pdf-render-input.json`,
          contentType: "application/json"
        });
        console.log(
          JSON.stringify({
            event: "PDF_RENDER_PAYLOAD_SAVED",
            orderId,
            key: debugStored.path,
            url: debugStored.url
          })
        );
      }
    } catch (err: any) {
      console.warn(
        JSON.stringify({
          event: "PDF_RENDER_PAYLOAD_SAVE_FAILED",
          orderId,
          error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
        })
      );
    }
    const assetsFromPrint =
      orderForPdf.assetsJson && typeof orderForPdf.assetsJson === "object"
        ? (orderForPdf.assetsJson as Record<string, any>)
        : {};
    let interiorPdfBuffer: Buffer | null = null;
    let coverPdfBuffer: Buffer | null = null;
    let bookPdfUrl: string | null =
      typeof assetsFromPrint.bookPdfUrl === "string"
        ? assetsFromPrint.bookPdfUrl
        : typeof assetsFromPrint.pdfUrl === "string"
        ? assetsFromPrint.pdfUrl
        : null;
    let bookPdfKey: string | null =
      typeof assetsFromPrint.bookPdfKey === "string"
        ? assetsFromPrint.bookPdfKey
        : typeof assetsFromPrint.pdfKey === "string"
        ? assetsFromPrint.pdfKey
        : null;
    if (!bookPdfUrl) {
      const fromStep = getOpsSteps(metadataForPrint).interiorPdf?.url;
      if (typeof fromStep === "string" && fromStep.trim()) {
        bookPdfUrl = fromStep;
      }
    }
    const skipInteriorPdf = shouldSkipInteriorPdf({
      metadata: metadataForPrint,
      interiorPdfUrl: bookPdfUrl
    });
    if (!skipInteriorPdf) {
      await assertProgressFresh({ orderId, stepName: "pdf", ttlMs: OPS_TIMEOUTS.STUCK_TTL_MS });
      interiorPdfBuffer = await withOpsTimeout(
        withRetry(
          () =>
            generateBookPdf({
              title:
                sanitizeStoryTitle(
                  typeof (storySource.story as any)?.title === "string"
                    ? (storySource.story as any).title
                    : ""
                ) ||
                buildFallbackStoryTitle(contractInput),
              storyPages: storyPagesForPdf,
              storyScenes: storySource.storyScenes,
              childAge: contractInput.child.age,
              imageResults: imagePrecheck.normalizedResults,
              qrUrl: order.qrUrl ?? null,
              totalPages: targetBookPages,
              locale: contractInput.languages.primary
            }),
          {
            attempts: Math.max(1, OPS_TIMEOUTS.LLM_RETRY_MAX + 1),
            delayMs: 1000,
            backoff: 2,
            timeoutMs: OPS_TIMEOUTS.PDF_TIMEOUT_MS,
            retryOn: isRetryableWorkerError
          }
        ),
        OPS_TIMEOUTS.PDF_TIMEOUT_MS,
        { stepName: "pdf", orderId, details: { kind: "book_interior" } }
      );
      await touchStepHeartbeat(orderId, "upload", { message: "book_pdf_upload_start" });
      const storedBook = await withOpsTimeout(
        storage.savePdf(interiorPdfBuffer, `orders/${orderId}/pdf/book-interior.pdf`),
        OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
        { stepName: "upload", orderId, details: { kind: "book_interior" } }
      );
      await touchProgressHeartbeat(orderId, {
        pagesDone: 1,
        totalPages: 1,
        message: "book_pdf_uploaded"
      });
      console.log(JSON.stringify({ tag: "[PDF]", orderId, kind: "book" }));
      bookPdfUrl = storedBook.url;
      bookPdfKey = storedBook.path;
      metadataForPrint = markInteriorPdfDone(metadataForPrint, {
        url: storedBook.url,
        nowIso: new Date().toISOString()
      });
      await prisma.order.update({
        where: { id: orderId },
        data: {
          assetsJson: {
            ...assetsFromPrint,
            bookPdfKey: storedBook.path,
            bookPdfUrl: storedBook.url,
            pdfKey: storedBook.path,
            pdfUrl: storedBook.url
          } as Prisma.InputJsonValue,
          metadata: metadataForPrint as Prisma.InputJsonValue
        }
      });
    } else {
      logStage("book_interior_pdf_skip_checkpoint", { orderId, stage });
      if (bookPdfUrl) {
        metadataForPrint = markInteriorPdfDone(metadataForPrint, {
          url: bookPdfUrl,
          nowIso: new Date().toISOString()
        });
        await prisma.order.update({
          where: { id: orderId },
          data: { metadata: metadataForPrint as Prisma.InputJsonValue }
        });
      }
    }
    if (!bookPdfUrl) {
      throw new Error("INTERIOR_PDF_MISSING_AFTER_CHECKPOINT");
    }
    await ensureArtifact({
      orderId,
      jobId: ctx.generationJobId,
      type: "PDF_BOOK",
      url: bookPdfUrl,
      storageKey: bookPdfKey ?? `orders/${orderId}/pdf/book-interior.pdf`,
      mimeType: "application/pdf"
    });
    const assets = assetsFromPrint;
    const existingCoverKey =
      typeof assets.bookCoverPdfKey === "string"
        ? assets.bookCoverPdfKey
        : typeof assets.coverPdfKey === "string"
        ? assets.coverPdfKey
        : null;
    let coverPdfUrl: string | null =
      typeof assets.bookCoverPdfUrl === "string"
        ? assets.bookCoverPdfUrl
        : typeof assets.coverPdfUrl === "string"
        ? assets.coverPdfUrl
        : null;
    if (!coverPdfUrl) {
      const fromStep = getOpsSteps(metadataForPrint).cover?.coverPdfUrl;
      if (typeof fromStep === "string" && fromStep.trim()) {
        coverPdfUrl = fromStep;
      }
    }
    let coverPdfKey: string | null = existingCoverKey;
    const skipCoverPdfFromCheckpoint = shouldSkipCoverPdf({
      metadata: metadataForPrint,
      coverPdfUrl
    });
    if (skipCoverPdfFromCheckpoint && !coverPdfKey && coverPdfUrl) {
      coverPdfKey = `orders/${orderId}/pdf/book-cover-wrap.pdf`;
    }
    if (!skipCoverPdfFromCheckpoint && !existingCoverKey) {
      await assertWithinTotalTimeout({
        orderId,
        stepName: "pdf",
        startedAtMs: startedAt,
        timeoutMs: OPS_TIMEOUTS.PDF_TOTAL_TIMEOUT_MS,
        orderStartedAtMs: orderStartedAt,
        details: { section: "book_cover" }
      });
      const frontKey = typeof assets.coverFrontKey === "string" ? assets.coverFrontKey : null;
      const backKey = typeof assets.coverBackKey === "string" ? assets.coverBackKey : null;
      const frontUrl =
        typeof assets.coverFrontUrl === "string"
          ? assets.coverFrontUrl
          : frontKey
          ? storage.getPublicUrl(frontKey)
          : null;
      const backUrl =
        typeof assets.coverBackUrl === "string"
          ? assets.coverBackUrl
          : backKey
          ? storage.getPublicUrl(backKey)
          : null;
      const resolveCoverFallbackFromStoryImage = async (pageNumber: number) => {
        const artifact = await prisma.artifact.findFirst({
          where: {
            orderId,
            type: ArtifactType.IMAGE_PAGE,
            pageNumber
          },
          orderBy: { createdAt: "desc" }
        });
        if (!artifact) return null;
        if (typeof artifact.url === "string" && artifact.url.trim()) return artifact.url.trim();
        if (typeof artifact.storageKey === "string" && artifact.storageKey.trim()) {
          return storage.getPublicUrl(artifact.storageKey.trim());
        }
        return null;
      };
      const resolvedFrontUrl = frontUrl ?? (await resolveCoverFallbackFromStoryImage(1));
      const resolvedBackUrl = backUrl ?? (await resolveCoverFallbackFromStoryImage(12));
      if (!frontUrl && resolvedFrontUrl) {
        console.log(
          JSON.stringify({
            event: "COVER_FRONT_FALLBACK_FROM_SPREAD",
            orderId,
            pageNumber: 1
          })
        );
      }
      if (!backUrl && resolvedBackUrl) {
        console.log(
          JSON.stringify({
            event: "COVER_BACK_FALLBACK_FROM_SPREAD",
            orderId,
            pageNumber: 12
          })
        );
      }
      const assetsForCover = assets;
      const metadataForCover = metadataForPrint;
      const siteUrl =
        env.SITE_URL ?? env.PUBLIC_SITE_URL ?? env.PUBLIC_BASE_URL ?? env.APP_BASE_URL ?? null;
      const coverMeta =
        metadataForCover.coverMeta && typeof metadataForCover.coverMeta === "object"
          ? (metadataForCover.coverMeta as Record<string, any>)
          : {};
      const coverData =
        metadataForCover.cover && typeof metadataForCover.cover === "object"
          ? (metadataForCover.cover as Record<string, any>)
          : {};
      const coverStoryTitle =
        sanitizeStoryTitle(
          typeof (storySource.story as any)?.title === "string"
            ? (storySource.story as any).title
            : typeof coverMeta.storyTitle === "string"
            ? coverMeta.storyTitle
            : ""
        ) || buildFallbackStoryTitle(contractInput);
      const coverWorkbookTitle =
        typeof coverMeta.workbookTitle === "string" && coverMeta.workbookTitle.trim()
          ? coverMeta.workbookTitle.trim()
          : "Cahier d'activites";
      const coverBackBlurb =
        typeof coverData.synopsis === "string" && coverData.synopsis.trim()
          ? coverData.synopsis.trim()
          : typeof coverMeta.bookBackBlurb === "string" && coverMeta.bookBackBlurb.trim()
          ? coverMeta.bookBackBlurb.trim()
          : typeof metadataForCover.backCoverSummary === "string"
          ? metadataForCover.backCoverSummary
          : typeof assetsForCover.backCoverSummary === "string"
          ? assetsForCover.backCoverSummary
          : null;
      const qrTargetUrl =
        typeof metadataForCover.qrTargetUrl === "string" && metadataForCover.qrTargetUrl.trim()
          ? metadataForCover.qrTargetUrl.trim()
          : ctx.qrTargetUrl;
      const titleQuality = validateStoryTitle(coverStoryTitle, "fr");
      if (
        !coverStoryTitle ||
        !titleQuality.ok ||
        !qrTargetUrl ||
        !/^https?:\/\//i.test(qrTargetUrl)
      ) {
        const qualityErr = new Error("FAILED_QUALITY: missing cover title or QR target URL");
        (qualityErr as any).code = "FAILED_QUALITY";
        throw qualityErr;
      }
      if (!resolvedFrontUrl || !resolvedBackUrl) {
        const qualityErr = new Error("FAILED_QUALITY: cover images missing for wrap render");
        (qualityErr as any).code = "FAILED_QUALITY";
        throw qualityErr;
      }
      await assertProgressFresh({ orderId, stepName: "pdf", ttlMs: OPS_TIMEOUTS.STUCK_TTL_MS });
      const coverBuffer = await withOpsTimeout(
        withRetry(
          () =>
            generateWrapCoverPdf({
              productType: "BOOK_A4",
              totalPages: contractInput.book.totalPages,
              storyTitle: coverStoryTitle,
              workbookTitle: coverWorkbookTitle,
              childName: contractInput.child.name,
              subtitle: `Une odyssee pour ${contractInput.child.name.split(/\s+/)[0] ?? contractInput.child.name}`,
              frontImageUrl: resolvedFrontUrl,
              backImageUrl: resolvedBackUrl,
              siteUrl,
              qrTargetUrl,
              bookBackBlurb: coverBackBlurb,
              workbookBackBlurb:
                typeof coverMeta.workbookBackBlurb === "string"
                  ? coverMeta.workbookBackBlurb
                  : undefined,
              universeId: contractInput.narrative.universeCategory,
              fearLabel: contractInput.fear.toSolve,
              archetype: contractInput.narrative.archetype
            }),
          {
            attempts: Math.max(1, OPS_TIMEOUTS.LLM_RETRY_MAX + 1),
            delayMs: 1000,
            backoff: 2,
            timeoutMs: OPS_TIMEOUTS.PDF_TIMEOUT_MS,
            retryOn: isRetryableWorkerError
          }
        ),
        OPS_TIMEOUTS.PDF_TIMEOUT_MS,
        { stepName: "pdf", orderId, details: { kind: "book_cover" } }
      );
      if (coverBuffer.byteLength < 8_000) {
        const qualityErr = new Error("FAILED_QUALITY: cover PDF too small");
        (qualityErr as any).code = "FAILED_QUALITY";
        throw qualityErr;
      }
      await touchStepHeartbeat(orderId, "upload", { message: "book_cover_upload_start" });
      const storedCover = await withOpsTimeout(
        storage.savePdf(coverBuffer, `orders/${orderId}/pdf/book-cover-wrap.pdf`),
        OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
        { stepName: "upload", orderId, details: { kind: "book_cover" } }
      );
      coverPdfBuffer = coverBuffer;
      coverPdfUrl = storedCover.url;
      coverPdfKey = storedCover.path;
      metadataForPrint = markCoverPdfDone(metadataForPrint, {
        coverPdfUrl: storedCover.url,
        nowIso: new Date().toISOString()
      });
      await ensureArtifact({
        orderId,
        jobId: ctx.generationJobId,
        type: "PRINT_COVER",
        url: storedCover.url,
        storageKey: storedCover.path,
        mimeType: "application/pdf"
      });
      await prisma.order.update({
        where: { id: orderId },
        data: {
          assetsJson: {
            ...assets,
            bookCoverPdfKey: storedCover.path,
            bookCoverPdfUrl: storedCover.url,
            coverPdfKey: storedCover.path,
            coverPdfUrl: storedCover.url
          } as Prisma.InputJsonValue,
          metadata: {
            ...metadataForPrint,
            assets: {
              ...((metadataForPrint as any)?.assets ?? {}),
              book: {
                ...((metadataForPrint as any)?.assets?.book ?? {}),
                coverPdfUrl: storedCover.url,
                coverPdfKey: storedCover.path,
                coverImageUrl: frontUrl ?? undefined
              }
            }
          } as Prisma.InputJsonValue
        }
      });
    } else if (skipCoverPdfFromCheckpoint) {
      logStage("book_cover_pdf_skip_checkpoint", { orderId, stage });
      if (coverPdfUrl) {
        metadataForPrint = markCoverPdfDone(metadataForPrint, {
          coverPdfUrl,
          nowIso: new Date().toISOString()
        });
        await prisma.order.update({
          where: { id: orderId },
          data: {
            metadata: metadataForPrint as Prisma.InputJsonValue
          }
        });
      }
    }
    let packPdfUrl: string | null =
      typeof assetsFromPrint.packPdfUrl === "string"
        ? assetsFromPrint.packPdfUrl
        : typeof order.packPdfUrl === "string"
        ? order.packPdfUrl
        : null;
    let packPdfKey: string | null =
      typeof assetsFromPrint.packPdfKey === "string" ? assetsFromPrint.packPdfKey : null;
    if (bookPdfUrl && coverPdfUrl) {
      try {
        if (!interiorPdfBuffer) {
          const res = await fetch(bookPdfUrl);
          if (!res.ok) {
            throw new Error(`BOOK_COMPLETE_INTERIOR_FETCH_FAILED:${res.status}`);
          }
          interiorPdfBuffer = Buffer.from(await res.arrayBuffer());
        }
        if (!coverPdfBuffer) {
          const res = await fetch(coverPdfUrl);
          if (!res.ok) {
            throw new Error(`BOOK_COMPLETE_COVER_FETCH_FAILED:${res.status}`);
          }
          coverPdfBuffer = Buffer.from(await res.arrayBuffer());
        }
        const completePdfBuffer = await withOpsTimeout(
          mergePdfBuffers([coverPdfBuffer, interiorPdfBuffer]),
          OPS_TIMEOUTS.PDF_TIMEOUT_MS,
          { stepName: "pdf", orderId, details: { kind: "book_complete" } }
        );
        const storedComplete = await withOpsTimeout(
          storage.savePdf(completePdfBuffer, `orders/${orderId}/pdf/book-complete.pdf`),
          OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
          { stepName: "upload", orderId, details: { kind: "book_complete" } }
        );
        packPdfUrl = storedComplete.url;
        packPdfKey = storedComplete.path;
      } catch (err: any) {
        console.error(
          JSON.stringify({
            event: "book_complete_pdf_merge_failed",
            orderId,
            error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
          })
        );
      }
    }

    let bookPrintPdfUrl: string | null = null;
    let bookPrintPdfKey: string | null = null;
    if (order.printIncluded && env.PRINT_ENABLED) {
      if (!interiorPdfBuffer) {
        const res = await fetch(bookPdfUrl);
        if (!res.ok) {
          throw new Error(`PRINT_INTERIOR_FETCH_FAILED:${res.status}`);
        }
        interiorPdfBuffer = Buffer.from(await res.arrayBuffer());
      }
      const prepared = await withOpsTimeout(
        preparePrintPdf({
          buffer: interiorPdfBuffer,
          storedUrl: bookPdfUrl,
          storedKey: bookPdfKey ?? `orders/${orderId}/pdf/book-interior.pdf`,
          storage,
          filenameBase: `book-${orderId}`
        }),
        OPS_TIMEOUTS.UPLOAD_TIMEOUT_MS,
        { stepName: "upload", orderId, details: { kind: "book_print_pdf" } }
      );
      bookPrintPdfUrl = prepared.url;
      bookPrintPdfKey = prepared.storageKey ?? null;
      await ensureArtifact({
        orderId,
        jobId: ctx.generationJobId,
        type: "PRINT_INTERIOR",
        url: bookPrintPdfUrl,
        storageKey: prepared.storageKey ?? bookPdfKey ?? `orders/${orderId}/pdf/book-interior.pdf`,
        mimeType: "application/pdf"
      });
    }

    const outputsJson = {
      bookPdfUrl,
      packPdfUrl: packPdfUrl ?? undefined,
      bookPrintPdfUrl: bookPrintPdfUrl ?? undefined,
      dashboardUrl: null,
      qrUrl: null,
      printSpec: null,
      pdfSpec: BOOK_INTERIOR_SPEC
    } as Prisma.InputJsonValue;

    await prisma.generationRun.update({
      where: { id: run.id },
      data: {
        status: "DONE",
        outputsJson,
        metricsJson: { finishedAt: new Date().toISOString() } as Prisma.InputJsonValue
      }
    });

    const isPack = order.productType === "PACK";
    await prisma.order.update({
      where: { id: orderId },
      data: {
        status: isPack ? "GENERATING" : "DONE",
        finishedAt: isPack ? undefined : new Date(),
        errorCode: null,
        errorMessage: null,
        bookPdfUrl: bookPdfUrl ?? order.bookPdfUrl,
        packPdfUrl: packPdfUrl ?? order.packPdfUrl,
        assetsJson: {
          ...assetsFromPrint,
          bookPdfKey: bookPdfKey ?? `orders/${orderId}/pdf/book-interior.pdf`,
          bookPrintPdfKey: bookPrintPdfKey ?? undefined,
          bookCoverPdfKey: coverPdfKey ?? undefined,
          bookCoverPdfUrl: coverPdfUrl ?? undefined,
          packPdfKey: packPdfKey ?? undefined,
          packPdfUrl: packPdfUrl ?? undefined,
          coverPdfKey: coverPdfKey ?? undefined,
          coverPdfUrl: coverPdfUrl ?? undefined
        } as Prisma.InputJsonValue,
        links: {
          ...(typeof order.links === "object" ? (order.links as Record<string, any>) : {}),
          bookPdf: bookPdfUrl ?? order.bookPdfUrl,
          packPdf: packPdfUrl ?? undefined,
          bookPrintPdf: bookPrintPdfUrl ?? undefined,
          dashboardUrl: null,
          qrUrl: null,
          pdfStatus: "PDF_OK"
        },
        progressSteps: mergeProgressSteps(order.progressSteps, order, {
          text: "done",
          images: "done",
          layout: "done",
          print:
            order.printIncluded && env.PRINT_ENABLED && !env.ODYSSEY_SIM_SKIP_PRINT
              ? "done"
              : "skipped"
        })
      }
    });
    logPipelineTrace(orderId, "PDF_RENDER_DONE", {
      stage,
      bookPdfUrl,
      bookPdfKey,
      packPdfUrl,
      packPdfKey,
      coverPdfUrl,
      coverPdfKey
    });
    console.log(
      JSON.stringify({
        tag: "[ORDER]",
        orderId,
        status: isPack ? "GENERATING" : "DONE"
      })
    );
    if (!isPack) {
      logPipelineTrace(orderId, "ORDER_READY", { stage });
    }

    if (!isPack) {
      await sendPdfReadyEmailIfNeeded(orderId);
    }

    if (!isPack && order.printIncluded && env.PRINT_ENABLED && !env.ODYSSEY_SIM_SKIP_PRINT) {
      try {
        await submitPrintIfNeeded({
          order,
          shippingAddress: order.shippingAddress ?? null,
          bookPdfUrl: bookPrintPdfUrl ?? bookPdfUrl,
          bookPdfKey: bookPrintPdfKey ?? bookPdfKey ?? `orders/${orderId}/pdf/book-interior.pdf`
        });
      } catch (err: any) {
        console.error(
          JSON.stringify({
            event: "print_submit_failed",
            orderId,
            error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
          })
        );
        await prisma.order.update({
          where: { id: orderId },
          data: {
            printStatus: "FAILED",
            progressSteps: mergeProgressSteps(order.progressSteps, order, { print: "skipped" })
          }
        });
      }
    }

    logStage("book_done", {
      orderId,
      stage,
      durationMs: Date.now() - startedAt
    });
    runMetrics = await recordRunMetrics({
      runId: run?.id ?? null,
      metrics: runMetrics,
      stage,
      durationMs: Date.now() - startedAt
    });
    return runMetrics;
  }

  return runMetrics;
}
const processRegenJob = async (job: Job<RegenJobData>) => {
  const { orderId, artifactId, type, index, scope } = job.data;
  const artifact = await prisma.generationArtifact.findUnique({ where: { id: artifactId } });
  if (!artifact || artifact.orderId !== orderId) {
    throw new Error("Artifact not found for regen job");
  }

  await prisma.generationArtifact.update({
    where: { id: artifactId },
    data: {
      status: "RUNNING",
      errorCode: null,
      errorMessage: null
    }
  });

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { shippingAddress: true, printOrder: true }
  });
  if (!order) {
    throw new Error("Order not found");
  }

  const parentEnvelope = normalizeClosedEnvelope(
    (order.parentOptions ?? {}) as Record<string, unknown>,
    order.productType
  );
  const form = extractFormFromEnvelope(parentEnvelope) as Record<string, any>;
  const events = await prisma.onboardingEvent.findMany({
    where: { sessionId: order.onboardingSessionId },
    orderBy: { createdAt: "asc" }
  });
  const input = await getOrBuildGenerationInput({
    order,
    parentEnvelope,
    events
  });
  const languagePrimary = input.languages.primary ?? "fr";
  const seasonId = normalizeSeasonIdFromForm(form, null);
  const seasonAddon = seasonId ? seasonPromptAddon(seasonId, languagePrimary) : "";

  try {
    if (type === "IMAGE") {
      if (order.productType !== "BOOK") {
        throw new Error("IMAGE regen only supported for book orders");
      }
      if (typeof index !== "number") {
        throw new Error("IMAGE regen requires index");
      }
      const imagePrompts = assertImagePromptsForInput(order.imagePromptsJson, input);
      const page = imagePrompts.pages.find((p) => p.page === index);
      if (!page) {
        throw new Error("Image page not found");
      }
        const story = normalizeStoryOutput(
          assertStoryOutputForInput(order.storyJson, input)
        );
      const generationContext = buildGenerationContext(input);
      const pagePlans = planPagesFromStory(story, generationContext);
      const planByPage = new Map(pagePlans.map((plan) => [plan.pageNumber, plan]));
      const storyTextByPage = new Map(
        story.pages.map((storyPage) => [storyPage.page, typeof storyPage.text === "string" ? storyPage.text : ""])
      );

      const assets = (order.assetsJson ?? {}) as AssetRefs;
      const identityRefs = Array.isArray(imagePrompts.identity?.reference_assets)
        ? imagePrompts.identity.reference_assets
        : [];
      const identityAssetUrlMap = new Map<string, string>();
      for (const ref of identityRefs) {
        const assetId = typeof ref?.assetId === "string" ? ref.assetId : null;
        if (!assetId) continue;
        const url = await getAssetPublicUrl(assetId);
        if (url) identityAssetUrlMap.set(assetId, url);
      }

      const identityChildUrls: string[] = [];
      const identityParentUrls: string[] = [];
      const identityComfortUrls: string[] = [];
      for (const ref of identityRefs) {
        const url = identityAssetUrlMap.get(ref.assetId);
        if (!url) continue;
        const kind = ref.kind ?? "identity_ref";
        if (kind === "child_photo" || kind === "child_ref" || kind === "hero_master") {
          identityChildUrls.push(url);
          continue;
        }
        if (kind === "parent_photo" || kind === "parent_ref") {
          identityParentUrls.push(url);
          continue;
        }
        if (kind === "comfort_object_photo" || kind === "comfort_object_ref") {
          identityComfortUrls.push(url);
          continue;
        }
      }

      const sessionRefs = await getSessionReferenceUrls(order.onboardingSessionId);
      const metadataRefUrls = extractPhotoUrlsFromMetadata(order);
      const groupedRefs = buildImageReferenceGroups({
        heroMasterRef: assets.hero_master_ref,
        childRef: assets.child_ref,
        parentRefs: assets.style_refs,
        comfortObjectRef: assets.comfort_object_ref
      });
      if (
        sessionRefs.childPhotoUrls.length ||
        identityChildUrls.length ||
        metadataRefUrls.childPhotoUrls.length
      ) {
        groupedRefs.childFaceUrls = [
          ...(groupedRefs.childFaceUrls ?? []),
          ...sessionRefs.childPhotoUrls,
          ...identityChildUrls,
          ...metadataRefUrls.childPhotoUrls
        ];
      }
      if (
        sessionRefs.parentPhotoUrls.length ||
        identityParentUrls.length ||
        metadataRefUrls.parentPhotoUrls.length
      ) {
        groupedRefs.parentFaceUrls = [
          ...(groupedRefs.parentFaceUrls ?? []),
          ...sessionRefs.parentPhotoUrls,
          ...identityParentUrls,
          ...metadataRefUrls.parentPhotoUrls
        ];
      }
      if (
        sessionRefs.comfortObjectUrls.length ||
        identityComfortUrls.length ||
        metadataRefUrls.comfortObjectUrls.length
      ) {
        groupedRefs.comfortObjectUrls = [
          ...(groupedRefs.comfortObjectUrls ?? []),
          ...sessionRefs.comfortObjectUrls,
          ...identityComfortUrls,
          ...metadataRefUrls.comfortObjectUrls
        ];
      }
      if (sessionRefs.petPhotoUrls.length || metadataRefUrls.petPhotoUrls.length) {
        groupedRefs.comfortObjectUrls = [
          ...(groupedRefs.comfortObjectUrls ?? []),
          ...sessionRefs.petPhotoUrls,
          ...metadataRefUrls.petPhotoUrls
        ];
      }

      const metadataJson =
        order.metadata && typeof order.metadata === "object"
          ? ({ ...(order.metadata as Record<string, unknown>) } as Record<string, unknown>)
          : {};
      const childPhotoRef =
        groupedRefs.childFaceUrls?.[0] ??
        sessionRefs.childPhotoUrls[0] ??
        identityChildUrls[0] ??
        null;
      const anchorPhotoRef =
        groupedRefs.comfortObjectUrls?.[0] ??
        sessionRefs.comfortObjectUrls[0] ??
        sessionRefs.petPhotoUrls[0] ??
        identityComfortUrls[0] ??
        null;
      const parentPhotoRef =
        groupedRefs.parentFaceUrls?.[0] ??
        sessionRefs.parentPhotoUrls[0] ??
        identityParentUrls[0] ??
        null;
      const imageRefSpecs = await resolveImageReferenceSpecs({
        orderId,
        input,
        story,
        metadata: metadataJson,
        childPhotoRef,
        anchorPhotoRef,
        parentPhotoRef,
        allowVisionExtraction:
          env.NODE_ENV === "production" && !env.ODYSSEY_SIM_MODE && !env.AI_SIM_MODE,
        openAiApiKey: env.OPENAI_API_KEY,
        openAiBaseUrl: env.OPENAI_BASE_URL,
        openAiModel: env.OPENAI_RESPONSES_MODEL ?? env.OPENAI_MODEL
      });
      const identitySpec = imageRefSpecs.identitySpec;
      if (imageRefSpecs.updated) {
        await prisma.order.update({
          where: { id: orderId },
          data: {
            metadata: imageRefSpecs.metadata as Prisma.InputJsonValue
          }
        });
      }
      const universeProfile = getUniverseVisualProfile(input.narrative.universeCategory);
      const spreadDirectives = buildSpreadSceneryDirectives({
        input,
        story,
        totemSpec: imageRefSpecs.totemSpec,
        totemPlan: imageRefSpecs.totemPlan,
        parentCameoSpec: imageRefSpecs.parentCameoSpec
      });
      const spreadIndex = Math.min(STORY_IMAGE_PAGES_TOTAL, Math.max(1, Math.trunc(page.page)));
      const directive = spreadDirectives[spreadIndex - 1] ?? spreadDirectives[0];
      if (!directive) {
        throw new Error("IMAGE_DIRECTIVE_MISSING");
      }
      const canonicalDirective = getSpreadDirective({
        story,
        spreadIndex,
        context: createImageDirectiveContextFromInput(input)
      });
      const visualCoherence = resolveStoryVisualCoherence({
        orderId,
        story,
        ageMode: input.aging.mode,
        universeCategory: input.narrative.universeCategory,
        narrativeArchetype: input.narrative.archetype,
        heroName: input.child.name,
        heroAuraColor: input.symbolism.auraColor,
        heroMagicSymbol: input.symbolism.magicSymbol
      });
      const mode = getImageModeForPage(page.page - 1, input.book.totalPages);
      const identityProviderEnabled = isReplicateIdentityEnabled();
      const identityProvider = createIdentityProvider();
      const sceneryProvider = createSceneryProvider();
      const primaryProvider =
        mode === "IDENTITY" && identityProviderEnabled ? identityProvider : sceneryProvider;
      const fallbackProvider =
        mode === "IDENTITY"
          ? sceneryProvider
          : identityProviderEnabled
          ? identityProvider
          : sceneryProvider;
      const pagePlan = planByPage.get(page.page);
      const storyText = storyTextByPage.get(page.page) ?? "";
      const primaryPromptPackage = buildSceneryPrompt({
        provider: primaryProvider.name,
        mode,
        identitySpec,
        directive,
        imageDirective: canonicalDirective.directive,
        visualCoherence,
        universeProfile,
        childName: input.child.name,
        storyText,
        sceneDescription: pagePlan?.descriptionScenePage,
        actionHint: pagePlan?.actionChildMain,
        companionName: input.inclusion.companionName,
        comfortObjectName: input.anchors.comfortObject.name,
        petName: input.anchors.pet.name,
        parentName: input.anchors.parent.name,
        includeCompanion: pagePlan?.includeCompanion ?? false
      });
      const fallbackPromptPackage = buildSceneryPrompt({
        provider: fallbackProvider.name,
        mode,
        identitySpec,
        directive,
        imageDirective: canonicalDirective.directive,
        visualCoherence,
        universeProfile,
        childName: input.child.name,
        storyText,
        sceneDescription: pagePlan?.descriptionScenePage,
        actionHint: pagePlan?.actionChildMain,
        companionName: input.inclusion.companionName,
        comfortObjectName: input.anchors.comfortObject.name,
        petName: input.anchors.pet.name,
        parentName: input.anchors.parent.name,
        includeCompanion: pagePlan?.includeCompanion ?? false
      });
      const renderedPrompt = primaryPromptPackage.prompt;
      const renderedNegativePrompt =
        primaryPromptPackage.negativePrompt ?? DEFAULT_NEGATIVE_PROMPT;
      logPipelineTrace(orderId, "IMAGE_PROMPT_SOURCE", {
        spread: page.page,
        source: canonicalDirective.source
      });
      logPipelineTrace(orderId, "IMAGE_PROMPT_FINAL", {
        spread: page.page,
        hash: hashPrompt(renderedPrompt),
        providerKind: mode === "IDENTITY" ? "identity" : "scenery"
      });
      logPipelineTrace(
        orderId,
        mode === "IDENTITY" ? "IDENTITY_PROMPT_HASH" : "SCENERY_PROMPT_HASH",
        {
          spread: page.page,
          hash: hashPrompt(renderedPrompt)
        }
      );
      const promptVersion =
        mode === "IDENTITY" ? IMAGE_IDENTITY_PROMPT_VERSION : IMAGE_SCENERY_PROMPT_VERSION;
      const pageRefs = Object.keys(groupedRefs).length > 0 ? groupedRefs : undefined;
      const seed =
        typeof primaryPromptPackage.params?.seed === "number"
          ? Math.trunc(primaryPromptPackage.params.seed)
          : hashSeed(`${orderId}:${page.page}`);
      logPipelineTrace(orderId, "IMAGE_SEED_USED", {
        spread: page.page,
        kind: mode === "IDENTITY" ? "identity" : "scenery",
        provider: primaryProvider.name,
        seed
      });
      const buildInput = (
        prompt: string,
        promptPackage: {
          negativePrompt?: string;
          params?: { seed?: number; guidanceScale?: number };
        }
      ) => ({
        prompt,
        negativePrompt: promptPackage.negativePrompt ?? DEFAULT_NEGATIVE_PROMPT,
        seed:
          typeof promptPackage.params?.seed === "number"
            ? Math.trunc(promptPackage.params.seed)
            : seed,
        width: 1024,
        height: 1024,
        pageIndex: page.page,
        orderId,
        guidanceScale:
          typeof promptPackage.params?.guidanceScale === "number"
            ? promptPackage.params.guidanceScale
            : undefined,
        referenceStrength:
          imagePrompts.identity?.likeness_target === "high"
            ? env.IMAGE_REFERENCE_STRENGTH
            : undefined
      });
      const gen = await runImageWithMetrics({
        providerHint: primaryProvider.name,
        mode,
        run: () => withRetry(
        () =>
          generateImageWithFallback({
            input,
            primaryPrompt: renderedPrompt,
            generate: (prompt) =>
              primaryProvider.generate({
                ...buildInput(prompt, primaryPromptPackage),
                references: pageRefs
              }),
            fallbackGenerate:
              mode === "IDENTITY" && identityProviderEnabled
                ? undefined
                : () =>
                    fallbackProvider.generate({
                      ...buildInput(fallbackPromptPackage.prompt, fallbackPromptPackage),
                      references: pageRefs
                    })
          }),
        {
          attempts: Math.max(1, OPS_TIMEOUTS.IMAGE_RETRY_MAX + 1),
          delayMs: 1000,
          backoff: 2,
          timeoutMs: OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
          retryOn: isRetryableWorkerError
        }
      )
      });

      const storedImage = await saveGeneratedImageFromUrl({
        url: gen.result.imageUrl,
        sessionId: order.onboardingSessionId,
        filenamePrefix: `book-${orderId}-page-${page.page}`,
        pageIndex: page.page,
        version: promptVersion
      });

      const existingResults = Array.isArray(order.imageResultsJson)
        ? (order.imageResultsJson as Array<Record<string, any>>)
        : [];
      const nextResults = existingResults.filter((item) => item?.page !== page.page);
      nextResults.push({
        page: page.page,
        status: "OK",
        assetId: storedImage.assetId,
        url: storedImage.url,
        provider: gen.result.provider,
        providerUsed: gen.result.provider,
        mode,
        seed,
        prompt: renderedPrompt,
        negativePrompt: renderedNegativePrompt,
        promptVersion,
        meta: gen.result.providerMeta ?? {}
      });

      await prisma.order.update({
        where: { id: orderId },
        data: { imageResultsJson: nextResults as Prisma.InputJsonValue }
      });

      await prisma.generationArtifact.update({
        where: { id: artifactId },
        data: {
          status: "DONE",
          outputUrl: storedImage.url,
          outputJson: {
            page: page.page,
            assetId: storedImage.assetId,
            promptVersion
          } as Prisma.InputJsonValue
        }
      });
      return { ok: true };
    }

    if (type === "WORKBOOK") {
      if (order.productType !== "WORKBOOK") {
        throw new Error("WORKBOOK regen only supported for workbook orders");
      }
      if (typeof index !== "number") {
        throw new Error("WORKBOOK regen requires index");
      }
      const closedEnvelope = extractClosedFormEnvelope(parentEnvelope);
      const workbookForm =
        closedEnvelope?.productType === "WORKBOOK" ? closedEnvelope.form : null;
      const workbookFormParsed =
        workbookFormSchema.safeParse(workbookForm).success
          ? (workbookForm as WorkbookFormV1)
          : buildWorkbookFormFromContext(form, input);
      const workbookFormValidated = validateWorkbookFormOrThrow(workbookFormParsed);
      const plan = generateWorkbookPlan(workbookFormValidated, orderId);
      const target = plan.pages.find((p) => p.pageIndex === index);
      if (!target) {
        throw new Error("Workbook page not found");
      }
      const promptOut = buildWorkbookPagePrompt(target, workbookFormValidated);

      if (!env.ENABLE_WORKBOOK_IMAGES) {
        await prisma.generationArtifact.update({
          where: { id: artifactId },
          data: {
            status: "DONE",
            outputJson: {
              page: index,
              prompt: promptOut.prompt,
              negativePrompt: promptOut.negativePrompt,
              promptVersion: WORKBOOK_MASTER_PROMPT_VERSION
            } as Prisma.InputJsonValue
          }
        });
        return { ok: true };
      }

      const imageGenerator = createImageGenerator();
      const gen = await runImageWithMetrics({
        providerHint: env.IMAGE_PROVIDER,
        mode: "WORKBOOK",
        run: () => withRetry(
        () =>
          generateImageWithFallback({
            input,
            primaryPrompt: promptOut.prompt,
            generate: (prompt) =>
              imageGenerator.generate({
                prompt,
                negativePrompt: promptOut.negativePrompt ?? DEFAULT_NEGATIVE_PROMPT,
                seed: hashSeed(`${orderId}:workbook:${index}`),
                width: 1024,
                height: 1024,
                pageIndex: index,
                orderId
              })
          }),
        {
          attempts: Math.max(1, OPS_TIMEOUTS.IMAGE_RETRY_MAX + 1),
          delayMs: 1000,
          backoff: 2,
          timeoutMs: OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
          retryOn: isRetryableWorkerError
        }
      )
      });
      const storedImage = await saveGeneratedImageFromUrl({
        url: gen.result.imageUrl,
        sessionId: order.onboardingSessionId,
        filenamePrefix: `workbook-${orderId}-page-${index}`,
        pageIndex: index,
        version: WORKBOOK_MASTER_PROMPT_VERSION
      });

      const workbookImageResults =
        (order.workbookImageResultsJson as any) ?? { activities: [], solutions: [] };
      const activities = Array.isArray(workbookImageResults.activities)
        ? workbookImageResults.activities.filter((item: any) => item?.page !== index)
        : [];
      activities.push({
        page: index,
        assetId: storedImage.assetId,
        url: storedImage.url,
        provider: gen.result.provider,
        prompt: promptOut.prompt,
        negativePrompt: promptOut.negativePrompt,
        meta: {
          ...(gen.result.providerMeta ?? {}),
          width: IMAGE_DEFAULT_SIZE,
          height: IMAGE_DEFAULT_SIZE
        }
      });
      const nextWorkbookImages = {
        ...workbookImageResults,
        activities
      };

      await prisma.order.update({
        where: { id: orderId },
        data: { workbookImageResultsJson: nextWorkbookImages as Prisma.InputJsonValue }
      });

      await prisma.generationArtifact.update({
        where: { id: artifactId },
        data: {
          status: "DONE",
          outputUrl: storedImage.url,
          outputJson: {
            page: index,
            assetId: storedImage.assetId,
            promptVersion: WORKBOOK_MASTER_PROMPT_VERSION
          } as Prisma.InputJsonValue
        }
      });
      return { ok: true };
    }

    if (type === "STORY") {
      if (order.productType !== "BOOK") {
        throw new Error("STORY regen only supported for book orders");
      }
      const continuity = await buildContinuityForOrder({
        orderId,
        fallbackVolumeNumber: input.volumeNumber ?? 1
      });
      const storyLlmHooks = createStoryLlmHeartbeatHooks(orderId);
      const storyResult = await generateStoryWithFallback(
        input,
        undefined,
        continuity.continuityBlock,
        orderId,
        undefined,
        {
          ...storyLlmHooks,
          traceContext: { orderId }
        }
      ).finally(() => {
        storyLlmHooks.clearAll();
      });
      const storyJsonRawSnapshot = buildStoryJsonRawSnapshot({
        storyResult,
        phase: "story_regen",
        orderId,
        runId: null
      });
      await persistStoryJsonRawSnapshot({
        orderId,
        runId: null,
        snapshot: storyJsonRawSnapshot
      });
      const story = storyResult.story;
      const newStory = normalizeStoryOutput(assertStoryOutputForInput(story, input));
      const existingStory = order.storyJson
        ? normalizeStoryOutput(assertStoryOutputForInput(order.storyJson, input))
        : null;
      const regenScope = scope === "CLIMAX" ? "CLIMAX" : "ALL";
      let updatedStory = newStory;
      let affectedPages: number[] = [];

      if (regenScope === "CLIMAX" && existingStory) {
        const pagesToReplace = existingStory.climax_pages ?? [];
        affectedPages = pagesToReplace;
        const pageMap = new Map(newStory.pages.map((p) => [p.page, p]));
        const summaryMap = new Map(newStory.page_summaries.map((p) => [p.page, p]));
        updatedStory = {
          ...existingStory,
          pages: existingStory.pages.map((p) => pageMap.get(p.page) ?? p),
          page_summaries: existingStory.page_summaries.map(
            (p) => summaryMap.get(p.page) ?? p
          ),
          safety: newStory.safety
        };
      } else {
        affectedPages = newStory.pages.map((p) => p.page);
      }

      const qaLoop = shouldRunNarrativeQaRewrites()
        ? await runNarrativeQaLoop({
            story: updatedStory,
            generationInput: input,
            mode: shouldUseDeterministicQaMode() ? "sim" : "live",
            llm: createQaLlmProvider(),
            existingQa:
              order.metadata && typeof order.metadata === "object"
                ? ((order.metadata as Record<string, unknown>).qa as Record<string, unknown> | null) ?? null
                : null,
            force: true
          })
        : {
            story: updatedStory,
            metrics: {
              initialIssueCount: 0,
              finalIssueCount: 0,
              pagesRequested: [],
              pagesEdited: [],
              auditCalls: 0,
              refineCalls: 0,
              polishCalls: 0,
              rescueCalls: 0,
              skipped: true,
              passCount: 0,
              estimatedTokens: 0,
              estimatedCostEur: 0
            },
            finalValidation: { ok: true, issues: [] },
            qaMetadata: {
              qaComplete: false,
              passCount: 0,
              critiqueCalls: 0,
              refineCalls: 0,
              rescueCalls: 0,
              refinedPages: [],
              finalOk: true,
              remainingIssueCodes: [],
              estimatedTokens: 0,
              estimatedCostEur: 0
            }
          };
      updatedStory = normalizeStoryOutput(assertStoryOutputForInput(qaLoop.story, input));
      if (!qaLoop.finalValidation.ok) {
        console.warn(
          JSON.stringify({
            event: "story_qa_loop_best_effort_regen",
            orderId,
            issues: qaLoop.finalValidation.issues
              .slice(0, 8)
              .map((issue) => `${issue.code}@${issue.page}`)
          })
        );
      }
      if (shouldRunNarrativeQaRewrites()) {
        assertQaFinalOkOrThrow({ orderId, phase: "story_regen", qaLoop });
      }

      const existingResults = Array.isArray(order.imageResultsJson)
        ? (order.imageResultsJson as Array<Record<string, any>>)
        : [];
      const updatedResults = existingResults.map((item) => {
        if (typeof item?.page === "number" && affectedPages.includes(item.page)) {
          return { ...item, status: "STALE" };
        }
        return item;
      });

      await prisma.order.update({
        where: { id: orderId },
        data: {
          storyJson: updatedStory as Prisma.InputJsonValue,
          imageResultsJson: updatedResults as Prisma.InputJsonValue,
          metadata: {
            ...(order.metadata && typeof order.metadata === "object"
              ? (order.metadata as Record<string, unknown>)
              : {}),
            finalStoryJson: updatedStory as Prisma.InputJsonValue,
            storyWarnings: getStoryWarnings(updatedStory) as Prisma.InputJsonValue,
            storyJsonRaw: storyJsonRawSnapshot,
            qa: qaLoop.qaMetadata
          } as Prisma.InputJsonValue
        }
      });

      await prisma.generationArtifact.update({
        where: { id: artifactId },
        data: {
          status: "DONE",
          outputJson: {
            scope: regenScope,
            pagesUpdated: affectedPages
          } as Prisma.InputJsonValue
        }
      });
      return { ok: true };
    }

    throw new Error("Unsupported regen type");
  } catch (err: any) {
    const errorCode =
      type === "IMAGE" || type === "WORKBOOK" ? mapImageErrorCode(err) : mapErrorCode(err);
    const errorMessage =
      env.NODE_ENV === "development" ? String(err?.message ?? err) : null;
    await prisma.generationArtifact.update({
      where: { id: artifactId },
      data: {
        status: "ERROR",
        errorCode,
        errorMessage
      }
    });
    throw err;
  }
};

function mapErrorCode(err: any): string {
  if (err?.code === "FAILED_TIMEOUT") return "FAILED_TIMEOUT";
  if (err?.code === "FAILED_STUCK") return "FAILED_STUCK";
  if (err?.code === "FAILED_QUALITY") return "FAILED_QUALITY";
  if (err?.code === "FAILED_CONFIG") return "FAILED_CONFIG";
  if (err?.code === "FAIL_COST_GUARD") return "FAIL_COST_GUARD";
  if (err?.code === "FAILED_ASSET_NOT_READY") return "FAILED_ASSET_NOT_READY";
  if (err?.code === "FAIL_ASSET_NOT_READY") return "FAIL_ASSET_NOT_READY";
  if (err?.code === "IMG_PROVIDER_FAILED") return "IMG_PROVIDER_FAILED";
  const message = String(err?.message ?? "");
  if (/LLM_REFUSAL/i.test(message) || err?.code === "LLM_REFUSAL") return "LLM_REFUSAL";
  if (/INPUT_INVALID/i.test(message)) return "INPUT_INVALID";
  if (err?.status === 429 || err?.code === "OPENAI_429" || /rate limit|429/i.test(message)) {
    return "PROVIDER_RATE_LIMIT";
  }
  if (err?.code === "ETIMEDOUT" || /timeout/i.test(message)) return "PROVIDER_TIMEOUT";
  if (/domain\/pdf|pdf/i.test(message)) return "PDF_FAIL";
  if (/print/i.test(message)) return "PRINT_FAIL";
  return "UNKNOWN";
}

function mapError(err: any): { errorCode: string; errorMessage: string | null; recoverable: boolean } {
  const errorCode = mapErrorCode(err);
  const errorMessage = env.NODE_ENV === "development" ? String(err?.message ?? err) : null;
  if (errorCode === "FAILED_TIMEOUT") {
    return { errorCode, errorMessage, recoverable: false };
  }
  if (errorCode === "FAILED_STUCK") {
    return { errorCode, errorMessage, recoverable: false };
  }
  if (errorCode === "INPUT_INVALID") {
    return { errorCode, errorMessage, recoverable: false };
  }
  if (errorCode === "FAILED_QUALITY") {
    return { errorCode, errorMessage, recoverable: false };
  }
  if (errorCode === "FAILED_CONFIG") {
    return { errorCode, errorMessage, recoverable: false };
  }
  if (errorCode === "FAIL_COST_GUARD") {
    return { errorCode, errorMessage, recoverable: false };
  }
  if (errorCode === "FAIL_ASSET_NOT_READY" || errorCode === "FAILED_ASSET_NOT_READY") {
    return { errorCode, errorMessage, recoverable: false };
  }
  if (errorCode === "IMG_PROVIDER_FAILED") {
    return { errorCode, errorMessage, recoverable: false };
  }
  if (errorCode === "LLM_REFUSAL") {
    return { errorCode, errorMessage, recoverable: false };
  }
  if (errorCode === "PROVIDER_TIMEOUT") {
    return { errorCode, errorMessage, recoverable: true };
  }
  return { errorCode, errorMessage, recoverable: true };
}

function mapImageErrorCode(err: any): string {
  const message = String(err?.message ?? "");
  if (/IMG_PROVIDER_TIMEOUT|timeout/i.test(message)) return "IMG_PROVIDER_TIMEOUT";
  if (/IMG_PROVIDER_RATE_LIMIT|rate limit|429/i.test(message)) return "IMG_PROVIDER_RATE_LIMIT";
  if (/IMG_PROVIDER_BAD_INPUT|invalid|400|422/i.test(message)) return "IMG_PROVIDER_BAD_INPUT";
  return "IMG_PROVIDER_UNKNOWN";
}

class QueueSaturatedError extends Error {
  code = "QUEUE_SATURATED";
  constructor(message = "image queue saturated") {
    super(message);
  }
}

function resolveStage(job: Job<JobData>): "text" | "image" | "print" {
  if (job.data.stage) return job.data.stage;
  if (job.queueName === imageGenerationQueue.name) return "image";
  if (job.queueName === printPrepQueue.name) return "print";
  return "text";
}

async function enqueueImageStage(params: { orderId: string; sessionId?: string; runId?: string }) {
  try {
    const active = await imageGenerationQueue.getActiveCount();
    const waiting = await imageGenerationQueue.getWaitingCount();
    const inflight = active + waiting;
    const delayMs =
      inflight >= env.IMAGE_RATE_LIMIT_MAX ? Math.max(env.IMAGE_RATE_LIMIT_WINDOW_MS, 10000) : 0;
    const normalizedRunId =
      typeof params.runId === "string" && params.runId.trim().length ? params.runId.trim() : null;
    const jobId = normalizedRunId
      ? `order:${params.orderId}:image:${normalizedRunId}`
      : `order:${params.orderId}`;
    await imageGenerationQueue.add(
      "image-generation",
      { ...params, stage: "image" },
      buildGenerationJobOptions({
        jobId,
        priority: QUEUE_PRIORITIES.image,
        delay: delayMs,
      })
    );
  } catch (err: any) {
    const message = String(err?.message ?? "");
    if (err?.name !== "JobExistsError" && !message.includes("Job exists")) {
      throw err;
    }
  }
}

async function enqueuePrintStage(params: { orderId: string; sessionId?: string; runId?: string }) {
  try {
    const normalizedRunId =
      typeof params.runId === "string" && params.runId.trim().length ? params.runId.trim() : null;
    const jobId = normalizedRunId
      ? `order:${params.orderId}:print:${normalizedRunId}`
      : `order:${params.orderId}`;
    await printPrepQueue.add(
      "print-prep",
      { ...params, stage: "print" },
      buildGenerationJobOptions({
        jobId,
        priority: QUEUE_PRIORITIES.print
      })
    );
  } catch (err: any) {
    const message = String(err?.message ?? "");
    if (err?.name !== "JobExistsError" && !message.includes("Job exists")) {
      throw err;
    }
  }
}

function hasPageArtifactsMetadata(order: OrderWithRelations): boolean {
  const metadata =
    order.metadata && typeof order.metadata === "object"
      ? (order.metadata as Record<string, unknown>)
      : {};
  const ops = metadata.ops && typeof metadata.ops === "object" ? (metadata.ops as Record<string, unknown>) : {};
  const pageArtifacts =
    ops.pageArtifacts && typeof ops.pageArtifacts === "object"
      ? (ops.pageArtifacts as Record<string, unknown>)
      : {};
  const baseDir = typeof pageArtifacts.baseDir === "string" ? pageArtifacts.baseDir.trim() : "";
  return Boolean(baseDir && existsSync(baseDir));
}

function logStage(event: string, info: Record<string, unknown>) {
  console.log(JSON.stringify({ event, ...info }));
}

function logPipelineTrace(orderId: string, event: string, info?: Record<string, unknown>) {
  logStage(event, { orderId, ...(info ?? {}) });
}

async function recordRunMetrics(params: {
  runId?: string | null;
  metrics: Record<string, unknown> | null;
  stage: "text" | "image" | "print";
  durationMs: number;
}) {
  if (!params.runId) return params.metrics;
  const key = `stage_${params.stage}_ms`;
  const next = {
    ...(params.metrics ?? {}),
    [key]: params.durationMs,
    updatedAt: new Date().toISOString()
  };
  await prisma.generationRun.update({
    where: { id: params.runId },
    data: {
      metricsJson: next as Prisma.InputJsonValue
    }
  });
  return next;
}

type StoryTextDebugResult = Awaited<ReturnType<typeof generateStoryWithFallback>>;

function buildStoryJsonRawSnapshot(params: {
  storyResult: StoryTextDebugResult;
  phase: "text" | "story_regen";
  orderId: string;
  runId?: string | null;
}) {
  const draftStoryJson =
    detectStoryShape(params.storyResult.story) === "V3"
      ? (stripCompatMirrorsFromV3Candidate(params.storyResult.story) as Record<string, unknown>)
      : (params.storyResult.story as unknown as Record<string, unknown>);
  return {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    phase: params.phase,
    orderId: params.orderId,
    runId: params.runId ?? null,
    status: params.storyResult.status,
    provider: env.LLM_PROVIDER,
    structuredOutputs: env.LLM_PROVIDER === "openai" ? Boolean(env.LLM_USE_STRUCTURED_OUTPUTS) : false,
    draftStoryJson,
    llmDebug:
      params.storyResult.debug && typeof params.storyResult.debug === "object"
        ? (params.storyResult.debug as Record<string, unknown>)
        : null
  } as Record<string, unknown>;
}

async function persistStoryJsonRawSnapshot(params: {
  orderId: string;
  runId?: string | null;
  snapshot: Record<string, unknown>;
}) {
  const currentOrder = await prisma.order.findUnique({
    where: { id: params.orderId },
    select: { metadata: true }
  });
  const currentMeta =
    currentOrder?.metadata && typeof currentOrder.metadata === "object"
      ? ({ ...(currentOrder.metadata as Record<string, unknown>) } as Record<string, unknown>)
      : {};
  await prisma.order.update({
    where: { id: params.orderId },
    data: {
      metadata: {
        ...currentMeta,
        storyJsonRaw: params.snapshot
      } as Prisma.InputJsonValue
    }
  });
  if (!params.runId) return;
  const currentRun = await prisma.generationRun.findUnique({
    where: { id: params.runId },
    select: { outputsJson: true }
  });
  if (!currentRun) return;
  const outputs =
    currentRun.outputsJson && typeof currentRun.outputsJson === "object"
      ? ({ ...(currentRun.outputsJson as Record<string, unknown>) } as Record<string, unknown>)
      : {};
  await prisma.generationRun.update({
    where: { id: params.runId },
    data: {
      outputsJson: {
        ...outputs,
        storyJsonRaw: params.snapshot
      } as Prisma.InputJsonValue
    }
  });
}

function normalizeClosedEnvelope(
  raw: unknown,
  productType: "BOOK" | "WORKBOOK" | "PACK"
): Record<string, unknown> {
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

function normalizeSeasonIdFromForm(form: Record<string, any>, runSeasonId?: string | null) {
  return normalizeSeasonId(runSeasonId ?? form?.season?.seasonId ?? null);
}

async function fetchLastBookUniverse(sessionId: string): Promise<string | null> {
  const lastBook = await prisma.order.findFirst({
    where: { onboardingSessionId: sessionId, productType: "BOOK" },
    orderBy: { createdAt: "desc" }
  });
  if (!lastBook) return null;
  const envelope = normalizeClosedEnvelope(lastBook.parentOptions ?? {}, "BOOK");
  const form = extractFormFromEnvelope(envelope) as Record<string, any>;
  return normalizeUniverseId(form?.universe ?? form?.universeCategory);
}

async function fetchLastWorkbookUniverse(sessionId: string): Promise<string | null> {
  const lastWorkbook = await prisma.order.findFirst({
    where: { onboardingSessionId: sessionId, productType: "WORKBOOK" },
    orderBy: { createdAt: "desc" }
  });
  if (!lastWorkbook) return null;
  const envelope = normalizeClosedEnvelope(lastWorkbook.parentOptions ?? {}, "WORKBOOK");
  const form = extractFormFromEnvelope(envelope) as Record<string, any>;
  return normalizeUniverseId(form?.universe ?? form?.universeCategory);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v) => typeof v === "string" && v.trim() !== "");
  }
  const single = asString(value);
  return single ? [single] : [];
}

function hashSeed(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash % 1000000000;
}

function toInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function clampAge(value: number | null): number {
  if (value === null || Number.isNaN(value)) return 7;
  return Math.min(12, Math.max(3, value));
}

function safeString(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function buildImageReferenceGroups(params: {
  childRef?: string;
  heroMasterRef?: string;
  parentRefs?: string[];
  comfortObjectRef?: string;
}): ImageReferenceGroups {
  const childFaceUrls = [params.heroMasterRef, params.childRef].filter(
    (url): url is string => typeof url === "string" && url.length > 0
  );
  const parentFaceUrls = (params.parentRefs ?? []).filter(
    (url): url is string => typeof url === "string" && url.length > 0
  );
  const comfortObjectUrls = [params.comfortObjectRef].filter(
    (url): url is string => typeof url === "string" && url.length > 0
  );
  const refs: ImageReferenceGroups = {};
  if (childFaceUrls.length) refs.childFaceUrls = childFaceUrls;
  if (parentFaceUrls.length) refs.parentFaceUrls = parentFaceUrls;
  if (comfortObjectUrls.length) refs.comfortObjectUrls = comfortObjectUrls;
  return refs;
}

async function getSessionReferenceUrls(sessionId: string) {
  const storage = createDefaultStorageProvider();
  const assets = await prisma.asset.findMany({
    where: {
      sessionId,
      kind: {
        in: ["child_photo", "parent_photo", "comfort_object_photo", "pet_photo"]
      }
    },
    select: { kind: true, url: true, storageKey: true }
  });

  const toPublicUrl = (asset: { url: string | null; storageKey: string | null }) =>
    (typeof asset.url === "string" && asset.url.trim()) ||
    (typeof asset.storageKey === "string" && asset.storageKey.trim()
      ? storage.getPublicUrl(asset.storageKey)
      : null);

  const childPhotoUrls = assets
    .filter((a) => a.kind === "child_photo")
    .map(toPublicUrl)
    .filter(Boolean) as string[];
  const parentPhotoUrls = assets
    .filter((a) => a.kind === "parent_photo")
    .map(toPublicUrl)
    .filter(Boolean) as string[];
  const comfortObjectUrls = assets
    .filter((a) => a.kind === "comfort_object_photo")
    .map(toPublicUrl)
    .filter(Boolean) as string[];
  const petPhotoUrls = assets
    .filter((a) => a.kind === "pet_photo")
    .map(toPublicUrl)
    .filter(Boolean) as string[];

  // Fallback for sessions where asset rows were cleaned but onboardingSession still keeps photo keys.
  if (!childPhotoUrls.length || !parentPhotoUrls.length) {
    const session = await prisma.onboardingSession.findUnique({
      where: { id: sessionId },
      select: { childPhotoKey: true, parentPhotoKey: true }
    });
    if (!childPhotoUrls.length && session?.childPhotoKey) {
      childPhotoUrls.push(storage.getPublicUrl(session.childPhotoKey));
    }
    if (!parentPhotoUrls.length && session?.parentPhotoKey) {
      parentPhotoUrls.push(storage.getPublicUrl(session.parentPhotoKey));
    }
  }

  return { childPhotoUrls, parentPhotoUrls, comfortObjectUrls, petPhotoUrls };
}

function uniqueUrlStrings(values: Array<string | null | undefined>): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => (typeof value === "string" ? value.trim() : ""))
        .filter(Boolean)
    )
  );
}

function extractPhotoUrlsFromMetadata(order: OrderWithRelations): SessionReferenceUrls {
  const metadata =
    order.metadata && typeof order.metadata === "object"
      ? (order.metadata as Record<string, unknown>)
      : {};
  const storage = createDefaultStorageProvider();
  const addFromSnapshot = (kind: string): string[] => {
    const snapshot =
      metadata.sessionPhotoRefsV1 && typeof metadata.sessionPhotoRefsV1 === "object"
        ? (metadata.sessionPhotoRefsV1 as Record<string, unknown>)
        : null;
    const byKind =
      snapshot?.byKind && typeof snapshot.byKind === "object"
        ? (snapshot.byKind as Record<string, unknown>)
        : null;
    const rows = Array.isArray(byKind?.[kind]) ? (byKind?.[kind] as Array<Record<string, unknown>>) : [];
    return uniqueUrlStrings(
      rows.map((row) => {
        const url = typeof row?.url === "string" ? row.url : null;
        if (url && url.trim()) return url;
        const storageKey = typeof row?.storageKey === "string" ? row.storageKey : null;
        return storageKey && storageKey.trim() ? storage.getPublicUrl(storageKey) : null;
      })
    );
  };

  const identitySpec =
    metadata.imageIdentitySpecV2 && typeof metadata.imageIdentitySpecV2 === "object"
      ? (metadata.imageIdentitySpecV2 as Record<string, unknown>)
      : null;
  const identitySource =
    identitySpec?.source && typeof identitySpec.source === "object"
      ? (identitySpec.source as Record<string, unknown>)
      : null;

  const parentCameoSpec =
    metadata.parentCameoSpecV2 && typeof metadata.parentCameoSpecV2 === "object"
      ? (metadata.parentCameoSpecV2 as Record<string, unknown>)
      : null;
  const parentSource =
    parentCameoSpec?.source && typeof parentCameoSpec.source === "object"
      ? (parentCameoSpec.source as Record<string, unknown>)
      : null;

  const totemSpec =
    metadata.anchorTotemSpecV2 && typeof metadata.anchorTotemSpecV2 === "object"
      ? (metadata.anchorTotemSpecV2 as Record<string, unknown>)
      : null;
  const totemSource =
    totemSpec?.source && typeof totemSpec.source === "object"
      ? (totemSpec.source as Record<string, unknown>)
      : null;

  return {
    childPhotoUrls: uniqueUrlStrings([
      ...(addFromSnapshot("child_photo") ?? []),
      typeof metadata.childPhotoRef === "string" ? metadata.childPhotoRef : null,
      typeof identitySource?.photoRef === "string" ? identitySource.photoRef : null
    ]),
    parentPhotoUrls: uniqueUrlStrings([
      ...(addFromSnapshot("parent_photo") ?? []),
      typeof metadata.parentPhotoRef === "string" ? metadata.parentPhotoRef : null,
      typeof parentSource?.photoRef === "string" ? parentSource.photoRef : null
    ]),
    comfortObjectUrls: uniqueUrlStrings([
      ...(addFromSnapshot("comfort_object_photo") ?? []),
      typeof metadata.anchorPhotoRef === "string" ? metadata.anchorPhotoRef : null,
      typeof totemSource?.photoRef === "string" ? totemSource.photoRef : null
    ]),
    petPhotoUrls: uniqueUrlStrings(addFromSnapshot("pet_photo"))
  };
}

function mergeReferenceUrlSets(
  primary: SessionReferenceUrls,
  fallback: SessionReferenceUrls
): SessionReferenceUrls {
  return {
    childPhotoUrls: uniqueUrlStrings([...primary.childPhotoUrls, ...fallback.childPhotoUrls]),
    parentPhotoUrls: uniqueUrlStrings([...primary.parentPhotoUrls, ...fallback.parentPhotoUrls]),
    comfortObjectUrls: uniqueUrlStrings([
      ...primary.comfortObjectUrls,
      ...fallback.comfortObjectUrls
    ]),
    petPhotoUrls: uniqueUrlStrings([...primary.petPhotoUrls, ...fallback.petPhotoUrls])
  };
}

function hasIdentityPhotoMarkers(order: OrderWithRelations): boolean {
  const metadata =
    order.metadata && typeof order.metadata === "object" ? (order.metadata as Record<string, unknown>) : {};
  const childHash = typeof metadata.childPhotoHash === "string" && metadata.childPhotoHash.trim().length > 0;
  const parentHash = typeof metadata.parentPhotoHash === "string" && metadata.parentPhotoHash.trim().length > 0;
  const identitySpec =
    metadata.imageIdentitySpecV2 && typeof metadata.imageIdentitySpecV2 === "object"
      ? (metadata.imageIdentitySpecV2 as Record<string, unknown>)
      : null;
  const identitySpecHasSource =
    Boolean(
      identitySpec &&
        identitySpec.source &&
        typeof identitySpec.source === "object" &&
        typeof (identitySpec.source as Record<string, unknown>).photoHash === "string"
    );
  return Boolean(childHash || parentHash || identitySpecHasSource);
}

function hasIdentityPhotos(order: OrderWithRelations, refs: SessionReferenceUrls): boolean {
  const promptJson =
    order.imagePromptsJson && typeof order.imagePromptsJson === "object"
      ? (order.imagePromptsJson as Record<string, unknown>)
      : {};
  const identityBlock =
    promptJson.identity && typeof promptJson.identity === "object"
      ? (promptJson.identity as Record<string, unknown>)
      : {};
  const identityAssets = Array.isArray(identityBlock.reference_assets)
    ? (identityBlock.reference_assets as Array<Record<string, unknown>>)
    : [];
  const promptHasIdentityPhotos = identityAssets.some((asset) => {
    const kind = String(asset?.kind ?? "").trim().toLowerCase();
    return kind === "child_photo" || kind === "parent_photo";
  });
  const metadataRefs = extractPhotoUrlsFromMetadata(order);
  return (
    refs.childPhotoUrls.length > 0 ||
    refs.parentPhotoUrls.length > 0 ||
    metadataRefs.childPhotoUrls.length > 0 ||
    metadataRefs.parentPhotoUrls.length > 0 ||
    promptHasIdentityPhotos
  );
}

function buildPageImageRenderPrompt(params: {
  pagePrompt: string;
  pageVars?: Record<string, string>;
  input: GenerationInputV1;
  orderId: string;
  seasonAddon: string;
  identityHint: string;
  mode: ImageMode;
}) {
  const basePrompt = buildPrompt({
    templateId: params.mode === "IDENTITY" ? "image_identity" : "image_scenery",
    version: params.mode === "IDENTITY" ? IMAGE_IDENTITY_PROMPT_VERSION : IMAGE_SCENERY_PROMPT_VERSION,
    context: {
      variables: {
        VISUAL_STYLE: safeString(params.input.visual.style, "storybook"),
        UNIVERSE_CATEGORY: safeString(params.input.narrative.universeCategory, "forest"),
        AVATAR_DESCRIPTION: safeString(params.input.child.avatarDescription, "child hero"),
        COMFORT_OBJECT_NAME: safeString(
          params.input.anchors.comfortObject.name,
          "comfort object"
        ),
        COMFORT_OBJECT_TYPE: safeString(
          params.input.anchors.comfortObject.type,
          "object"
        ),
        PET_NAME: safeString(params.input.anchors.pet.name, "pet"),
        PET_TYPE: safeString(params.input.anchors.pet.type, "pet"),
        CONSISTENCY_REF: safeString(
          params.input.visual.consistencyRef,
          `consistency-${params.orderId}`
        ),
        COLOR_PALETTE: safeString(params.input.visual.colorPalette, "soft"),
        AURA_COLOR: safeString(params.input.symbolism.auraColor, "soft blue"),
        MAGIC_SYMBOL: safeString(params.input.symbolism.magicSymbol, "gentle star"),
        BORDER_MOTIF_ID: safeString(
          params.input.symbolism.magicSymbol ?? params.input.symbolism.finalBadge,
          "border-default"
        ),
        DESCRIPTION_SCENE_PAGE: params.pageVars?.DESCRIPTION_SCENE_PAGE ?? params.pagePrompt,
        SEASON_ADDON: params.seasonAddon || "none",
        IDENTITY_HINT: params.identityHint || "standard consistency",
        ...(params.pageVars ?? {})
      }
    }
  });
  return composeImagePromptWithMode(basePrompt, params.mode);
}

function buildGenerationContext(input: GenerationInputV1): GenerationContext {
  return {
    CHILD_NAME: input.child.name ?? "",
    CHILD_AGE: input.child.age ?? 0,
    AGING_MODE: input.aging.mode,
    UNIVERSE_CATEGORY: input.narrative.universeCategory ?? "",
    NARRATIVE_ARCHETYPE: input.narrative.archetype ?? "",
    COMFORT_OBJECT_NAME: input.anchors.comfortObject.name ?? "",
    PET_NAME: input.anchors.pet.name ?? "",
    PARENT_NAME: input.anchors.parent.name ?? "",
    PARENT_PHRASE_REFUGE: input.anchors.parent.phraseRefuge ?? "",
    INCLUSIVE_COMPANION_NAME: input.inclusion.companionName ?? "",
    INCLUSION_THEME: input.inclusion.theme ?? "",
    INCLUSION_POWER: input.inclusion.power ?? "",
    MAGICAL_TOOL: input.inclusion.magicalTool ?? "",
    PASSION_1: input.passions.p1 ?? "",
    PASSION_2: input.passions.p2 ?? "",
    FEAR_TO_SOLVE: input.fear.toSolve ?? "",
    AURA_COLOR: input.symbolism.auraColor ?? "",
    MAGIC_SYMBOL: input.symbolism.magicSymbol ?? "",
    FINAL_BADGE: input.symbolism.finalBadge ?? "",
    LANGUAGE_PRIMARY: input.languages.primary ?? "",
    TOTAL_PAGES: input.book.totalPages
  };
}

function buildContractInput(input: GenerationInputV1) {
  return validateGenerationInput({
    schemaVersion: 1,
    volumeNumber: input.volumeNumber ?? 1,
    child: {
      name: input.child.name ?? null,
      age: input.child.age ?? null,
      gender: input.child.gender ?? null,
      avatarDescription: input.child.avatarDescription ?? null
    },
    aging: { mode: input.aging.mode },
    anchors: {
      comfortObject: {
        name: input.anchors.comfortObject.name ?? null,
        type: input.anchors.comfortObject.type ?? null
      },
      pet: {
        name: input.anchors.pet.name ?? null,
        type: input.anchors.pet.type ?? null
      },
      parent: {
        name: input.anchors.parent.name ?? null,
        phraseRefuge: input.anchors.parent.phraseRefuge ?? null
      }
    },
    inclusion: {
      companionName: input.inclusion.companionName ?? null,
      theme: input.inclusion.theme ?? null,
      magicalTool: input.inclusion.magicalTool ?? null,
      power: input.inclusion.power ?? null
    },
    narrative: {
      universeCategory: input.narrative.universeCategory ?? null,
      archetype: input.narrative.archetype ?? null
    },
    passions: {
      p1: input.passions.p1 ?? null,
      p2: input.passions.p2 ?? null
    },
    fear: {
      toSolve: input.fear.toSolve ?? null
    },
    symbolism: {
      auraColor: input.symbolism.auraColor ?? null,
      magicSymbol: input.symbolism.magicSymbol ?? null,
      finalBadge: input.symbolism.finalBadge ?? null
    },
    visual: {
      style: input.visual.style ?? null,
      colorPalette: input.visual.colorPalette ?? null,
      consistencyRef: input.visual.consistencyRef ?? null
    },
    languages: {
      primary: input.languages.primary ?? null,
      secondary: input.languages.secondary ?? null
    },
    book: {
      totalPages: input.book.totalPages,
      climaxPagesCount: input.book.climaxPagesCount
    },
    story: {
      totalPages: input.book.totalPages
    },
    workbook: {
      totalPages: 50
    },
    safety: {
      pegiLevel: input.safety.pegiLevel,
      contentFilterStrict: input.safety.contentFilterStrict ?? true,
      hallucinationGuard: input.safety.hallucinationGuard ?? true
    }
  });
}

function assertStoryAndDirectives(payload: any, totalPages: number) {
  const storyPages = Array.isArray(payload?.story_pages) ? payload.story_pages : null;
  const directives = Array.isArray(payload?.image_directives) ? payload.image_directives : null;
  if (!storyPages || !directives) {
    throw new Error("INPUT_INVALID: story_pages or image_directives missing");
  }
  if (storyPages.length !== totalPages || directives.length !== totalPages) {
    throw new Error("INPUT_INVALID: story_pages/image_directives length mismatch");
  }
  for (let i = 0; i < totalPages; i += 1) {
    const pageNum = i + 1;
    if (storyPages[i]?.page !== pageNum) {
      throw new Error("INPUT_INVALID: story_pages page numbering invalid");
    }
    if (directives[i]?.page !== pageNum) {
      throw new Error("INPUT_INVALID: image_directives page numbering invalid");
    }
  }
  return { storyPages, directives };
}

function assertWorkbookPayload(payload: any) {
  const activities = Array.isArray(payload?.activities) ? payload.activities : null;
  const corrections = Array.isArray(payload?.corrections) ? payload.corrections : null;
  if (!activities || !corrections) {
    throw new Error("INPUT_INVALID: workbook activities/corrections missing");
  }
  if (activities.length !== 45 || corrections.length !== 5) {
    throw new Error("INPUT_INVALID: workbook counts invalid");
  }
  for (const item of activities) {
    if (!WORKBOOK_ACTIVITY_TYPE_IDS.includes(item?.activity_type)) {
      throw new Error("INPUT_INVALID: workbook activity_type invalid");
    }
  }
  for (const item of corrections) {
    if (!WORKBOOK_ACTIVITY_TYPE_IDS.includes(item?.activity_type)) {
      throw new Error("INPUT_INVALID: workbook correction activity_type invalid");
    }
  }
  return { activities, corrections };
}

async function getOrBuildGenerationInput(params: {
  order: { id: string; generationInputJson?: unknown | null };
  parentEnvelope: Record<string, unknown>;
  events: Array<Record<string, unknown>>;
}): Promise<GenerationInputV1> {
  if (params.order.generationInputJson !== null && params.order.generationInputJson !== undefined) {
    try {
      return assertGenerationInput(params.order.generationInputJson);
    } catch {
      // Fall through to rebuild from parent envelope if stored data is invalid.
    }
  }
  const input = assertGenerationInput(
    buildGenerationInputV1({
      parentForm: params.parentEnvelope,
      onboardingEvents: params.events as unknown as Record<string, unknown>[]
    })
  );
  await prisma.order.update({
    where: { id: params.order.id },
    data: { generationInputJson: input }
  });
  return input;
}

async function preparePrintPdf(params: {
  buffer: Buffer;
  storedUrl: string;
  storedKey?: string;
  storage: ReturnType<typeof createStorageProvider>;
  filenameBase: string;
}) {
  const { buffer, storedUrl, storage, filenameBase } = params;
  const inspection = inspectPdfX(buffer);
  if (!inspection.isPdfX) {
    console.warn(`PDF/X validation warning: ${inspection.warnings.join("; ") || "unknown"}`);
  }
  if (buffer.length < 1024) {
    throw new Error("PDF buffer too small for print");
  }
  const convert = tryConvertToPdfX4(buffer);
  if (convert.buffer) {
    const stored = await storage.savePdf(convert.buffer, `${filenameBase}-print.pdf`);
    return {
      url: stored.url,
      storageKey: stored.path,
      inspection,
      converted: true,
      warnings: [...inspection.warnings, ...convert.warnings]
    };
  }
  return {
    url: storedUrl,
    storageKey: params.storedKey,
    inspection,
    converted: false,
    warnings: inspection.warnings
  };
}

function extractClosedFormEnvelope(parentOptions: Record<string, unknown>) {
  if (!parentOptions || typeof parentOptions !== "object") return null;
  const schemaVersion = (parentOptions as { schemaVersion?: unknown }).schemaVersion;
  const productType = (parentOptions as { productType?: unknown }).productType;
  if (schemaVersion !== 1) return null;
  const form = (parentOptions as { form?: unknown }).form;
  if (!form || (productType !== "BOOK" && productType !== "WORKBOOK" && productType !== "PACK")) return null;
  const schema = productType === "WORKBOOK" ? closedWorkbookFormSchemaV1 : closedBookFormSchemaV1;
  const parsed = schema.safeParse(form);
  return parsed.success ? { productType, form: parsed.data } : null;
}

function extractClosedForm(parentOptions: Record<string, unknown>) {
  const envelope = extractClosedFormEnvelope(parentOptions);
  return envelope ? envelope.form : null;
}

function extractDashboardConfig(parentOptions: Record<string, unknown>) {
  const form = extractClosedForm(parentOptions) as any;
  const dashboard = form?.dashboard ?? {};
  return {
    enabled: dashboard?.enabled !== false,
    qrPlacement: dashboard?.qrPlacement ?? "end"
  } as { enabled: boolean; qrPlacement: "end" | "inside_cover" | "both" };
}

function buildIdentityContext(parentOptions: Record<string, unknown>): IdentityContext | null {
  const form = extractClosedForm(parentOptions);
  if (!form || !("uploads" in form)) return null;
  const uploads = (form as any).uploads ?? { childPhoto: { mode: "none" } };
  const childPhotoAssetId =
    uploads.childPhoto?.mode === "upload" ? uploads.childPhoto.assetId : undefined;
  const parentPhotoAssetId =
    uploads.parentPhoto?.mode === "upload" ? uploads.parentPhoto.assetId : undefined;
  const comfortObjectPhotoAssetId =
    uploads.comfortObjectPhoto?.mode === "upload" ? uploads.comfortObjectPhoto.assetId : undefined;
  const petPhotoAssetId =
    uploads.petPhoto?.mode === "upload" ? uploads.petPhoto.assetId : undefined;
  const anyUpload =
    childPhotoAssetId || parentPhotoAssetId || comfortObjectPhotoAssetId || petPhotoAssetId;
  if (!anyUpload) return null;
  const identity = (form as any).identity;
  const likenessTarget =
    identity?.likenessTarget ?? (childPhotoAssetId ? "high" : "standard");
  return {
    childPhotoAssetId,
    parentPhotoAssetId,
    comfortObjectPhotoAssetId,
    petPhotoAssetId,
    likenessTarget
  };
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

const DEFAULT_NEGATIVE_PROMPT =
  "text, letters, numbers, watermark, logo, signature, gore, violence, horror, sexual content";

async function attemptAutomaticTimeoutRetry(params: {
  order: OrderWithRelations | null;
  stage: "text" | "image" | "print";
  errorCode: string;
  runId?: string | null;
  jobData: JobData;
  attempt: number;
}): Promise<{ requeued: boolean; reason?: string; jobId?: string }> {
  if (!params.order) return { requeued: false, reason: "order_missing" };
  if (params.stage !== "text" || params.errorCode !== "PROVIDER_TIMEOUT") {
    return { requeued: false, reason: "not_timeout_text" };
  }
  // Text retries are now handled inside the same generation flow (draft/refine/qa).
  // Avoid enqueuing a brand new text run for provider timeouts.
  return { requeued: false, reason: "in_flow_retry_only" };
}

async function autoRecoverTextStepLocks() {
  const staleThreshold = new Date(Date.now() - AUTO_RECOVERY_MIN_DELAY_MS);
  const staleSteps = await prisma.stepRun.findMany({
    where: {
      step: "TEXT",
      status: { in: ["ERROR", "RUNNING"] },
      updatedAt: { lt: staleThreshold },
      order: {
        status: { in: ["QUEUED", "GENERATING"] }
      }
    },
    orderBy: { updatedAt: "asc" },
    take: 10,
    select: {
      id: true,
      orderId: true,
      status: true
    }
  });
  if (!staleSteps.length) return;

  for (const step of staleSteps) {
    const order = await prisma.order.findUnique({
      where: { id: step.orderId },
      include: { shippingAddress: true, printOrder: true }
    });
    if (!order) continue;
    const ops = asRecord(asRecord(order.metadata).ops);
    const lastProgressAt = typeof ops.lastProgressAt === "string" ? ops.lastProgressAt : "";
    const lastProgressTs = Date.parse(lastProgressAt);
    const isFreshGenerating =
      order.status === "GENERATING" &&
      Number.isFinite(lastProgressTs) &&
      Date.now() - lastProgressTs < OPS_TIMEOUTS.STUCK_TTL_MS;
    if (isFreshGenerating) {
      logStage("auto_recovery_skip_fresh_generating", {
        orderId: order.id,
        lastProgressAt
      });
      continue;
    }

    const inflightTextJobs = await textGenerationQueue.getJobs(
      ["active", "waiting", "delayed", "prioritized"],
      0,
      200,
      true
    );
    const hasInFlightTextJob = inflightTextJobs.some((queuedJob) => {
      const queuedOrderId = typeof queuedJob?.data?.orderId === "string" ? queuedJob.data.orderId : null;
      return queuedOrderId === order.id;
    });
    if (hasInFlightTextJob) {
      logStage("auto_recovery_skip_inflight_job", {
        orderId: order.id,
        stepRunId: step.id
      });
      continue;
    }

    const latestRun = await prisma.generationRun.findFirst({
      where: { orderId: order.id },
      orderBy: { runIndex: "desc" }
    });
    if (!latestRun) continue;

    const enqueue = await enqueueTextGenerationJob({
      orderId: order.id,
      sessionId: order.onboardingSessionId,
      runId: latestRun.id,
      stage: "text",
      suffix: `autorecover-${Date.now()}`
    });
    if (!enqueue.enqueued) continue;

    await prisma.generationRun.updateMany({
      where: {
        id: latestRun.id,
        status: { in: ["RUNNING", "ERROR"] }
      },
      data: {
        status: "QUEUED",
        errorCode: null,
        errorMessage: null
      }
    });
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: "QUEUED",
        errorCode: null,
        errorMessage: null,
        finishedAt: null
      }
    });
    logStage("auto_recovery_enqueued", {
      orderId: order.id,
      stepRunId: step.id,
      previousStepStatus: step.status,
      runId: latestRun.id,
      jobId: enqueue.jobId
    });
  }
}

function startAutoRecoveryTicker() {
  if (env.NODE_ENV === "test") return;
  if (env.OPS_AUTO_RECOVERY_ENABLED === false) {
    console.info(JSON.stringify({ event: "auto_recovery_disabled" }));
    return;
  }
  setInterval(() => {
    autoRecoverTextStepLocks().catch((err) => {
      console.error(
        JSON.stringify({
          event: "auto_recovery_failed",
          error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
        })
      );
    });
  }, AUTO_RECOVERY_SWEEP_INTERVAL_MS).unref();
}

function startPrintStuckTicker() {
  if (env.NODE_ENV === "test" || !env.PRINT_ENABLED) return;
  setInterval(() => {
    sweepStuckGelatoOrders().catch((err) => {
      console.error(
        JSON.stringify({
          event: "gelato_stuck_sweep_failed",
          error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
        })
      );
    });
  }, PRINT_STUCK_SWEEP_INTERVAL_MS).unref();
}

  const processJob = async (job: Job<JobData>) => {
    const { orderId, runId, includeCorrections, correctionsOnly } = job.data;
    const stage = resolveStage(job);
    const startedAt = Date.now();
    let orderStartedAt = startedAt;
    const lockRunId = randomUUID();
    let run: GenerationRun | null = null;
    let runMetrics: Record<string, unknown> | null = null;
    let generationJobId: string | null = null;
    let stepRunId: string | null = null;
    let order: OrderWithRelations | null = null;
    const attempt = (job.attemptsMade ?? 0) + 1;
    logStage("job_started", { orderId, jobId: job.id, stage, runId: lockRunId, attempt });
    try {
      order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { shippingAddress: true, printOrder: true }
      });
      if (!order) {
        throw new Error("Order not found");
      }
      if (hasFinalPdfReady(order)) {
        if (order.status !== "DONE") {
          await prisma.order.update({
            where: { id: orderId },
            data: {
              status: "DONE",
              errorCode: null,
              errorMessage: null,
              finishedAt: order.finishedAt ?? new Date()
            }
          });
        }
        logStage("job_skip_already_ready", { orderId, stage, status: order.status });
        return { ok: true, noop: true, reason: "already_ready" };
      }
      const latestRunAtStart = await prisma.generationRun.findFirst({
        where: { orderId },
        orderBy: { runIndex: "desc" },
        select: { id: true, status: true, runIndex: true }
      });
      if (runId && latestRunAtStart && runId !== latestRunAtStart.id) {
        logStage("job_skip_stale_run", {
          orderId,
          stage,
          runId,
          latestRunId: latestRunAtStart.id,
          latestRunIndex: latestRunAtStart.runIndex
        });
        return { ok: true, noop: true, reason: "stale_run" };
      }
      const requestedRun = runId
        ? await prisma.generationRun.findUnique({
            where: { id: runId },
            select: { id: true, orderId: true, status: true, runIndex: true }
          })
        : null;
      const hasActiveRequestedRun =
        Boolean(requestedRun) &&
        requestedRun?.orderId === orderId &&
        (requestedRun?.status === "QUEUED" || requestedRun?.status === "RUNNING");
      if (order.status === "DONE") {
        if (hasFinalPdfReady(order)) {
          logStage("job_skip_done", { orderId, stage });
          return { ok: true, noop: true, reason: "done_with_pdf" };
        }
        if (!hasActiveRequestedRun) {
          logStage("job_skip_done", { orderId, stage });
          return { ok: true, noop: true, reason: "done" };
        }
        await prisma.order.update({
          where: { id: orderId },
          data: {
            status: "QUEUED",
            finishedAt: null,
            errorCode: null,
            errorMessage: null
          }
        });
        order = await prisma.order.findUnique({
          where: { id: orderId },
          include: { shippingAddress: true, printOrder: true }
        });
        if (!order) {
          throw new Error("Order not found");
        }
        logStage("job_resume_from_done_for_active_run", {
          orderId,
          stage,
          runId: requestedRun?.id ?? null,
          runIndex: requestedRun?.runIndex ?? null
        });
      }
      if (!["PAID", "QUEUED", "GENERATING", "ERROR"].includes(order.status)) {
        logStage("job_skip_status", { orderId, stage, status: order.status });
        return { ok: false, error: "Illegal order status" };
      }
      if (order.status === "ERROR" && stage === "text") {
        await prisma.order.update({
          where: { id: orderId },
          data: {
            status: "QUEUED",
            errorCode: null,
            errorMessage: null,
            finishedAt: null
          }
        });
        order = await prisma.order.findUnique({
          where: { id: orderId },
          include: { shippingAddress: true, printOrder: true }
        });
        if (!order) {
          throw new Error("Order not found");
        }
        logStage("job_resume_from_error_for_text", { orderId, stage });
      }
      const metadataRoot = asRecord(order.metadata);
      const metadataOps = asRecord(metadataRoot.ops);
      const lastProgressAt = typeof metadataOps.lastProgressAt === "string" ? metadataOps.lastProgressAt : "";
      const lastProgressTs = Date.parse(lastProgressAt);
      const activeGenerationRunId =
        typeof metadataOps.generationRunId === "string" ? metadataOps.generationRunId.trim() : "";
      const requestedGenerationRunId = typeof runId === "string" ? runId.trim() : "";
      const isRequestedActiveRun =
        requestedGenerationRunId.length > 0 && activeGenerationRunId === requestedGenerationRunId;
      const generatingLockFresh =
        order.status === "GENERATING" &&
        Number.isFinite(lastProgressTs) &&
        Date.now() - lastProgressTs < OPS_TIMEOUTS.STUCK_TTL_MS &&
        !isRequestedActiveRun;
      if (generatingLockFresh && stage === "text") {
        logStage("job_skip_generating_fresh", { orderId, stage, lastProgressAt });
        logPipelineTrace(orderId, "LOCK_DENIED", {
          stage,
          reason: "fresh_heartbeat",
          lastProgressAt
        });
        return { ok: true, noop: true, reason: "generating_fresh" };
      }
      if (stage === "text") {
        const conflictingOrder = await prisma.order.findFirst({
          where: {
            onboardingSessionId: order.onboardingSessionId,
            id: { not: orderId },
            status: "GENERATING"
          },
          orderBy: { updatedAt: "desc" },
          select: { id: true, metadata: true, updatedAt: true }
        });
        if (conflictingOrder) {
          const conflictOps = asRecord(asRecord(conflictingOrder.metadata).ops);
          const conflictLastProgressTs = parseIsoTimestamp(conflictOps.lastProgressAt);
          const conflictFreshTs = conflictLastProgressTs ?? conflictingOrder.updatedAt.getTime();
          const isConflictFresh = Date.now() - conflictFreshTs < OPS_TIMEOUTS.STUCK_TTL_MS;
          if (isConflictFresh) {
            const retryJobId = `order:${orderId}:session-lock:${Date.now()}`;
            await textGenerationQueue.add(
              "text-generation",
              {
                orderId,
                sessionId: order.onboardingSessionId,
                runId: runId ?? undefined,
                includeCorrections,
                correctionsOnly,
                stage: "text"
              },
              buildGenerationJobOptions({
                jobId: retryJobId,
                priority: QUEUE_PRIORITIES.text,
                delay: 30000
              })
            );
            logStage("SESSION_LOCK_DENIED_REQUEUED", {
              orderId,
              stage,
              blockedByOrderId: conflictingOrder.id,
              retryJobId
            });
            logPipelineTrace(orderId, "LOCK_DENIED", {
              stage,
              reason: "session_lock",
              blockedByOrderId: conflictingOrder.id
            });
            return { ok: true, noop: true, reason: "session_lock" };
          }
        }
      }
      const lock = await acquireGenerationLock({
        orderId,
        lockRunId,
        generationRunId: runId ?? null,
        stage,
        stuckTtlMs: OPS_TIMEOUTS.STUCK_TTL_MS
      });
      if (!lock.acquired) {
        if (lock.reason === "lock_denied") {
          const retryRunId = runId ?? lock.existingGenerationRunId ?? undefined;
          logStage("GEN_LOCK_DENIED", {
            orderId,
            stage,
            runId: lockRunId,
            existingRunId: lock.existingRunId ?? null,
            existingGenerationRunId: lock.existingGenerationRunId ?? null,
            lastProgressAt: lock.lastProgressAt ?? null
          });
          logPipelineTrace(orderId, "LOCK_DENIED", {
            stage,
            reason: "lock_denied",
            existingRunId: lock.existingRunId ?? null,
            existingGenerationRunId: lock.existingGenerationRunId ?? null,
            lastProgressAt: lock.lastProgressAt ?? null
          });
          if (stage === "print") {
            try {
              if (!retryRunId) {
                logStage("GEN_LOCK_DENIED_SKIP_REQUEUE_MISSING_RUNID", {
                  orderId,
                  stage,
                  runId: lockRunId
                });
                return { ok: true, noop: true, reason: "GEN_LOCK_DENIED_MISSING_RUNID" };
              }
              await printPrepQueue.add(
                "print-prep",
                {
                  orderId,
                  sessionId: order?.onboardingSessionId,
                  runId: retryRunId,
                  stage: "print"
                },
                buildGenerationJobOptions({
                  jobId: `order:${orderId}:retry:print:${retryRunId}`,
                  priority: QUEUE_PRIORITIES.print,
                  delay: 60000
                })
              );
              logStage("GEN_LOCK_DENIED_REQUEUED", {
                orderId,
                stage,
                runId: lockRunId
              });
            } catch (err: any) {
              logStage("GEN_LOCK_DENIED_REQUEUE_FAILED", {
                orderId,
                stage,
                runId: lockRunId,
                error: String(err?.message ?? err)
              });
            }
          }
          if (stage === "image") {
            try {
              if (!retryRunId) {
                logStage("GEN_LOCK_DENIED_SKIP_REQUEUE_MISSING_RUNID", {
                  orderId,
                  stage,
                  runId: lockRunId
                });
                return { ok: true, noop: true, reason: "GEN_LOCK_DENIED_MISSING_RUNID" };
              }
              await imageGenerationQueue.add(
                "image-generation",
                {
                  orderId,
                  sessionId: order?.onboardingSessionId,
                  runId: retryRunId,
                  stage: "image"
                },
                buildGenerationJobOptions({
                  jobId: `order:${orderId}:retry:image:${retryRunId}`,
                  priority: QUEUE_PRIORITIES.image,
                  delay: 3000
                })
              );
              logStage("GEN_LOCK_DENIED_REQUEUED", {
                orderId,
                stage,
                runId: lockRunId
              });
            } catch (err: any) {
              logStage("GEN_LOCK_DENIED_REQUEUE_FAILED", {
                orderId,
                stage,
                runId: lockRunId,
                error: String(err?.message ?? err)
              });
            }
          }
          return { ok: true, noop: true, reason: "GEN_LOCK_DENIED" };
        }
        logPipelineTrace(orderId, "LOCK_DENIED", { stage, reason: lock.reason });
        logStage("job_skip_lock", { orderId, stage, runId: lockRunId, reason: lock.reason });
        return { ok: true, noop: true, reason: lock.reason };
      }
      orderStartedAt = lock.startedAtMs;
      logStage("GEN_LOCK_ACQUIRED", {
        orderId,
        stage,
        runId: lockRunId,
        attemptCount: lock.attemptCount,
        staleTakeover: lock.staleTakeover,
        previousGenerationRunId: lock.previousGenerationRunId
      });
      logPipelineTrace(orderId, "LOCK_ACQUIRED", { stage, runId: lockRunId });
      order = await prisma.order.findUnique({
        where: { id: orderId },
        include: { shippingAddress: true, printOrder: true }
      });
      if (!order) {
        throw new Error("Order not found");
      }
      if (stage === "text" && attempt <= 1) {
        logPipelineTrace(orderId, "PIPELINE_START", {
          runId: lockRunId,
          jobId: job.id ?? null
        });
      }
      if (stage === "image" && order.productType !== "WORKBOOK") {
        if (!order.storyJson) {
          const enqueue = await enqueueTextGenerationJob({
            orderId,
            sessionId: order.onboardingSessionId,
            runId: runId ?? undefined,
            stage: "text",
            suffix: `image-prereq-${Date.now()}`
          });
          logStage("image_blocked_missing_story", {
            orderId,
            stage,
            enqueuedText: enqueue.enqueued,
            reason: enqueue.reason
          });
          await prisma.order.update({
            where: { id: orderId },
            data: { status: "QUEUED" }
          });
          return { ok: true, noop: true, reason: "blocked_missing_story" };
        }
      }
      await assertWithinOrderDuration({
        orderId,
        stepName: stage === "text" ? "story" : stage === "image" ? "images" : "pdf",
        startedAtMs: orderStartedAt,
        maxDurationMs: OPS_TIMEOUTS.OPS_MAX_ORDER_DURATION_MS
      });
      const pipelineStep = resolvePipelineStep(stage, order.productType);
      const claim = await claimStepRun({
        orderId,
        step: pipelineStep,
        version: "v1",
        allowSteal: attempt > 1 || (stage === "text" && order.status !== "GENERATING"),
        generationRunId: runId ?? null
      });
      if (claim.shouldSkip) {
        logStage("job_skip_step", {
          orderId,
          stage,
          step: pipelineStep,
          claimReason: claim.reason,
          existingStatus: claim.existingStatus
        });
        if (stage === "text" && claim.reason === "already_done") {
          if (order.productType !== "WORKBOOK" && !hasPageArtifactsMetadata(order)) {
            try {
              const contractInput = assertGenerationInput(order.generationInputJson);
              const story = normalizeStoryOutput(assertStoryOutputForInput(order.storyJson, contractInput));
              const styleTokenForExports = toPromptArtStyle(contractInput.visual.style) ?? "ANIM_3D_MODERNE";
              const universeForExports = contractInput.narrative.universeCategory ?? "FOREST";
              const childAvatarRefForExports =
                contractInput.child.avatarDescription ?? contractInput.child.name ?? "child";
              const seasonIdForExports = normalizeSeasonIdFromForm(
                order.parentOptions && typeof order.parentOptions === "object"
                  ? (order.parentOptions as Record<string, unknown>)
                  : {},
                null
              );
              const exportResult = await exportPageArtifacts({
                orderId,
                orderNumber: order.orderNumber ?? null,
                generationInput: contractInput,
                story: story as Record<string, unknown>,
                seasonId: seasonIdForExports ?? null,
                styleToken: styleTokenForExports,
                universe: universeForExports,
                childAvatarRef: childAvatarRefForExports
              });
              const metadataRoot = asRecord(order.metadata);
              const metadataOps = asRecord(metadataRoot.ops);
              await prisma.order.update({
                where: { id: orderId },
                data: {
                  metadata: {
                    ...metadataRoot,
                    ops: {
                      ...metadataOps,
                      pageArtifacts: {
                        baseDir: exportResult.baseDir,
                        storyPages: exportResult.storyPages,
                        printablePages: exportResult.printablePages
                      }
                    }
                  } as Prisma.InputJsonValue
                }
              });
              logStage("page_artifacts_exported", {
                orderId,
                source: "text_already_done_path",
                baseDir: exportResult.baseDir,
                storyPages: exportResult.storyPages,
                printablePages: exportResult.printablePages
              });
            } catch (err) {
              logStage("page_artifacts_export_failed", {
                orderId,
                source: "text_already_done_path",
                error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
              });
            }
          }
          const shouldContinueToImages =
            order.imageResultsJson == null &&
            !hasFinalPdfReady(order) &&
            order.status !== "DONE";
          if (shouldContinueToImages) {
            await enqueueImageStage({
              orderId,
              sessionId: order.onboardingSessionId,
              runId: runId ?? undefined
            });
          } else {
            logStage("job_skip_stage_chain_text", {
              orderId,
              stage,
              reason: "downstream_already_ready"
            });
          }
        }
        if (stage === "image" && claim.reason === "already_done") {
          const shouldContinueToPrint =
            !hasFinalPdfReady(order) && order.status !== "DONE";
          if (shouldContinueToPrint) {
            await enqueuePrintStage({
              orderId,
              sessionId: order.onboardingSessionId,
              runId: runId ?? undefined
            });
          } else {
            logStage("job_skip_stage_chain_image", {
              orderId,
              stage,
              reason: "downstream_already_ready"
            });
          }
        }
        return { ok: true };
      }
      stepRunId = claim.stepRunId;
      logStage("step_claimed", {
        orderId,
        stage,
        step: pipelineStep,
        stepRunId,
        claimReason: claim.reason,
        existingStatus: claim.existingStatus
      });
      const stepName = getStepName(stage, order.productType);
      const willSkip = shouldSkipStage(order, stage);
      await touchStepHeartbeat(orderId, stage === "text" ? "story" : stage === "image" ? "images" : "pdf", {
        message: `stage:${stage}`
      });
      await prisma.order.update({
        where: { id: orderId },
        data: {
          status: "GENERATING",
          startedAt: order.startedAt ?? new Date(),
          errorCode: null,
          errorMessage: null,
          progressSteps: mergeProgressSteps(order.progressSteps, order, {
            text: stage === "text" ? "running" : undefined,
            images: stage === "image" ? "running" : undefined,
            layout: stage === "print" ? "running" : undefined
          })
        }
      });
      const generationJob = await prisma.generationJob.upsert({
        where: { orderId: order.id },
        update: {
          status: "RUNNING",
          startedAt: new Date(),
          errorCode: null,
          errorMessageDev: null,
          errorMessageUser: null
        },
        create: {
          orderId: order.id,
          status: "RUNNING",
          startedAt: new Date(),
          promptVersionText: getActiveStoryPromptVersion(),
          promptVersionImage: DEFAULT_PROMPT_VERSIONS.image,
          promptVersionWorkbook: DEFAULT_PROMPT_VERSIONS.workbook
        }
      });
      generationJobId = generationJob.id;
if (stage === "image") {
        const waiting = await imageGenerationQueue.getWaitingCount();
        const active = await imageGenerationQueue.getActiveCount();
        const saturationThreshold = Math.max(5, env.IMAGE_RATE_LIMIT_MAX * 5);
        if (waiting + active > saturationThreshold) {
          throw new QueueSaturatedError();
        }
      }

      run = runId ? await prisma.generationRun.findUnique({ where: { id: runId } }) : null;
      if (
        !run &&
        latestRunAtStart &&
        (latestRunAtStart.status === "QUEUED" || latestRunAtStart.status === "RUNNING")
      ) {
        run = await prisma.generationRun.findUnique({ where: { id: latestRunAtStart.id } });
      }
      if (!run) {
        const raw = order.parentOptions ?? {};
        const envelope = normalizeClosedEnvelope(raw, order.productType);
        const form = extractFormFromEnvelope(envelope);
        const created = await createGenerationRun({
          orderId: order.id,
          productType: order.productType,
          inputFormJson: envelope,
          identityJson: (form as any)?.identity ?? null,
          seasonId: normalizeSeasonIdFromForm(form as any)
        });
        run = await prisma.generationRun.findUnique({ where: { id: created.runId } });
      }
      runMetrics = (run?.metricsJson ?? {}) as Record<string, unknown>;
      if (run?.id) {
        await prisma.generationRun.update({
          where: { id: run.id },
          data: {
            status: "RUNNING",
            metricsJson: runMetrics as Prisma.InputJsonValue
          }
        });
      }
      if (!run) {
        throw new Error("Generation run not found");
      }

      await prisma.generationRun.update({
        where: { id: run.id },
        data: {
          status: "RUNNING",
          errorCode: null,
          errorMessage: null,
          metricsJson: { startedAt: new Date().toISOString() } as Prisma.InputJsonValue
        }
      });

      const parentEnvelope = normalizeClosedEnvelope(
        (run.inputFormJson ?? {}) as Record<string, unknown>,
        order.productType
      );
      const form = extractFormFromEnvelope(parentEnvelope) as Record<string, any>;
      const identityContext = buildIdentityContext(parentEnvelope);
      const dashboardConfig = extractDashboardConfig(parentEnvelope);
      let dashboardToken: string | null = null;
      let claimToken: string | null = null;
      let dashboardUrl: string | null = null;
      let claimUrl: string | null = null;
      let qrPng: Buffer | null = null;
      let qrUrl: string | null = order.qrUrl ?? null;
      let qrAssetId: string | null = order.qrAssetId ?? null;
      const orderMetadata =
        order.metadata && typeof order.metadata === "object"
          ? (order.metadata as Record<string, any>)
          : {};
      let qrTargetUrl: string | null =
        typeof orderMetadata.qrTargetUrl === "string" ? orderMetadata.qrTargetUrl : null;
      if (!qrTargetUrl) {
        const redirectToken = issueRedirectToken({
          orderId
        });
        qrTargetUrl = buildRedirectUrl(redirectToken);
      }
      const shouldRefreshQr =
        !order.qrAssetId ||
        !order.qrUrl ||
        !String(qrTargetUrl).includes("/r/");
      if (shouldRefreshQr && qrTargetUrl) {
        qrPng = await generateQrPng(qrTargetUrl, {
          margin: 4,
          scale: 8,
          darkColor: "#000000",
          lightColor: "#FFFFFF"
        });
        const saved = await saveAsset({
          buffer: qrPng,
          kind: "qr_code",
          sessionId: order.onboardingSessionId,
          filename: `qr-${orderId}.png`,
          mimeType: "image/png"
        });
        await ensureArtifact({
          orderId,
          jobId: generationJobId,
          type: "QR_CODE",
          url: saved.url,
          storageKey: saved.storageKey,
          mimeType: "image/png"
        });
        qrUrl = saved.url ?? null;
        qrAssetId = saved.assetId;
        await prisma.order.update({
          where: { id: orderId },
          data: {
            qrAssetId: saved.assetId,
            qrUrl: saved.url,
            metadata: {
              ...orderMetadata,
              qrTargetUrl
            } as Prisma.InputJsonValue
          }
        });
        orderMetadata.qrTargetUrl = qrTargetUrl;
      } else if (!qrPng && order.qrUrl) {
        try {
          const res = await fetch(order.qrUrl);
          if (res.ok) {
            qrPng = Buffer.from(await res.arrayBuffer());
          }
        } catch {
          qrPng = null;
        }
      }
      if (dashboardConfig.enabled) {
        dashboardToken = await ensureDashboardToken(orderId);
        dashboardUrl = buildDashboardUrl(dashboardToken);
        claimToken = await ensureClaimToken(orderId);
        claimUrl = buildClaimUrl(claimToken);
      }
      if (
        stage === "text" &&
        !env.EMAIL_SOLO_MODE &&
        env.EMAIL_SEND_GENERATION_STARTED &&
        order.payerEmail
      ) {
        try {
          if (!claimUrl) {
            const token = await ensureClaimToken(orderId);
            claimUrl = buildClaimUrl(token);
          }
          const accessUrl = dashboardUrl ?? claimUrl ?? null;
          await sendOrderEmailOnce({
            order,
            to: order.payerEmail,
            templateId: "GENERATION_STARTED",
            flagKey: "generationStarted",
            variables: {
              orderNumber: (order as any).orderNumber ?? undefined,
              accessUrl: accessUrl ?? undefined
            }
          });
        } catch (err) {
          console.error(
            JSON.stringify({
              event: "email.generation_started_failed",
              orderId,
              error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
            })
          );
        }
      }
      const events = await prisma.onboardingEvent.findMany({
        where: { sessionId: order.onboardingSessionId },
        orderBy: { createdAt: "asc" }
      });
      const ctx: StageContext = {
        order,
        run,
        generationJobId: generationJobId,
        stage,
        startedAt,
        orderStartedAt,
        parentEnvelope,
        form,
        identityContext,
        dashboardConfig,
        qrPng,
        qrUrl,
        qrTargetUrl,
        dashboardUrl,
        events: events as unknown as Array<Record<string, unknown>>,
        runMetrics
      };

      if (stage === "image") {
        runMetrics = await withImageConcurrency(async () => {
          if (order?.productType === "WORKBOOK") {
            return await processWorkbookStage(ctx);
          }
          return await processBookStage(ctx);
        });
      } else if (order?.productType === "WORKBOOK") {
        runMetrics = await processWorkbookStage(ctx);
      } else {
        runMetrics = await processBookStage(ctx);
      }
      const durationMs = Date.now() - startedAt;
      logStep({
        orderId,
        stepName,
        attempt,
        durationMs,
        outcome: willSkip ? "skip" : "success"
      });
      incCounter("worker_step_success", { step: stepName });
      observeTimer("worker_step_duration_ms", durationMs, { step: stepName });
      await safeOpsUpdate("setDone", () =>
        setOpsDone(orderId, stage === "print" ? "done" : stage === "text" ? "story" : "images")
      );
      await markStepRunDone(stepRunId, "DONE");
      return { ok: true };
    } catch (err: any) {
      if (err instanceof QueueSaturatedError) {
        await prisma.order.update({
          where: { id: orderId },
          data: { status: "QUEUED" }
        });
        logStage("image_queue_saturated", { orderId, stage });
        throw err;
      }
      if (err instanceof ProviderCircuitOpenError) {
        if (stage === "image" && env.IMAGE_CIRCUIT_PAUSE_SEC > 0) {
          await sleepMs(env.IMAGE_CIRCUIT_PAUSE_SEC * 1000);
        }
        await prisma.order.update({
          where: { id: orderId },
          data: { status: "QUEUED" }
        });
        logStage("provider_circuit_open", { orderId, stage });
        throw err;
      }
      const mapped = mapError(err);
      const errorCode = mapped.errorCode;
      const errorMessage = mapped.errorMessage;
      if (!mapped.recoverable) {
        job.discard();
      }
      const errorMessageUser =
        "La création a rencontré un souci. Réessayez dans quelques minutes.";
      const stepName = "text" === stage ? "story" : stage === "image" ? "images" : "pdf";
      await safeOpsUpdate("setError", () => setOpsError(orderId, err, stepName));
      logError({
        orderId,
        stepName,
        attempt,
        errorCode,
        classifiedType: errorCode,
        message: mapped.errorMessage,
        parentSafeMessage: errorMessageUser
      });
      incCounter("worker_step_fail", { step: stepName, code: errorCode });
      const provider =
        stage === "text"
          ? env.LLM_PROVIDER
          : stage === "image"
          ? env.IMAGE_PROVIDER
          : env.PDF_PROVIDER;
      const kind = stage === "text" ? "text" : stage === "image" ? "image" : "pdf";
      if (errorCode === "PROVIDER_TIMEOUT") {
        incCounter("provider_timeout", { provider });
      }
      if (errorCode === "IMG_PROVIDER_RATE_LIMIT" || /429|RATE_LIMIT/i.test(errorCode)) {
        incCounter("provider_429", { provider, kind });
        if (stage === "text") {
          incCounter("text_rate_limited");
        }
      }
      if (errorCode === "LLM_REFUSAL") {
        incCounter("llm_refusal", { provider });
      }
      logStage("job_failed", { orderId, stage, errorCode });
      await markStepRunDone(stepRunId, "ERROR");
      const timeoutRecovery = await attemptAutomaticTimeoutRetry({
        order,
        stage,
        errorCode,
        runId: run?.id ?? null,
        jobData: job.data,
        attempt
      });
      if (timeoutRecovery.requeued) {
        if (run?.id) {
          await prisma.generationRun.update({
            where: { id: run.id },
            data: {
              status: "QUEUED",
              errorCode: null,
              errorMessage: null
            }
          });
        }
        if (generationJobId) {
          await prisma.generationJob.update({
            where: { id: generationJobId },
            data: {
              status: "QUEUED",
              errorCode: null,
              errorMessageDev: null,
              errorMessageUser: null,
              finishedAt: null
            }
          });
        }
        logStage("job_timeout_requeued", {
          orderId,
          stage,
          attempt,
          runId: run?.id ?? null,
          jobId: timeoutRecovery.jobId ?? null
        });
        return { ok: false, error: "AUTO_REQUEUED_TIMEOUT" };
      }
      if (run?.id) {
        await prisma.generationRun.update({
          where: { id: run.id },
          data: {
            status: "ERROR",
            errorCode,
            errorMessage,
            metricsJson: { finishedAt: new Date().toISOString() } as Prisma.InputJsonValue
          }
        });
      }
      if (generationJobId) {
        await prisma.generationJob.update({
          where: { id: generationJobId },
          data: {
            status: "ERROR",
            errorCode,
            errorMessageDev: errorMessage,
            errorMessageUser,
            finishedAt: new Date()
          }
        });
      }
      await prisma.order.update({
        where: { id: orderId },
        data: {
          status: "ERROR",
          errorCode,
          errorMessage: env.NODE_ENV !== "production" ? errorMessage : null,
          finishedAt: new Date(),
          links: {
            ...(order && typeof order.links === "object"
              ? (order.links as Record<string, any>)
              : {}),
            stageFailedAt: new Date().toISOString(),
            stageFailed: stage
          } as Prisma.InputJsonValue
        }
      });
      console.log(JSON.stringify({ tag: "[ORDER]", orderId, status: "ERROR" }));
      console.error(
        JSON.stringify({
          event: "job_failed",
          orderId,
          jobId: job.id,
          error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
        })
      );
      throw err;
    }
};

const textWorker = new Worker(
  textGenerationQueue.name,
  processJob,
  buildTextWorkerOptions(textGenerationQueue.opts.connection)
);

const imageWorker = new Worker(imageGenerationQueue.name, processJob, {
  ...buildCommonWorkerOptions(imageGenerationQueue.opts.connection),
  concurrency: env.IMAGE_WORKER_CONCURRENCY,
  limiter: {
    max: env.IMAGE_RATE_LIMIT_MAX,
    duration: env.IMAGE_RATE_LIMIT_WINDOW_MS
  }
});

const printWorker = new Worker(printPrepQueue.name, processJob, {
  ...buildCommonWorkerOptions(printPrepQueue.opts.connection),
  concurrency: env.PRINT_WORKER_CONCURRENCY
});

export async function runWorkerOnce(data: JobData) {
  const fakeJob = {
    id: "smoke-job",
    data,
    discard: () => {}
  } as unknown as Job<JobData>;
  return processJob(fakeJob);
}

function createDefaultStorageProvider() {
  const localBase =
    env.STORAGE_PUBLIC_BASE_URL || env.APP_BASE_URL || `http://localhost:${env.PORT}`;
  const storageBase = env.STORAGE_PROVIDER === "s3" ? env.S3_PUBLIC_BASE_URL : localBase;
  return createStorageProvider({
    provider: env.STORAGE_PROVIDER,
    localDir: env.STORAGE_LOCAL_DIR,
    publicBaseUrl: storageBase ?? localBase,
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

const regenWorker = new Worker(regenQueue.name, processRegenJob, {
  ...buildCommonWorkerOptions(regenQueue.opts.connection),
  concurrency: 1
});

for (const worker of [textWorker, imageWorker, printWorker, regenWorker]) {
  worker.on("completed", (job) => {
    const jobData = job?.data as { orderId?: string };
    logStage("job_completed", { orderId: jobData.orderId, jobId: job.id, stage: resolveStage(job) });
  });
  worker.on("failed", (job, err) => {
    console.error(
      JSON.stringify({
        event: "job_failed",
        jobId: job?.id,
        error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
      })
    );
  });
}
