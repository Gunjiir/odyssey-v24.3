import { env } from "../../infra/env.js";

export type OpsTimeouts = {
  OPS_MAX_ORDER_DURATION_MS: number;
  STORY_TIMEOUT_MS: number;
  LLM_CALL_TIMEOUT_MS: number;
  IMAGES_TOTAL_TIMEOUT_MS: number;
  IMAGE_TIMEOUT_MS: number;
  PDF_TIMEOUT_MS: number;
  PDF_TOTAL_TIMEOUT_MS: number;
  UPLOAD_TIMEOUT_MS: number;
  STUCK_TTL_MS: number;
  LLM_RETRY_MAX: number;
  IMAGE_RETRY_MAX: number;
};

const LOCAL_DEFAULTS: OpsTimeouts = {
  OPS_MAX_ORDER_DURATION_MS: 1_200_000,
  STORY_TIMEOUT_MS: 240_000,
  LLM_CALL_TIMEOUT_MS: 90000,
  IMAGES_TOTAL_TIMEOUT_MS: 1_050_000,
  IMAGE_TIMEOUT_MS: 240_000,
  PDF_TIMEOUT_MS: 60000,
  PDF_TOTAL_TIMEOUT_MS: 240_000,
  UPLOAD_TIMEOUT_MS: 90_000,
  STUCK_TTL_MS: 300000,
  LLM_RETRY_MAX: 1,
  IMAGE_RETRY_MAX: 1
};

const RENDER_DEFAULTS: OpsTimeouts = {
  OPS_MAX_ORDER_DURATION_MS: 1_200_000,
  STORY_TIMEOUT_MS: 240_000,
  LLM_CALL_TIMEOUT_MS: 90000,
  IMAGES_TOTAL_TIMEOUT_MS: 1_050_000,
  IMAGE_TIMEOUT_MS: 240_000,
  PDF_TIMEOUT_MS: 180_000,
  PDF_TOTAL_TIMEOUT_MS: 240_000,
  UPLOAD_TIMEOUT_MS: 90_000,
  STUCK_TTL_MS: 300000,
  LLM_RETRY_MAX: 1,
  IMAGE_RETRY_MAX: 1
};

function parsePositiveInt(raw: string | undefined, fallback: number) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.trunc(value);
}

function parseRetryCount(raw: string | undefined, fallback: number) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return fallback;
  return Math.trunc(value);
}

export function resolveOpsTimeouts(): OpsTimeouts {
  const deployTarget = String(process.env.DEPLOY_TARGET ?? "")
    .trim()
    .toLowerCase();
  const isRenderLike = deployTarget === "render" || env.NODE_ENV === "production";
  const base = isRenderLike ? RENDER_DEFAULTS : LOCAL_DEFAULTS;
  return {
    OPS_MAX_ORDER_DURATION_MS: parsePositiveInt(
      process.env.OPS_MAX_ORDER_DURATION_MS,
      base.OPS_MAX_ORDER_DURATION_MS
    ),
    STORY_TIMEOUT_MS: parsePositiveInt(process.env.OPS_STORY_TIMEOUT_MS, base.STORY_TIMEOUT_MS),
    LLM_CALL_TIMEOUT_MS: parsePositiveInt(
      process.env.OPS_LLM_CALL_TIMEOUT_MS,
      base.LLM_CALL_TIMEOUT_MS
    ),
    IMAGES_TOTAL_TIMEOUT_MS: parsePositiveInt(
      process.env.OPS_IMAGES_TOTAL_TIMEOUT_MS,
      base.IMAGES_TOTAL_TIMEOUT_MS
    ),
    IMAGE_TIMEOUT_MS: parsePositiveInt(process.env.OPS_IMAGE_TIMEOUT_MS, base.IMAGE_TIMEOUT_MS),
    PDF_TIMEOUT_MS: parsePositiveInt(process.env.OPS_PDF_TIMEOUT_MS, base.PDF_TIMEOUT_MS),
    PDF_TOTAL_TIMEOUT_MS: parsePositiveInt(
      process.env.OPS_PDF_TOTAL_TIMEOUT_MS,
      base.PDF_TOTAL_TIMEOUT_MS
    ),
    UPLOAD_TIMEOUT_MS: parsePositiveInt(process.env.OPS_UPLOAD_TIMEOUT_MS, base.UPLOAD_TIMEOUT_MS),
    STUCK_TTL_MS: parsePositiveInt(process.env.OPS_STUCK_TTL_MS, base.STUCK_TTL_MS),
    LLM_RETRY_MAX: parseRetryCount(process.env.OPS_LLM_RETRY_MAX, base.LLM_RETRY_MAX),
    IMAGE_RETRY_MAX: parseRetryCount(process.env.OPS_IMAGE_RETRY_MAX, base.IMAGE_RETRY_MAX)
  };
}

export const OPS_TIMEOUTS = resolveOpsTimeouts();
