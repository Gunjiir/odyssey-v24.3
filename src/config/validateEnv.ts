import { env } from "../infra/env.js";

function requireIf(condition: boolean, name: string, value?: string | null) {
  if (!condition) return;
  if (!value || value.trim() === "") {
    throw new Error(`Missing required env var: ${name}`);
  }
}

export function validateEnv() {
  const isProd = env.NODE_ENV === "production";
  const isSim = env.ODYSSEY_SIM_MODE || env.ODYSSEY_MODE === "SIM" || env.ODYSSEY_E2E_MODE;

  requireIf(true, "DATABASE_URL", env.DATABASE_URL);
  requireIf(true, "REDIS_URL", env.REDIS_URL);
  requireIf(true, "CLAIM_SESSION_SECRET", env.CLAIM_SESSION_SECRET);

  if (isProd) {
    requireIf(true, "APP_BASE_URL", env.APP_BASE_URL);
    requireIf(true, "PUBLIC_BASE_URL", env.PUBLIC_BASE_URL);
    requireIf(true, "STRIPE_SECRET_KEY", env.STRIPE_SECRET_KEY);
    requireIf(true, "STRIPE_WEBHOOK_SECRET", env.STRIPE_WEBHOOK_SECRET);
    requireIf(true, "SUPPORT_EMAIL", env.SUPPORT_EMAIL);
  }

  if (!isSim && env.EMAIL_PROVIDER === "smtp") {
    requireIf(true, "EMAIL_FROM", env.EMAIL_FROM);
    requireIf(true, "SMTP_HOST", env.SMTP_HOST);
    requireIf(true, "SMTP_USER", env.SMTP_USER);
    requireIf(true, "SMTP_PASS", env.SMTP_PASS);
  }

  if (env.STORAGE_PROVIDER === "s3") {
    requireIf(true, "S3_ENDPOINT", env.S3_ENDPOINT);
    requireIf(true, "S3_REGION", env.S3_REGION);
    requireIf(true, "S3_BUCKET", env.S3_BUCKET);
    requireIf(true, "S3_ACCESS_KEY_ID", env.S3_ACCESS_KEY_ID);
    requireIf(true, "S3_SECRET_ACCESS_KEY", env.S3_SECRET_ACCESS_KEY);
  }
}
