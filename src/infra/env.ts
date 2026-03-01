import { z } from "zod";

const hasNodeEnv = typeof process.env.NODE_ENV === "string" && process.env.NODE_ENV.trim() !== "";
const hasOdeEnv = typeof process.env.ODE_ENV === "string" && process.env.ODE_ENV.trim() !== "";
if (!hasNodeEnv && hasOdeEnv) {
  process.env.NODE_ENV = String(process.env.ODE_ENV).trim();
  console.warn("ODE_ENV detected without NODE_ENV, using ODE_ENV value as NODE_ENV");
}

const boolFromEnv = z.preprocess((val) => {
  if (val === "true" || val === true) return true;
  if (val === "false" || val === false) return false;
  return val;
}, z.boolean().default(false));

const boolFromEnvTrue = z.preprocess((val) => {
  if (val === "true" || val === true) return true;
  if (val === "false" || val === false) return false;
  return val;
}, z.boolean().default(true));

const numFromEnv = (def: number) =>
  z.preprocess((val) => {
    if (val === undefined || val === null || val === "") return undefined;
    const n = Number(val);
    return Number.isFinite(n) ? n : val;
  }, z.number().int().positive().default(def));

const optionalNumFromEnv = z.preprocess((val) => {
  if (val === undefined || val === null || val === "") return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : val;
}, z.number().int().positive().optional());

function parseBoolish(raw: string | undefined): boolean | null {
  if (!raw || !raw.trim()) return null;
  const value = raw.trim().toLowerCase();
  if (value === "true" || value === "1" || value === "yes") return true;
  if (value === "false" || value === "0" || value === "no") return false;
  return null;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    FLOW_TEST_MODE: boolFromEnv,
    ODYSSEY_MODE: z.enum(["SIM", "PROD"]).optional(),
    ODYSSEY_E2E_MODE: boolFromEnv,
    ODYSSEY_ALLOW_SIM_IN_PROD: boolFromEnv,
    ODYSSEY_SIM_PROD_SECRET: z.string().optional(),
    ODYSSEY_SIM_MODE: boolFromEnv,
    ODYSSEY_DEV_SECRET: z.string().optional(),
    ODYSSEY_SIM_SEED: z.string().default("odyssey"),
    SEED_SALT: z.string().default("dev"),
    VARIATION_FINGERPRINT_WINDOW: numFromEnv(200),
    ODYSSEY_SIM_SKIP_PRINT: boolFromEnvTrue,
    ODYSSEY_SIM_SKIP_EMAIL: boolFromEnvTrue,
    DEV_TOOLS_ENABLED: boolFromEnv,
    PORT: numFromEnv(3000),
    APP_BASE_URL: z.string().optional(),
    PUBLIC_BASE_URL: z.string().optional(),
    SITE_URL: z.string().optional(),
    PUBLIC_SITE_URL: z.string().optional(),

    DATABASE_URL: z.string().default(""),
    REDIS_URL: z.string().default(""),

    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    STRIPE_PRICE_ID: z.string().optional(),
    STRIPE_CURRENCY: z.string().default("eur"),
    STRIPE_PRODUCT_NAME: z.string().default("Id Odyssey personalized story"),
    STRIPE_TEST_MODE: boolFromEnv,
    EMAIL_SANDBOX: boolFromEnv,
    AI_SIM_MODE: boolFromEnv,

    PRINT_ENABLED: boolFromEnv,
    GELATO_API_KEY: z.string().optional(),
    GELATO_API_BASE_URL: z.string().default("https://api.gelato.com"),
    GELATO_WEBHOOK_SECRET: z.string().optional(),
    GELATO_BOOK_PRODUCT_UID: z.string().optional(),
    GELATO_WORKBOOK_PRODUCT_UID: z.string().optional(),
    DEFAULT_COUNTRY: z.string().default("FR"),
    DEFAULT_CURRENCY: z.string().default("EUR"),
    SUPPORT_EMAIL: z.string().optional(),
    ALLOWED_ORIGINS: z.string().optional(),
    CONSENT_VERSION: z.string().default("v1"),
    DATA_RETENTION_DAYS: numFromEnv(30),

    EMAIL_PROVIDER: z.enum(["mock", "smtp"]).default("mock"),
    EMAIL_FROM: z.string().optional(),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: numFromEnv(587),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    EMAIL_SOLO_MODE: boolFromEnv,
    EMAIL_SEND_GENERATION_STARTED: boolFromEnv,
    EMAIL_LOCALE_FALLBACK: z.string().default("fr"),
    SUPPORT_INBOX_EMAIL: z.string().optional(),
    SUPPORT_ENABLE: boolFromEnvTrue,

    STORAGE_PROVIDER: z.enum(["local", "s3"]).default("local"),
    STORAGE_LOCAL_DIR: z.string().default("./storage"),
    STORAGE_PUBLIC_BASE_URL: z.string().optional(),
    S3_ENDPOINT: z.string().optional(),
    S3_REGION: z.string().optional(),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_PUBLIC_BASE_URL: z.string().optional(),
    S3_FORCE_PATH_STYLE: boolFromEnv,
    USE_SIGNED_URLS: boolFromEnv,
    SIGNED_URL_TTL_SECONDS: numFromEnv(900),
    REDIRECT_TOKEN_SECRET: z.string().optional(),
    REDIRECT_TOKEN_TTL_DAYS: numFromEnv(365),
    INTERNAL_ADMIN_KEY: z.string().optional(),
    CLAIM_SESSION_SECRET: z.string().optional(),
    RATE_LIMIT_ORDERS_PER_MIN: numFromEnv(10),
    RATE_LIMIT_ORDERS_PER_DAY: numFromEnv(200),
    RATE_LIMIT_DOWNLOADS_PER_MIN: numFromEnv(30),
    RATE_LIMIT_WEBHOOKS_PER_MIN: numFromEnv(60),
    RATE_LIMIT_WEBHOOKS_BAD_SIG_PER_MIN: numFromEnv(10),
    RATE_LIMIT_WEBHOOKS_BAD_SIG_WINDOW_SEC: numFromEnv(600),
    WORKER_CONCURRENCY: optionalNumFromEnv,
    TEXT_WORKER_CONCURRENCY: numFromEnv(2),
    TEXT_RATE_LIMIT_MAX: numFromEnv(6),
    TEXT_RATE_LIMIT_WINDOW_MS: numFromEnv(60000),
    OPS_JOB_ATTEMPTS: numFromEnv(2),
    OPS_JOB_BACKOFF_MS: numFromEnv(1200000),
    OPS_AUTO_RECOVERY_ENABLED: boolFromEnv,
    OPS_WORKER_LOCK_DURATION_MS: numFromEnv(1500000),
    OPS_WORKER_STALLED_INTERVAL_MS: numFromEnv(60000),
    OPS_WORKER_MAX_STALLED_COUNT: numFromEnv(1),
    PRINT_WORKER_CONCURRENCY: numFromEnv(2),
    PROVIDER_MAX_INFLIGHT: numFromEnv(2),
    PROVIDER_INFLIGHT_TTL_MS: numFromEnv(60000),
    PROVIDER_RETRY_ATTEMPTS: numFromEnv(3),
    PROVIDER_RETRY_BASE_DELAY_MS: numFromEnv(500),
    PROVIDER_RETRY_BACKOFF: numFromEnv(2),
    PROVIDER_RETRY_JITTER_MS: numFromEnv(200),
    PROVIDER_CIRCUIT_BREAKER_THRESHOLD: numFromEnv(5),
    PROVIDER_CIRCUIT_BREAKER_WINDOW_SEC: numFromEnv(60),
    PROVIDER_CIRCUIT_BREAKER_OPEN_SEC: numFromEnv(300),

    LLM_PROVIDER: z.enum(["mock", "openai", "claude", "gemini"]).default("mock"),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_BASE_URL: z.string().default("https://api.openai.com"),
    OPENAI_MODEL_TEXT: z.string().optional(),
    OPENAI_MODEL: z.string().default("gpt-4o-mini"),
    LLM_USE_STRUCTURED_OUTPUTS: boolFromEnv,
    OPENAI_RESPONSES_MODEL: z.string().optional(),
    OPENAI_RESPONSES_TEMPERATURE: z.preprocess(
      (val) => (val === undefined || val === null || val === "" ? undefined : Number(val)),
      z.number().min(0).max(2).default(0.7)
    ),
    STORY_PROMPT_VERSION: z.enum(["v1", "v2"]).default("v1"),
    STORY_MULTI_CALL: boolFromEnv,
    LLM_TIMEOUT_MS: numFromEnv(60000),

    IMAGE_PROVIDER: z
      .enum(["mock", "dalle", "openai_image", "sd_replicate", "sd_hf", "replicate", "hf"])
      .default("mock"),
    IMAGE_SCENERY_PROVIDER: z
      .enum(["mock", "dalle", "openai_image", "sd_replicate", "sd_hf", "replicate", "hf"])
      .optional(),
    DALLE_API_KEY: z.string().optional(),
    OPENAI_MODEL_IMAGE: z.string().optional(),
    OPENAI_IMAGE_MODEL: z.string().default("gpt-image-1"),
    OPENAI_IMAGE_QUALITY: z.string().optional(),
    IMAGE_PROVIDER_MAPPING_JSON: z.string().optional(),
    IMAGE_REFERENCE_STRENGTH: z.preprocess(
      (val) => (val === undefined || val === null || val === "" ? undefined : Number(val)),
      z.number().min(0).max(1).default(0.7)
    ),
    IMAGE_PIPELINE_V2: boolFromEnv,
    IMAGE_DIRECTIVES_REQUIRED: boolFromEnv,
    IMAGE_IDENTITY_PAGE_IDS: z.string().optional(),
    IMAGE_WORKER_CONCURRENCY: numFromEnv(1),
    IMAGE_RATE_LIMIT_MAX: numFromEnv(2),
    IMAGE_RATE_LIMIT_WINDOW_MS: numFromEnv(60000),
    IMAGE_CONCURRENCY: numFromEnv(2),
    IMAGE_CIRCUIT_429_THRESHOLD: numFromEnv(6),
    IMAGE_CIRCUIT_PAUSE_SEC: numFromEnv(60),
    REPLICATE_API_TOKEN: z.string().optional(),
    REPLICATE_MODEL: z.string().optional(),
    REPLICATE_MODEL_IMAGE_BASE: z.string().optional(),
    REPLICATE_MODEL_IMAGE_REF: z.string().optional(),
    REPLICATE_MODEL_IMAGE_IDENTITY: z.string().optional(),
    HF_ENDPOINT: z.string().optional(),
    HF_API_TOKEN: z.string().optional(),
    ENABLE_HERO_MASTER: boolFromEnv,
    ENABLE_WORKBOOK_IMAGES: boolFromEnv,

    PDF_PROVIDER: z.enum(["mock", "pdfkit"]).default("pdfkit"),
    PDF_PAGE_SIZE: z.string().default("A4"),

    ALERT_EMAIL: z.string().optional(),
    ALERT_FAILS_15MIN: numFromEnv(5),
    ALERT_429_15MIN: numFromEnv(20),
    ALERT_DOWNLOAD_5XX_15MIN: numFromEnv(10),
    MONITOR_TICK_SEC: numFromEnv(300),
    MONITOR_ENABLE_IN_SIM: boolFromEnv,
    METRICS_BACKEND: z.enum(["redis", "db"]).default("redis")
  })
  .passthrough();

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  throw new Error(`Invalid environment variables:\n- ${issues.join("\n- ")}`);
}

const envData = { ...parsed.data } as typeof parsed.data;
const explicitImageProvider = typeof process.env.IMAGE_PROVIDER === "string" && process.env.IMAGE_PROVIDER !== ""
  ? process.env.IMAGE_PROVIDER
  : null;
if (envData.NODE_ENV === "production" && envData.ODYSSEY_E2E_MODE) {
  envData.ODYSSEY_E2E_MODE = false;
  console.warn("ODYSSEY_E2E_MODE ignored in production");
}
if (envData.ODYSSEY_E2E_MODE && envData.NODE_ENV !== "production") {
  envData.ODYSSEY_SIM_MODE = true;
  envData.AI_SIM_MODE = true;
  envData.EMAIL_SANDBOX = true;
  envData.STRIPE_TEST_MODE = true;
  envData.DEV_TOOLS_ENABLED = true;
}
if (envData.OPENAI_MODEL_TEXT) {
  envData.OPENAI_MODEL = envData.OPENAI_MODEL_TEXT;
}
if (envData.OPENAI_MODEL_IMAGE) {
  envData.OPENAI_IMAGE_MODEL = envData.OPENAI_MODEL_IMAGE;
}
if (envData.ODYSSEY_MODE) {
  envData.ODYSSEY_SIM_MODE = envData.ODYSSEY_MODE === "SIM";
}
if (envData.FLOW_TEST_MODE) {
  envData.LLM_PROVIDER = "mock";
  envData.IMAGE_PROVIDER = "mock";
  envData.PRINT_ENABLED = false;
  envData.TEXT_WORKER_CONCURRENCY = Math.max(envData.TEXT_WORKER_CONCURRENCY, 2);
  envData.IMAGE_WORKER_CONCURRENCY = Math.max(envData.IMAGE_WORKER_CONCURRENCY, 2);
}
if (envData.ODYSSEY_SIM_MODE) {
  envData.LLM_PROVIDER = "mock";
  if (!explicitImageProvider) {
    envData.IMAGE_PROVIDER = "mock";
  }
  if (envData.ODYSSEY_SIM_SKIP_PRINT) {
    envData.PRINT_ENABLED = false;
  }
  if (envData.ODYSSEY_SIM_SKIP_EMAIL) {
    envData.EMAIL_PROVIDER = "mock";
  }
  if (envData.NODE_ENV !== "production") {
    envData.DEV_TOOLS_ENABLED = true;
  }
}
if (envData.WORKER_CONCURRENCY) {
  envData.TEXT_WORKER_CONCURRENCY = envData.WORKER_CONCURRENCY;
  envData.IMAGE_WORKER_CONCURRENCY = envData.WORKER_CONCURRENCY;
  envData.PRINT_WORKER_CONCURRENCY = envData.WORKER_CONCURRENCY;
}
if (envData.AI_SIM_MODE) {
  envData.LLM_PROVIDER = "mock";
  if (!explicitImageProvider) {
    envData.IMAGE_PROVIDER = "mock";
  }
}
if (envData.EMAIL_SANDBOX) {
  envData.EMAIL_PROVIDER = "mock";
}
if (process.env.PRINT_ENABLED === undefined || process.env.PRINT_ENABLED === "") {
  envData.PRINT_ENABLED = envData.NODE_ENV !== "production";
}
if (!envData.PUBLIC_BASE_URL) {
  envData.PUBLIC_BASE_URL = envData.APP_BASE_URL;
}
export const env = envData;

const errors: string[] = [];
const isProd = env.NODE_ENV === "production";
const SUPPORT_EMAIL_PLACEHOLDER = "support@odyssey.example";

function requireIf(condition: boolean, name: string, value?: string) {
  if (condition && (!value || value.trim() === "")) {
    errors.push(`${name} is required`);
  }
}

requireIf(true, "DATABASE_URL", env.DATABASE_URL);
requireIf(true, "REDIS_URL", env.REDIS_URL);

if (isProd && env.DEV_TOOLS_ENABLED) {
  errors.push("DEV_TOOLS_ENABLED must be false in production");
}
if (isProd && env.ODYSSEY_SIM_MODE && !env.ODYSSEY_ALLOW_SIM_IN_PROD) {
  errors.push("ODYSSEY_MODE=SIM is not allowed in production");
}
if (isProd && env.ODYSSEY_ALLOW_SIM_IN_PROD && !env.ODYSSEY_SIM_PROD_SECRET) {
  errors.push("ODYSSEY_SIM_PROD_SECRET is required when allowing SIM in production");
}

if (isProd) {
  const promptMode = String(process.env.PROMPT_MODE ?? "").trim().toLowerCase();
  if (promptMode !== "prod") {
    errors.push("PROMPT_MODE must be set to 'prod' in production");
  }
  if (env.LLM_PROVIDER === "mock") {
    errors.push("LLM_PROVIDER must not be 'mock' in production");
  }
  if (env.IMAGE_PROVIDER === "mock") {
    errors.push("IMAGE_PROVIDER must not be 'mock' in production");
  }
  requireIf(true, "PUBLIC_BASE_URL", env.PUBLIC_BASE_URL);
  requireIf(true, "APP_BASE_URL", env.APP_BASE_URL);
  requireIf(true, "STRIPE_SECRET_KEY", env.STRIPE_SECRET_KEY);
  requireIf(true, "STRIPE_WEBHOOK_SECRET", env.STRIPE_WEBHOOK_SECRET);
  requireIf(true, "SUPPORT_EMAIL", env.SUPPORT_EMAIL);
  if (env.SUPPORT_ENABLE) {
    requireIf(true, "SUPPORT_INBOX_EMAIL", env.SUPPORT_INBOX_EMAIL);
  }
  if (!env.SEED_SALT || env.SEED_SALT.trim() === "dev") {
    errors.push("SEED_SALT must be set to a non-default value in production");
  }
  if (env.SUPPORT_EMAIL && env.SUPPORT_EMAIL.trim() === SUPPORT_EMAIL_PLACEHOLDER) {
    errors.push("SUPPORT_EMAIL must not be the placeholder in production");
  }
  if (env.PRINT_ENABLED) {
    requireIf(true, "GELATO_API_KEY", env.GELATO_API_KEY);
    requireIf(true, "GELATO_WEBHOOK_SECRET", env.GELATO_WEBHOOK_SECRET);
    requireIf(true, "GELATO_BOOK_PRODUCT_UID", env.GELATO_BOOK_PRODUCT_UID);
    requireIf(true, "GELATO_WORKBOOK_PRODUCT_UID", env.GELATO_WORKBOOK_PRODUCT_UID);
  }
}

if (env.EMAIL_PROVIDER === "smtp") {
  requireIf(true, "EMAIL_FROM", env.EMAIL_FROM);
  requireIf(true, "SMTP_HOST", env.SMTP_HOST);
  requireIf(true, "SMTP_USER", env.SMTP_USER);
  requireIf(true, "SMTP_PASS", env.SMTP_PASS);
}

if (env.STORAGE_PROVIDER === "local") {
  requireIf(isProd, "STORAGE_PUBLIC_BASE_URL", env.STORAGE_PUBLIC_BASE_URL);
}

if (env.STORAGE_PROVIDER === "s3") {
  requireIf(true, "S3_ENDPOINT", env.S3_ENDPOINT);
  requireIf(true, "S3_REGION", env.S3_REGION);
  requireIf(true, "S3_BUCKET", env.S3_BUCKET);
  requireIf(true, "S3_ACCESS_KEY_ID", env.S3_ACCESS_KEY_ID);
  requireIf(true, "S3_SECRET_ACCESS_KEY", env.S3_SECRET_ACCESS_KEY);
  requireIf(true, "S3_PUBLIC_BASE_URL", env.S3_PUBLIC_BASE_URL);
}

if (env.LLM_PROVIDER === "openai") {
  requireIf(true, "OPENAI_API_KEY", env.OPENAI_API_KEY);
}

if (env.IMAGE_PROVIDER === "dalle") {
  requireIf(true, "DALLE_API_KEY (or OPENAI_API_KEY)", env.DALLE_API_KEY ?? env.OPENAI_API_KEY);
}
if (env.IMAGE_PROVIDER === "sd_replicate" || env.IMAGE_PROVIDER === "replicate") {
  requireIf(true, "REPLICATE_API_TOKEN", env.REPLICATE_API_TOKEN);
  requireIf(
    true,
    "REPLICATE_MODEL_IMAGE_BASE (or REPLICATE_MODEL)",
    env.REPLICATE_MODEL_IMAGE_BASE ?? env.REPLICATE_MODEL
  );
  requireIf(
    true,
    "REPLICATE_MODEL_IMAGE_REF (or REPLICATE_MODEL)",
    env.REPLICATE_MODEL_IMAGE_REF ?? env.REPLICATE_MODEL
  );
}
if (env.IMAGE_PROVIDER === "sd_hf" || env.IMAGE_PROVIDER === "hf") {
  requireIf(true, "HF_ENDPOINT", env.HF_ENDPOINT);
  requireIf(true, "HF_API_TOKEN", env.HF_API_TOKEN);
}
if (isProd && parseBoolish(process.env.IMAGE_IDENTITY_REPLICATE_ENABLED) === true) {
  requireIf(true, "REPLICATE_API_TOKEN", env.REPLICATE_API_TOKEN);
}

if (errors.length) {
  throw new Error(`Invalid environment configuration:\n- ${errors.join("\n- ")}`);
}

console.info(
  JSON.stringify({
    event: "startup_config",
    NODE_ENV: env.NODE_ENV,
    LLM_PROVIDER: env.LLM_PROVIDER,
    IMAGE_PROVIDER: env.IMAGE_PROVIDER,
    PROMPT_MODE: String(process.env.PROMPT_MODE ?? "dev"),
    IMAGE_IDENTITY_REPLICATE_ENABLED:
      parseBoolish(process.env.IMAGE_IDENTITY_REPLICATE_ENABLED) ?? false,
    OPS_JOB_ATTEMPTS: env.OPS_JOB_ATTEMPTS,
    OPS_JOB_BACKOFF_MS: env.OPS_JOB_BACKOFF_MS,
    OPS_AUTO_RECOVERY_ENABLED: env.OPS_AUTO_RECOVERY_ENABLED,
    OPS_WORKER_LOCK_DURATION_MS: env.OPS_WORKER_LOCK_DURATION_MS,
    OPS_WORKER_MAX_STALLED_COUNT: env.OPS_WORKER_MAX_STALLED_COUNT
  })
);

const devToolsMsg =
  env.NODE_ENV !== "production" && env.DEV_TOOLS_ENABLED
    ? "DEV tools enabled"
    : "DEV tools disabled";
console.info(devToolsMsg);
