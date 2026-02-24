process.env.NODE_ENV = process.env.NODE_ENV ?? "test";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://test";
process.env.REDIS_URL = process.env.REDIS_URL ?? "redis://test";
process.env.CLAIM_SESSION_SECRET = process.env.CLAIM_SESSION_SECRET ?? "test-secret";
process.env.APP_BASE_URL = process.env.APP_BASE_URL ?? "http://localhost:3001";
process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY ?? "sk_test";
process.env.STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_test";
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? "support@example.com";
process.env.SUPPORT_INBOX_EMAIL =
  process.env.SUPPORT_INBOX_EMAIL ?? "support-inbox@example.com";
process.env.STORAGE_PUBLIC_BASE_URL =
  process.env.STORAGE_PUBLIC_BASE_URL ?? "http://localhost:3001";
process.env.SEED_SALT = process.env.SEED_SALT ?? "test-seed";
