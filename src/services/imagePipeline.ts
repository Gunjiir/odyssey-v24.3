import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { prisma } from "../infra/prisma.js";
import { env } from "../infra/env.js";
import { createIdentityProvider, createSceneryProvider } from "../providers/image/imageProvider.js";
import type { ImageReferenceGroups } from "../providers/image/imageGenerator.js";
import { generateImagePrompt } from "./imagePromptGenerator.js";
import { generateImage } from "./imageProvider.js";
import { uploadImage } from "./imageStorage.js";
import { composeImagePromptWithMode, type ImageMode } from "../domain/prompts/image.modeBlocks.v1.js";
import { IMAGE_PROMPT_VERSION } from "../domain/prompts/image.master.v2.js";
import { pageDataSchema, type PageDataShape } from "../domain/generation/pageData.schema.js";
import { incCounter, observeTimer } from "../infra/observability.js";
import { withRetry } from "../utils/retry.js";
import { assertNoForbiddenTerms } from "../domain/safety/promptSanitizer.js";
import { buildVariationPack } from "../domain/variation/variationPack.js";
import { buildCameraPlan, type CameraFrame } from "../domain/variation/cameraPlan.js";
import type { AgeMode } from "../domain/variation/types.js";
import { OPS_TIMEOUTS } from "../domain/ops/timeouts.js";
import { STORY_IMAGE_PAGES_TOTAL } from "../config/imagePlan.js";
import {
  createImageDirectiveContextFromStory,
  getSpreadDirective,
  type CanonicalImageDirective,
  type ImagePromptSource
} from "../domain/generation/imageDirectives.js";
import {
  ensurePromptCoherence,
  resolveStoryVisualCoherence,
  type VisualCoherence
} from "../domain/generation/visualCoherence.js";

type PageData = {
  pageNumber: number;
  sceneIntent?: string | null;
  secondaryCharacters?: unknown;
  externalChallenge?: string | null;
  internalChallenge?: string | null;
  text?: string;
  imageDirective?: CanonicalImageDirective | null;
  imageDirectiveSource?: ImagePromptSource;
  [key: string]: unknown;
};

type GeneratedImage = { pageNumber: number; url: string; provider?: string };
type SpreadCheckpoint = {
  i: number;
  url: string;
  provider: string;
  doneAt: string;
  attempts: number;
  ms: number;
};

type ProviderSpreadUsage = {
  pageNumber: number;
  provider: string;
  type: "scenery";
  ms: number;
  attempts: number;
};

export type ImagePipelineProviderUsage = {
  identity: "replicate" | "disabled";
  scenery: string;
  used: Record<string, number>;
  spreads: ProviderSpreadUsage[];
};

export type GenerateImagesForOrderResult = {
  images: GeneratedImage[];
  providerUsage: ImagePipelineProviderUsage;
  identityPack: {
    status: "done" | "disabled";
    provider: "replicate" | "disabled";
    refs: string[];
    createdAt: string | null;
    hero_style_anchor_prompt?: string;
    hero_style_anchor_hash?: string;
  };
  spreadCheckpoints: SpreadCheckpoint[];
  expectedSpreads: number;
};

const prismaAny = prisma as any;
const PROMPT_VERSION = IMAGE_PROMPT_VERSION;
const PLACEHOLDER_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/P4pWlQAAAABJRU5ErkJggg==";
const IMAGE_RETRY_ATTEMPTS = 2;
const COST_GUARD_LIMIT_EUR = 3;
const COST_REPLICATE_IDENTITY_EUR = 0.35;
const DEFAULT_SCENERY_COST_EUR = 0.09;
const MAX_PARALLEL_SPREADS = Math.max(1, env.IMAGE_CONCURRENCY ?? 1);
const METADATA_UPDATE_MAX_RETRIES = 5;

function createPlaceholderPng(): Buffer {
  return Buffer.from(PLACEHOLDER_PNG_BASE64, "base64");
}

function createError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code?: string };
  err.code = code;
  return err;
}

function logPipelineTrace(orderId: string, event: string, info?: Record<string, unknown>) {
  console.log(JSON.stringify({ event, orderId, ...(info ?? {}) }));
}

function hashPromptText(prompt: string): string {
  return createHash("sha256").update(prompt).digest("hex");
}

function normalizeBooleanEnv(value: string | undefined): boolean | null {
  if (!value) return null;
  const raw = value.trim().toLowerCase();
  if (raw === "1" || raw === "true" || raw === "yes") return true;
  if (raw === "0" || raw === "false" || raw === "no") return false;
  return null;
}

function isImageGenerationSkipped(): boolean {
  return normalizeBooleanEnv(process.env.SKIP_IMAGE_GENERATION) === true;
}

function extractStatus(err: any): number | null {
  const direct =
    typeof err?.status === "number"
      ? err.status
      : typeof err?.statusCode === "number"
      ? err.statusCode
      : typeof err?.response?.status === "number"
      ? err.response.status
      : null;
  if (direct) return direct;
  const msg = String(err?.message ?? "");
  const match = msg.match(/\b(429|4\d\d|5\d\d)\b/);
  if (match) return Number(match[1]);
  return null;
}

function isRetryableImageProviderError(err: unknown): boolean {
  const source = err as Record<string, unknown>;
  const status = extractStatus(err);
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
  const message = String(source?.message ?? "").toLowerCase();
  if (message.includes("timeout") || message.includes("network")) return true;
  return false;
}

function normalizePages(storyJSON: any): PageData[] {
  const pages = Array.isArray(storyJSON?.pages) ? storyJSON.pages : [];
  const summaries = Array.isArray(storyJSON?.page_summaries) ? storyJSON.page_summaries : [];
  const directiveContext = createImageDirectiveContextFromStory(storyJSON ?? {});
  const summaryMap = new Map<number, Record<string, unknown>>();
  for (const summary of summaries as any[]) {
    const num = Number(summary?.page);
    if (Number.isFinite(num)) {
      summaryMap.set(num, summary as Record<string, unknown>);
    }
  }
  if (!pages.length && summaries.length) {
    return (summaries as any[]).map((summary, idx) => {
      const pageNumber = Number(summary?.page ?? idx + 1);
      const resolvedDirective =
        pageNumber >= 1 && pageNumber <= STORY_IMAGE_PAGES_TOTAL
          ? getSpreadDirective({
              story: storyJSON ?? {},
              spreadIndex: pageNumber,
              context: directiveContext
            })
          : null;
      return {
        pageNumber,
        sceneIntent:
          resolvedDirective?.source === "directive"
            ? `${resolvedDirective.directive.setting}; ${resolvedDirective.directive.subject}`
            : (summary as any)?.beat_tag ?? null,
        externalChallenge:
          resolvedDirective?.source === "directive"
            ? `${resolvedDirective.directive.visible_action}. Must include: ${
                resolvedDirective.directive.required_props.join(", ") || "story continuity only"
              }.`
            : null,
        internalChallenge:
          resolvedDirective?.source === "directive"
            ? `Visible emotion: ${resolvedDirective.directive.visible_emotion}. Composition: ${resolvedDirective.directive.composition}. Lighting: ${resolvedDirective.directive.lighting}. Palette: ${resolvedDirective.directive.palette_words.join(", ")}. Avoid: ${resolvedDirective.directive.avoid.join(", ")}.`
            : null,
        secondaryCharacters:
          resolvedDirective?.source === "directive" ? resolvedDirective.directive.required_props : null,
        imageDirective: resolvedDirective?.source === "directive" ? resolvedDirective.directive : null,
        imageDirectiveSource: resolvedDirective?.source ?? "legacy_reconstruction"
      };
    }) as PageData[];
  }
  return (pages as any[]).map((page: any, idx: number) => {
    const pageNumber = Number(page?.pageNumber ?? page?.page ?? idx + 1);
    const summary = summaryMap.get(pageNumber) ?? {};
    const resolvedDirective =
      pageNumber >= 1 && pageNumber <= STORY_IMAGE_PAGES_TOTAL
        ? getSpreadDirective({
            story: storyJSON ?? {},
            spreadIndex: pageNumber,
            context: directiveContext
          })
        : null;
    if (resolvedDirective?.source === "directive") {
      return {
        ...(summary as Record<string, unknown>),
        ...(page as Record<string, unknown>),
        pageNumber,
        sceneIntent: `${resolvedDirective.directive.setting}; ${resolvedDirective.directive.subject}`,
        externalChallenge: `${resolvedDirective.directive.visible_action}. Must include: ${
          resolvedDirective.directive.required_props.join(", ") || "story continuity only"
        }.`,
        internalChallenge: `Visible emotion: ${resolvedDirective.directive.visible_emotion}. Composition: ${resolvedDirective.directive.composition}. Lighting: ${resolvedDirective.directive.lighting}. Palette: ${resolvedDirective.directive.palette_words.join(", ")}. Avoid: ${resolvedDirective.directive.avoid.join(", ")}.`,
        secondaryCharacters: resolvedDirective.directive.required_props,
        imageDirective: resolvedDirective.directive,
        imageDirectiveSource: resolvedDirective.source
      } as PageData;
    }
    return {
      ...(summary as Record<string, unknown>),
      ...(page as Record<string, unknown>),
      pageNumber,
      imageDirective: null,
      imageDirectiveSource: "legacy_reconstruction"
    } as PageData;
  });
}

function normalizeString(value: unknown): string | null {
  if (typeof value === "string") return value.trim();
  if (value === null || value === undefined) return null;
  return String(value).trim();
}

function normalizeStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const items = value
    .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
    .filter(Boolean);
  return items.length ? items : [];
}

function buildDirectiveSemanticBlock(page: PageData): string {
  if (!page.imageDirective) return "";
  const continuity = [
    page.imageDirective.continuity.hero_markers
      ? `Hero markers: ${page.imageDirective.continuity.hero_markers}.`
      : "",
    page.imageDirective.continuity.recurring_object
      ? `Recurring object: ${page.imageDirective.continuity.recurring_object}.`
      : ""
  ]
    .filter(Boolean)
    .join(" ");
  return [
    "CANONICAL SPREAD DIRECTIVE:",
    `- Subject and setting: ${page.imageDirective.subject}; ${page.imageDirective.setting}.`,
    `- Visible action: ${page.imageDirective.visible_action}.`,
    `- Visible emotion: ${page.imageDirective.visible_emotion}.`,
    page.imageDirective.required_props.length
      ? `- Must include props: ${page.imageDirective.required_props.join(", ")}.`
      : "",
    continuity ? `- Continuity: ${continuity}` : "",
    `- Composition: ${page.imageDirective.composition}.`,
    `- Lighting: ${page.imageDirective.lighting}.`,
    page.imageDirective.avoid.length
      ? `- Avoid tokens: ${page.imageDirective.avoid.join(", ")}.`
      : ""
  ]
    .filter(Boolean)
    .join("\n");
}

function toPageData(raw: Record<string, unknown>, pageNumber: number): PageDataShape {
  const sceneIntent =
    normalizeString(raw.sceneIntent) ??
    normalizeString(raw.scene_intent) ??
    normalizeString(raw.scene_intent_fr) ??
    normalizeString(raw.scene) ??
    normalizeString(raw.intent) ??
    normalizeString(raw.emotion) ??
    normalizeString(raw.beat_tag) ??
    "curiosité";

  const externalChallenge =
    normalizeString(raw.externalChallenge) ??
    normalizeString(raw.external_challenge) ??
    normalizeString(raw.challengeExternal) ??
    normalizeString(raw.challenge_externe) ??
    normalizeString(raw.defi_externe) ??
    undefined;

  const internalChallenge =
    normalizeString(raw.internalChallenge) ??
    normalizeString(raw.internal_challenge) ??
    normalizeString(raw.challengeInternal) ??
    normalizeString(raw.challenge_interne) ??
    normalizeString(raw.defi_interne) ??
    undefined;

  const secondaryCharacters =
    normalizeStringArray(raw.secondaryCharacters) ??
    normalizeStringArray(raw.secondary_characters) ??
    normalizeStringArray(raw.secondaryCharactersNames) ??
    normalizeStringArray(raw.secondary) ??
    normalizeStringArray(raw.personnages_secondaires) ??
    [];

  const candidate = {
    sceneIntent,
    externalChallenge,
    internalChallenge,
    secondaryCharacters
  };

  const parsed = pageDataSchema.safeParse(candidate);
  if (!parsed.success) {
    const issues = parsed.error.issues;
    const missingScene = issues.some((issue) => issue.path?.[0] === "sceneIntent");
    if (missingScene) {
      console.warn(
        JSON.stringify({
          event: "pageData missing field",
          pageNumber
        })
      );
    }
    return {
      sceneIntent: "curiosité",
      externalChallenge,
      internalChallenge,
      secondaryCharacters: secondaryCharacters ?? []
    };
  }
  return parsed.data;
}

function extractStoryTotals(storyJSON: any, fallback: number) {
  const pageCount = Array.isArray(storyJSON?.pages) ? storyJSON.pages.length : null;
  if (typeof pageCount === "number" && pageCount > 0) return pageCount;
  const total = Number(storyJSON?.book?.total_pages ?? fallback);
  return Number.isFinite(total) && total > 0 ? total : fallback;
}

function resolveAgeMode(storyJSON: any): AgeMode {
  const raw = String(storyJSON?.age_mode ?? storyJSON?.ageMode ?? "").toUpperCase();
  if (raw === "COCON" || raw === "ACTION" || raw === "HEROIQUE") return raw;
  return "COCON";
}

function adjustCameraForMode(camera: CameraFrame | null, mode: ImageMode): CameraFrame | null {
  if (!camera) return null;
  if (mode === "SCENERY" && camera === "close") return "medium";
  return camera;
}

async function saveImageRecord(params: {
  orderId: string;
  pageNumber: number;
  imageUrl: string;
  mode: string;
  status: "DONE" | "FAILED";
}) {
  try {
    await prismaAny.image.create({
      data: {
        orderId: params.orderId,
        pageNumber: params.pageNumber,
        imageUrl: params.imageUrl,
        promptVersion: PROMPT_VERSION,
        mode: params.mode,
        status: params.status
      }
    });
  } catch (err: any) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return;
    }
    throw err;
  }
}

function estimateSceneryCostEur(provider: string): number {
  if (env.ODYSSEY_SIM_MODE || env.AI_SIM_MODE) return 0;
  if (provider === "mock") return 0;
  if (provider === "openai_image") return DEFAULT_SCENERY_COST_EUR;
  if (provider === "replicate" || provider === "sdxl-ip-adapter") return 0.14;
  return DEFAULT_SCENERY_COST_EUR;
}

function canonicalImageProvider(provider: string): string {
  if (provider === "sdxl-ip-adapter") return "replicate";
  return provider;
}

function estimateIdentityCostEur(provider: string): number {
  if (env.ODYSSEY_SIM_MODE || env.AI_SIM_MODE) return 0;
  if (canonicalImageProvider(provider) === "replicate") return COST_REPLICATE_IDENTITY_EUR;
  return 0;
}

function trackProviderCall(
  usage: ImagePipelineProviderUsage,
  provider: string,
  role: "identity" | "scenery"
) {
  const safeProvider = canonicalImageProvider(provider || "unknown");
  const key = `${safeProvider.replace(/[^a-zA-Z0-9_]/g, "_")}Calls`;
  usage.used[key] = (usage.used[key] ?? 0) + 1;
  if (safeProvider === "openai_image") {
    usage.used.openaiImageCalls = (usage.used.openaiImageCalls ?? 0) + 1;
  }
  if (role === "identity" && safeProvider === "replicate") {
    usage.used.replicateIdentityCalls = (usage.used.replicateIdentityCalls ?? 0) + 1;
  }
}

function assertPipelineTimeouts(startedAtMs: number) {
  const elapsed = Date.now() - startedAtMs;
  const capMs = Math.min(OPS_TIMEOUTS.OPS_MAX_ORDER_DURATION_MS, OPS_TIMEOUTS.IMAGES_TOTAL_TIMEOUT_MS);
  if (elapsed > capMs) {
    throw createError("FAILED_TIMEOUT", "IMAGE_PIPELINE_TIMEOUT: V2 cap exceeded");
  }
}

function assertBudgetGuard(estimatedCostEur: number, context: string) {
  if (estimatedCostEur > COST_GUARD_LIMIT_EUR) {
    throw createError(
      "FAIL_COST_GUARD",
      `FAIL_COST_GUARD: projected image cost exceeds ${COST_GUARD_LIMIT_EUR} EUR (${estimatedCostEur.toFixed(2)} EUR) at ${context}`
    );
  }
}

function normalizedUniqueUrls(values: string[] | undefined): string[] {
  const output: string[] = [];
  const seen = new Set<string>();
  for (const value of values ?? []) {
    const next = String(value ?? "").trim();
    if (!next || seen.has(next)) continue;
    seen.add(next);
    output.push(next);
  }
  return output;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function toSpreadStorageKey(orderId: string, pageNumber: number): string {
  return `orders/${orderId}/spreads/${String(Math.max(0, Math.trunc(pageNumber))).padStart(2, "0")}.png`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function updateOrderMetadataWithRetry(
  orderId: string,
  mutate: (metadata: Record<string, unknown>) => Record<string, unknown>
) {
  for (let attempt = 0; attempt < METADATA_UPDATE_MAX_RETRIES; attempt += 1) {
    const row = await prismaAny.order.findUnique({
      where: { id: orderId },
      select: { metadata: true, updatedAt: true }
    });
    if (!row) return;
    const nextMetadata = mutate(asRecord(row.metadata));
    const updated = await prismaAny.order.updateMany({
      where: { id: orderId, updatedAt: row.updatedAt },
      data: { metadata: nextMetadata as Prisma.InputJsonValue }
    });
    if (updated.count === 1) return;
    await sleep(20 * (attempt + 1));
  }
  throw createError("FAILED_CONFIG", "Unable to checkpoint order metadata after retries");
}

function withIdentityPack(metadata: Record<string, unknown>, identityPack: {
  status: "done" | "disabled";
  provider: "replicate" | "disabled";
  refs: string[];
  createdAt: string | null;
  hero_style_anchor_prompt?: string;
  hero_style_anchor_hash?: string;
}): Record<string, unknown> {
  const assets = asRecord(metadata.assets);
  return {
    ...metadata,
    assets: {
      ...assets,
      identityPack
    }
  };
}

function withIdentityOps(
  metadata: Record<string, unknown>,
  params: {
    identityRequired: boolean;
    provider: "replicate" | "disabled";
    incrementCalls: boolean;
  }
): Record<string, unknown> {
  const ops = asRecord(metadata.ops);
  const currentCallsRaw = Number(ops.identityCalls);
  const currentCalls = Number.isFinite(currentCallsRaw) ? Math.max(0, Math.trunc(currentCallsRaw)) : 0;
  const nowIso = new Date().toISOString();
  const progress = asRecord(ops.progress);
  return {
    ...metadata,
    ops: {
      ...ops,
      lastProgressAt: nowIso,
      currentStep: "images",
      identityRequired: params.identityRequired,
      identityProvider: params.provider,
      identityCalls: params.incrementCalls ? currentCalls + 1 : currentCalls,
      progress: {
        ...progress,
        message: params.identityRequired ? "identity_pack_ready" : "identity_not_required"
      }
    }
  };
}

function extractExistingIdentityPack(metadata: Record<string, unknown>): {
  status: "done" | "disabled";
  provider: "replicate" | "disabled";
  refs: string[];
  createdAt: string | null;
  hero_style_anchor_prompt?: string;
  hero_style_anchor_hash?: string;
} | null {
  const assets = asRecord(metadata.assets);
  const pack = asRecord(assets.identityPack);
  const status = pack.status === "done" ? "done" : pack.status === "disabled" ? "disabled" : null;
  const provider =
    pack.provider === "replicate" ? "replicate" : pack.provider === "disabled" ? "disabled" : null;
  if (!status || !provider) return null;
  const refs = normalizedUniqueUrls(Array.isArray(pack.refs) ? (pack.refs as string[]) : []);
  const createdAt = typeof pack.createdAt === "string" ? pack.createdAt : null;
  const hero_style_anchor_prompt =
    typeof pack.hero_style_anchor_prompt === "string" ? pack.hero_style_anchor_prompt : undefined;
  const hero_style_anchor_hash =
    typeof pack.hero_style_anchor_hash === "string" ? pack.hero_style_anchor_hash : undefined;
  return {
    status,
    provider,
    refs,
    createdAt,
    ...(hero_style_anchor_prompt ? { hero_style_anchor_prompt } : {}),
    ...(hero_style_anchor_hash ? { hero_style_anchor_hash } : {})
  };
}

function withSpreadCheckpoint(
  metadata: Record<string, unknown>,
  params: {
    expectedSpreads: number;
    checkpoint: SpreadCheckpoint;
  }
): Record<string, unknown> {
  const ops = asRecord(metadata.ops);
  const steps = asRecord(ops.steps);
  const spreads = asRecord(steps.spreads);
  const currentDone = Array.isArray(spreads.doneIndexes) ? spreads.doneIndexes : [];
  const currentItems = Array.isArray(spreads.items) ? spreads.items : [];
  const doneSet = new Set<number>();
  for (const item of currentDone) {
    const num = Number(item);
    if (Number.isFinite(num)) doneSet.add(Math.max(0, Math.trunc(num)));
  }
  doneSet.add(params.checkpoint.i);

  const nextItems = currentItems
    .map((entry) => asRecord(entry))
    .filter((entry) => Number(entry.i) !== params.checkpoint.i)
    .map((entry) => ({
      i: Math.max(0, Math.trunc(Number(entry.i))),
      url: String(entry.url ?? ""),
      provider: typeof entry.provider === "string" ? entry.provider : undefined,
      doneAt: typeof entry.doneAt === "string" ? entry.doneAt : undefined,
      attempts: Number.isFinite(Number(entry.attempts)) ? Math.max(1, Math.trunc(Number(entry.attempts))) : undefined,
      ms: Number.isFinite(Number(entry.ms)) ? Math.max(0, Math.trunc(Number(entry.ms))) : undefined
    }))
    .filter((entry) => entry.url);
  nextItems.push({
    i: params.checkpoint.i,
    url: params.checkpoint.url,
    provider: params.checkpoint.provider,
    doneAt: params.checkpoint.doneAt,
    attempts: params.checkpoint.attempts,
    ms: params.checkpoint.ms
  });
  nextItems.sort((a, b) => a.i - b.i);

  const doneIndexes = Array.from(doneSet.values()).sort((a, b) => a - b);
  const status = doneIndexes.length >= params.expectedSpreads ? "done" : "running";
  const nowIso = new Date().toISOString();
  const progress = asRecord(ops.progress);

  return {
    ...metadata,
    ops: {
      ...ops,
      lastProgressAt: nowIso,
      currentStep: "images",
      progress: {
        ...progress,
        spreadsDone: doneIndexes.length,
        totalSpreads: params.expectedSpreads,
        message: status === "done" ? "images_generated_v2" : "images_running_v2"
      },
      steps: {
        ...steps,
        spreads: {
          status,
          doneIndexes,
          items: nextItems
        }
      }
    }
  };
}

async function buildComposedPrompt(params: {
  page: PageData;
  pageIndex: number;
  mode: ImageMode;
  visualCoherence: VisualCoherence;
  styleToken: string;
  universe: string;
  season?: string;
  childAvatarRef: string;
  variationPack: ReturnType<typeof buildVariationPack> | null;
  cameraPlan: CameraFrame[] | null;
}): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const pageData = toPageData(params.page as Record<string, unknown>, params.page.pageNumber);
      const basePrompt = await generateImagePrompt({
        pageData: {
          ...params.page,
          ...pageData
        },
        styleToken: params.styleToken,
        universe: params.universe,
        season: params.season,
        childAvatarRef: params.childAvatarRef
      });
      const variationLines: string[] = [];
      if (params.variationPack) {
        const setPiece = params.variationPack.setPiecesByPage[params.pageIndex];
        if (setPiece?.text) {
          variationLines.push(`Set piece: ${setPiece.text}`);
          if (Array.isArray(setPiece.visualHints) && setPiece.visualHints.length) {
            variationLines.push(`Visual hints: ${setPiece.visualHints.join(", ")}.`);
          }
        }
        const camera = adjustCameraForMode(params.cameraPlan?.[params.pageIndex] ?? null, params.mode);
        if (camera) {
          variationLines.push(`Camera: ${camera}.`);
        }
      }
      const enrichedPrompt = variationLines.length ? `${basePrompt} ${variationLines.join(" ")}` : basePrompt;
      const modePrompt = composeImagePromptWithMode(enrichedPrompt, params.mode);
      const prompt = ensurePromptCoherence({
        promptBody: [buildDirectiveSemanticBlock(params.page), modePrompt].filter(Boolean).join("\n\n"),
        visualCoherence: params.visualCoherence,
        beatTag: normalizeString((params.page as Record<string, unknown>).beat_tag),
        requireHeroConsistency: params.mode !== "IDENTITY",
        requireDirective: Boolean(params.page.imageDirective)
      });
      assertNoForbiddenTerms("image.prompt", prompt);
      return prompt;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error("INTERNAL_PROMPT_BUILD_BUG");
}

async function buildIdentityPack(params: {
  orderId: string;
  sourcePage: PageData;
  visualCoherence: VisualCoherence;
  styleToken: string;
  universe: string;
  season?: string;
  childAvatarRef: string;
  variationPack: ReturnType<typeof buildVariationPack> | null;
  cameraPlan: CameraFrame[] | null;
  childPhotoUrls: string[];
  parentPhotoUrls: string[];
  providerUsage: ImagePipelineProviderUsage;
  estimatedCostEur: { value: number };
  sceneryProjectedCostEur: number;
  pipelineStartedAtMs: number;
  existingIdentityPack: {
    status: "done" | "disabled";
    provider: "replicate" | "disabled";
    refs: string[];
    createdAt: string | null;
  } | null;
}): Promise<{
  references: ImageReferenceGroups;
  refs: string[];
  createdAt: string | null;
  provider: "replicate" | "disabled";
  reused: boolean;
  callsIncrement: number;
  heroStyleAnchorPrompt?: string;
  heroStyleAnchorHash?: string;
}> {
  const identityInputRefs = normalizedUniqueUrls([
    ...params.childPhotoUrls,
    ...params.parentPhotoUrls
  ]);
  if (!identityInputRefs.length) {
    return {
      references: {},
      refs: [],
      createdAt: null,
      provider: "disabled",
      reused: false,
      callsIncrement: 0
    };
  }

  if (normalizeBooleanEnv(process.env.IMAGE_IDENTITY_REPLICATE_ENABLED) !== true) {
    throw createError(
      "FAILED_CONFIG",
      "IMAGE_IDENTITY_REPLICATE_ENABLED=true is required when identity photos are provided"
    );
  }
  if (!env.REPLICATE_API_TOKEN || !env.REPLICATE_API_TOKEN.trim()) {
    throw createError("FAILED_CONFIG", "REPLICATE_API_TOKEN missing (identity provider cannot run)");
  }

  const canReuseIdentityPack =
    params.existingIdentityPack?.status === "done" &&
    params.existingIdentityPack?.provider === "replicate" &&
    Array.isArray(params.existingIdentityPack.refs) &&
    params.existingIdentityPack.refs.length > 0;
  if (canReuseIdentityPack) {
    const reusableIdentityPack = params.existingIdentityPack as {
      status: "done" | "disabled";
      provider: "replicate" | "disabled";
      refs: string[];
      createdAt: string | null;
      hero_style_anchor_prompt?: string;
      hero_style_anchor_hash?: string;
    };
    const identityImageUrl = reusableIdentityPack.refs[0];
    const childFaceUrls = normalizedUniqueUrls([identityImageUrl, ...params.childPhotoUrls]);
    const parentFaceUrls = normalizedUniqueUrls(params.parentPhotoUrls);
    logPipelineTrace(params.orderId, "REPLICATE_IDENTITY_REUSED", {
      refsCount: reusableIdentityPack.refs.length
    });
    return {
      references: {
        childFaceUrls,
        ...(parentFaceUrls.length ? { parentFaceUrls } : {})
      },
      refs: reusableIdentityPack.refs,
      createdAt: reusableIdentityPack.createdAt,
      provider: "replicate",
      reused: true,
      callsIncrement: 0,
      ...(reusableIdentityPack.hero_style_anchor_prompt
        ? { heroStyleAnchorPrompt: reusableIdentityPack.hero_style_anchor_prompt }
        : {}),
      ...(reusableIdentityPack.hero_style_anchor_hash
        ? { heroStyleAnchorHash: reusableIdentityPack.hero_style_anchor_hash }
        : {})
    };
  }

  const identityProvider = createIdentityProvider();
  if (canonicalImageProvider(identityProvider.name) !== "replicate") {
    throw createError(
      "FAILED_CONFIG",
      `V2 identity pack requires Replicate, got ${identityProvider.name}`
    );
  }

  const prompt = await buildComposedPrompt({
    page: params.sourcePage,
    pageIndex: Math.max(0, params.sourcePage.pageNumber - 1),
    mode: "IDENTITY",
    visualCoherence: params.visualCoherence,
    styleToken: params.styleToken,
    universe: params.universe,
    season: params.season,
    childAvatarRef: params.childAvatarRef,
    variationPack: params.variationPack,
    cameraPlan: params.cameraPlan
  });
  const promptHash = hashPromptText(prompt);
  logPipelineTrace(params.orderId, "IDENTITY_PROMPT_HASH", { hash: promptHash });

  let attempts = 0;
  const identityCostPerCall = estimateIdentityCostEur(identityProvider.name);
  const identitySeed = params.visualCoherence.seed_base;
  let identityResult: Awaited<ReturnType<typeof identityProvider.generate>>;
  try {
    identityResult = await withRetry(
      async () => {
        assertPipelineTimeouts(params.pipelineStartedAtMs);
        attempts += 1;
        params.estimatedCostEur.value += identityCostPerCall;
        assertBudgetGuard(
          params.estimatedCostEur.value + params.sceneryProjectedCostEur,
          "identity_pack"
        );
        logPipelineTrace(params.orderId, "REPLICATE_IDENTITY_CALL");
        logPipelineTrace(params.orderId, "IMAGE_SEED_USED", {
          spread: params.sourcePage.pageNumber,
          kind: "identity",
          provider: identityProvider.name,
          seed: identitySeed
        });
        return identityProvider.generate({
          prompt,
          width: 1024,
          height: 1024,
          pageIndex: Math.max(0, params.sourcePage.pageNumber - 1),
          orderId: params.orderId,
          seed: identitySeed,
          referenceStrength: env.IMAGE_REFERENCE_STRENGTH,
          references: {
            childFaceUrls: params.childPhotoUrls,
            parentFaceUrls: params.parentPhotoUrls
          }
        });
      },
      {
        attempts: IMAGE_RETRY_ATTEMPTS,
        delayMs: 500,
        backoff: 2,
        timeoutMs: OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
        retryOn: isRetryableImageProviderError
      }
    );
  } catch (err: any) {
    throw createError(
      "FAILED_CONFIG",
      `Replicate identity step failed: ${String(err?.message ?? err)}`
    );
  }

  logPipelineTrace(params.orderId, "REPLICATE_IDENTITY_DONE", {
    refsCount: identityInputRefs.length + 1
  });
  trackProviderCall(params.providerUsage, identityResult.provider ?? identityProvider.name, "identity");

  const childFaceUrls = normalizedUniqueUrls([identityResult.imageUrl, ...params.childPhotoUrls]);
  const parentFaceUrls = normalizedUniqueUrls(params.parentPhotoUrls);
  const refs = normalizedUniqueUrls([identityResult.imageUrl, ...identityInputRefs]);
  const createdAt = new Date().toISOString();

  console.log(
    JSON.stringify({
      event: "identity_pack_built",
      orderId: params.orderId,
      provider: identityResult.provider ?? identityProvider.name,
      attempts,
      refs: refs.length
    })
  );

  return {
    references: {
      childFaceUrls,
      ...(parentFaceUrls.length ? { parentFaceUrls } : {})
    },
    refs,
    createdAt,
    provider: "replicate",
    reused: false,
    callsIncrement: 1,
    heroStyleAnchorPrompt: prompt,
    heroStyleAnchorHash: promptHash
  };
}

export async function generateImagesForOrder(params: {
  orderId: string;
  storyJSON: any;
  styleToken: string;
  universe: string;
  season?: string;
  childAvatarRef: string;
  variationSeed?: string | null;
  variationBump?: number | null;
  childPhotoUrls?: string[];
  parentPhotoUrls?: string[];
}): Promise<GenerateImagesForOrderResult> {
  const pipelineStartedAtMs = Date.now();
  const allowExplicitFallback = normalizeBooleanEnv(process.env.IMAGE_PIPELINE_V2_ALLOW_FALLBACK) === true;
  const pages = normalizePages(params.storyJSON).slice(0, STORY_IMAGE_PAGES_TOTAL);
  const visualCoherence = resolveStoryVisualCoherence({
    orderId: params.orderId,
    story: params.storyJSON
  });
  const expectedSpreads = pages.length;
  const totalPages = extractStoryTotals(params.storyJSON, pages.length);
  if (!pages.length) {
    return {
      images: [],
      providerUsage: {
        identity: "disabled",
        scenery: createSceneryProvider().name,
        used: { replicateIdentityCalls: 0, openaiImageCalls: 0, estimatedCostEur: 0 },
        spreads: []
      },
      identityPack: { status: "disabled", provider: "disabled", refs: [], createdAt: null },
      spreadCheckpoints: [],
      expectedSpreads: 0
    };
  }

  const ageMode = resolveAgeMode(params.storyJSON);
  const variationSeed =
    typeof params.variationSeed === "string" && params.variationSeed.trim().length
      ? params.variationSeed.trim()
      : null;
  const variationBump =
    typeof params.variationBump === "number" && Number.isFinite(params.variationBump)
      ? Math.max(0, Math.trunc(params.variationBump))
      : 0;
  const variationPack = variationSeed
    ? buildVariationPack({
        seed: variationSeed,
        bump: variationBump,
        totalPages,
        ageMode,
        universeId: params.universe,
        seasonId: params.season ?? null
      })
    : null;
  const cameraPlan = variationPack ? buildCameraPlan(variationPack.seedUsed, totalPages) : null;

  const existing = await prismaAny.image.findMany({
    where: { orderId: params.orderId }
  });
  const orderRow = await prismaAny.order.findUnique({
    where: { id: params.orderId },
    select: { metadata: true }
  });
  const existingIdentityPack = extractExistingIdentityPack(asRecord(orderRow?.metadata));
  const existingSet = new Set(
    existing.filter((item: any) => item.status === "DONE").map((item: any) => item.pageNumber)
  );

  const targets = pages.filter((page) => !existingSet.has(page.pageNumber));
  const total = pages.length;
  let completed = existingSet.size;

  const sceneryProvider = createSceneryProvider();
  console.log("SCENERY_PROVIDER=", sceneryProvider.name, "order=", params.orderId);

  const childPhotoUrls = normalizedUniqueUrls(params.childPhotoUrls);
  const parentPhotoUrls = normalizedUniqueUrls(params.parentPhotoUrls);
  const identityRequired = childPhotoUrls.length > 0 || parentPhotoUrls.length > 0;
  const providerUsage: ImagePipelineProviderUsage = {
    identity: identityRequired ? "replicate" : "disabled",
    scenery: sceneryProvider.name,
    used: {
      replicateIdentityCalls: 0,
      openaiImageCalls: 0,
      estimatedCostEur: 0
    },
    spreads: []
  };
  logPipelineTrace(params.orderId, "SCENERY_START", {
    expectedSpreads,
    identityRequired
  });

  const estimatedCostEur = { value: 0 };
  const sceneryCostPerCall = estimateSceneryCostEur(sceneryProvider.name);
  const projectedSceneryCostEur = targets.length * sceneryCostPerCall;
  const projectedIdentityCostEur = identityRequired ? estimateIdentityCostEur("replicate") : 0;
  assertBudgetGuard(projectedIdentityCostEur + projectedSceneryCostEur, "initial_projection");

  const results: GeneratedImage[] = existing
    .filter((item: any) => item.status === "DONE")
    .map((item: any) => ({ pageNumber: item.pageNumber, url: item.imageUrl, provider: undefined }));

  const existingDoneCheckpoints = existing
    .filter((item: any) => item.status === "DONE" && typeof item?.imageUrl === "string")
    .map((item: any) => ({
      i: Math.max(0, Math.trunc(Number(item.pageNumber))),
      url: String(item.imageUrl),
      provider: typeof item.provider === "string" ? item.provider : "checkpoint",
      doneAt: new Date().toISOString(),
      attempts: 1,
      ms: 0
    }))
    .filter((item: any) => item.i > 0 && item.i <= expectedSpreads);
  if (existingDoneCheckpoints.length > 0) {
    await updateOrderMetadataWithRetry(params.orderId, (metadata) => {
      let next = metadata;
      for (const checkpoint of existingDoneCheckpoints) {
        next = withSpreadCheckpoint(next, { expectedSpreads, checkpoint });
      }
      return next;
    });
  }

  if (isImageGenerationSkipped()) {
    logPipelineTrace(params.orderId, "SCENERY_SKIP_PLACEHOLDERS", {
      expectedSpreads,
      remaining: targets.length
    });
    providerUsage.identity = "disabled";
    providerUsage.scenery = "placeholder";
    const spreadCheckpoints: SpreadCheckpoint[] = [...existingDoneCheckpoints];
    for (const page of targets) {
      const startedAt = Date.now();
      const placeholderBuffer = createPlaceholderPng();
      const stored = await uploadImage({
        orderId: params.orderId,
        pageNumber: page.pageNumber,
        buffer: placeholderBuffer,
        storageKey: toSpreadStorageKey(params.orderId, page.pageNumber)
      });
      await saveImageRecord({
        orderId: params.orderId,
        pageNumber: page.pageNumber,
        imageUrl: stored.url,
        mode: "SCENERY",
        status: "DONE"
      });
      const durationMs = Date.now() - startedAt;
      providerUsage.spreads.push({
        pageNumber: page.pageNumber,
        provider: "placeholder",
        type: "scenery",
        ms: durationMs,
        attempts: 1
      });
      const checkpoint: SpreadCheckpoint = {
        i: page.pageNumber,
        url: stored.url,
        provider: "placeholder",
        doneAt: new Date().toISOString(),
        attempts: 1,
        ms: durationMs
      };
      spreadCheckpoints.push(checkpoint);
      await updateOrderMetadataWithRetry(params.orderId, (metadata) =>
        withSpreadCheckpoint(metadata, {
          expectedSpreads,
          checkpoint
        })
      );
      results.push({ pageNumber: page.pageNumber, url: stored.url, provider: "placeholder" });
      logPipelineTrace(params.orderId, "SPREAD_DONE", {
        i: page.pageNumber,
        provider: "placeholder",
        status: "skip_image_generation"
      });
      completed += 1;
      console.info(
        JSON.stringify({
          tag: "[IMAGE_PIPELINE]",
          pipeline: "V2",
          orderId: params.orderId,
          completed,
          total
        })
      );
    }
    const identityPackMetadata = {
      status: "disabled" as const,
      provider: "disabled" as const,
      refs: [],
      createdAt: null
    };
    await updateOrderMetadataWithRetry(params.orderId, (metadata) =>
      withIdentityOps(withIdentityPack(metadata, identityPackMetadata), {
        identityRequired: false,
        provider: "disabled",
        incrementCalls: false
      })
    );
    providerUsage.spreads.sort((a, b) => a.pageNumber - b.pageNumber);
    providerUsage.used.estimatedCostEur = 0;
    logPipelineTrace(params.orderId, "SCENERY_DONE", {
      spreadsDone: spreadCheckpoints.length,
      expectedSpreads
    });
    return {
      images: results.sort((a, b) => a.pageNumber - b.pageNumber),
      providerUsage,
      identityPack: identityPackMetadata,
      spreadCheckpoints: spreadCheckpoints.sort((a, b) => a.i - b.i),
      expectedSpreads
    };
  }

  const identityPackResult = await buildIdentityPack({
    orderId: params.orderId,
    sourcePage: targets[0] ?? pages[0],
    visualCoherence,
    styleToken: params.styleToken,
    universe: params.universe,
    season: params.season,
    childAvatarRef: params.childAvatarRef,
    variationPack,
    cameraPlan,
    childPhotoUrls,
    parentPhotoUrls,
    providerUsage,
    estimatedCostEur,
    sceneryProjectedCostEur: projectedSceneryCostEur,
    pipelineStartedAtMs,
    existingIdentityPack
  });
  const identityReferences = identityPackResult.references;
  const identityPackMetadata = identityRequired
    ? {
        status: "done" as const,
        provider: "replicate" as const,
        refs: identityPackResult.refs,
        createdAt: identityPackResult.createdAt,
        ...(identityPackResult.heroStyleAnchorPrompt
          ? { hero_style_anchor_prompt: identityPackResult.heroStyleAnchorPrompt }
          : {}),
        ...(identityPackResult.heroStyleAnchorHash
          ? { hero_style_anchor_hash: identityPackResult.heroStyleAnchorHash }
          : {})
      }
    : { status: "disabled" as const, provider: "disabled" as const, refs: [], createdAt: null };

  await updateOrderMetadataWithRetry(params.orderId, (metadata) =>
    withIdentityOps(withIdentityPack(metadata, identityPackMetadata), {
      identityRequired,
      provider: identityPackMetadata.provider,
      incrementCalls: identityPackResult.callsIncrement > 0
    })
  );

  if (
    identityRequired &&
    !identityPackResult.reused &&
    (providerUsage.used.replicateIdentityCalls ?? 0) === 0
  ) {
    throw createError(
      "FAILED_CONFIG",
      "Replicate identity pack required but no Replicate identity call was made in V2"
    );
  }

  const running = new Set<Promise<void>>();
  let fatalError: Error | null = null;
  const spreadCheckpoints: SpreadCheckpoint[] = [...existingDoneCheckpoints];
  const runTask = async (page: PageData) => {
    const pageIndex = Math.max(0, page.pageNumber - 1);
    const mode: ImageMode = "SCENERY";
    const startedAt = Date.now();
    let attempts = 0;
    try {
      assertPipelineTimeouts(pipelineStartedAtMs);
      const prompt = await buildComposedPrompt({
        page,
        pageIndex,
        mode,
        visualCoherence,
        styleToken: params.styleToken,
        universe: params.universe,
        season: params.season,
        childAvatarRef: params.childAvatarRef,
        variationPack,
        cameraPlan
      });
      logPipelineTrace(params.orderId, "IMAGE_PROMPT_SOURCE", {
        spread: page.pageNumber,
        source: page.imageDirectiveSource ?? "legacy_reconstruction"
      });
      logPipelineTrace(params.orderId, "IMAGE_PROMPT_FINAL", {
        spread: page.pageNumber,
        hash: hashPromptText(prompt),
        providerKind: "scenery"
      });
      logPipelineTrace(params.orderId, "SCENERY_PROMPT_HASH", {
        spread: page.pageNumber,
        hash: hashPromptText(prompt)
      });

      const imageResult = await withRetry(
        async () => {
          assertPipelineTimeouts(pipelineStartedAtMs);
          attempts += 1;
          estimatedCostEur.value += sceneryCostPerCall;
          assertBudgetGuard(estimatedCostEur.value, `scenery_page_${page.pageNumber}`);
          const scenerySeed = visualCoherence.seed_base + page.pageNumber;
          logPipelineTrace(params.orderId, "IMAGE_SEED_USED", {
            spread: page.pageNumber,
            kind: "scenery",
            provider: sceneryProvider.name,
            seed: scenerySeed
          });
          return generateImage(prompt, {
            mode: "SCENERY",
            pageIndex,
            orderId: params.orderId,
            seed: scenerySeed,
            references: identityReferences
          });
        },
        {
          attempts: IMAGE_RETRY_ATTEMPTS,
          delayMs: 500,
          backoff: 2,
          timeoutMs: OPS_TIMEOUTS.IMAGE_TIMEOUT_MS,
          retryOn: isRetryableImageProviderError
        }
      );

      const durationMs = Date.now() - startedAt;
      const provider = imageResult.provider ?? sceneryProvider.name;
      observeTimer("image_gen_duration_ms", durationMs, { provider, mode });
      observeTimer("image_step_duration_ms", durationMs, { provider, mode });
      incCounter("image_gen_success_count", { provider, mode });

      const stored = await uploadImage({
        orderId: params.orderId,
        pageNumber: page.pageNumber,
        buffer: imageResult.buffer,
        storageKey: toSpreadStorageKey(params.orderId, page.pageNumber)
      });
      await saveImageRecord({
        orderId: params.orderId,
        pageNumber: page.pageNumber,
        imageUrl: stored.url,
        mode,
        status: "DONE"
      });

      trackProviderCall(providerUsage, provider, "scenery");
      providerUsage.spreads.push({
        pageNumber: page.pageNumber,
        provider,
        type: "scenery",
        ms: durationMs,
        attempts
      });
      const checkpoint: SpreadCheckpoint = {
        i: page.pageNumber,
        url: stored.url,
        provider,
        doneAt: new Date().toISOString(),
        attempts: Math.max(1, attempts),
        ms: durationMs
      };
      spreadCheckpoints.push(checkpoint);
      await updateOrderMetadataWithRetry(params.orderId, (metadata) =>
        withSpreadCheckpoint(metadata, {
          expectedSpreads,
          checkpoint
        })
      );
      results.push({ pageNumber: page.pageNumber, url: stored.url, provider });
      logPipelineTrace(params.orderId, "SPREAD_DONE", {
        i: page.pageNumber,
        provider,
        status: "ok"
      });
      completed += 1;
    } catch (err: any) {
      const durationMs = Date.now() - startedAt;
      const provider = err?.provider ?? sceneryProvider.name;
      const status = extractStatus(err);
      observeTimer("image_gen_duration_ms", durationMs, { provider, mode });
      observeTimer("image_step_duration_ms", durationMs, { provider, mode });
      if (status === 429) {
        incCounter("provider_429_count", { provider });
      }
      incCounter("image_failed_count", { provider, mode, code: status ?? "unknown" });

      if (!allowExplicitFallback) {
        const detail = String(err?.message ?? "").trim();
        throw createError(
          "IMG_PROVIDER_FAILED",
          `V2 scenery provider failed after retry on page ${page.pageNumber} (${provider})${detail ? `: ${detail}` : ""}. Set IMAGE_PIPELINE_V2_ALLOW_FALLBACK=true to allow placeholder fallback.`
        );
      }

      const placeholderBuffer = createPlaceholderPng();
      const stored = await uploadImage({
        orderId: params.orderId,
        pageNumber: page.pageNumber,
        buffer: placeholderBuffer,
        storageKey: toSpreadStorageKey(params.orderId, page.pageNumber)
      });
      await saveImageRecord({
        orderId: params.orderId,
        pageNumber: page.pageNumber,
        imageUrl: stored.url,
        mode,
        status: "DONE"
      });
      providerUsage.spreads.push({
        pageNumber: page.pageNumber,
        provider: "placeholder",
        type: "scenery",
        ms: durationMs,
        attempts: Math.max(1, attempts)
      });
      const checkpoint: SpreadCheckpoint = {
        i: page.pageNumber,
        url: stored.url,
        provider: "placeholder",
        doneAt: new Date().toISOString(),
        attempts: Math.max(1, attempts),
        ms: durationMs
      };
      spreadCheckpoints.push(checkpoint);
      await updateOrderMetadataWithRetry(params.orderId, (metadata) =>
        withSpreadCheckpoint(metadata, {
          expectedSpreads,
          checkpoint
        })
      );
      results.push({ pageNumber: page.pageNumber, url: stored.url, provider: "placeholder" });
      logPipelineTrace(params.orderId, "SPREAD_DONE", {
        i: page.pageNumber,
        provider: "placeholder",
        status: "fallback"
      });
      completed += 1;
      incCounter("image_fallback_count", { provider, mode });
    } finally {
      console.info(
        JSON.stringify({
          tag: "[IMAGE_PIPELINE]",
          pipeline: "V2",
          orderId: params.orderId,
          completed,
          total
        })
      );
    }
  };

  for (const page of targets) {
    if (fatalError) break;
    const task = runTask(page).catch((err) => {
      if (!fatalError) fatalError = err instanceof Error ? err : new Error(String(err));
      return undefined;
    });
    running.add(task);
    task.finally(() => running.delete(task));
    if (running.size >= MAX_PARALLEL_SPREADS) {
      await Promise.race(running);
    }
  }
  await Promise.all(running);
  if (fatalError) throw fatalError;

  providerUsage.spreads.sort((a, b) => a.pageNumber - b.pageNumber);
  providerUsage.used.estimatedCostEur = Number(estimatedCostEur.value.toFixed(3));
  logPipelineTrace(params.orderId, "SCENERY_DONE", {
    spreadsDone: spreadCheckpoints.length,
    expectedSpreads
  });

  return {
    images: results,
    providerUsage,
    identityPack: identityPackMetadata,
    spreadCheckpoints: spreadCheckpoints.sort((a, b) => a.i - b.i),
    expectedSpreads
  };
}
