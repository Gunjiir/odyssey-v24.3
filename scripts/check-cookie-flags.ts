import { spawnSync } from "node:child_process";

const isWin = process.platform === "win32";
const nodeCmd = isWin ? "node.exe" : "node";

function run(mode: "prod" | "dev") {
  const env = {
    ...process.env,
    CHECK_MODE: mode,
    NODE_ENV: mode === "prod" ? "production" : "development",
    DATABASE_URL:
      process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/id_odyssey",
    REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
    APP_BASE_URL: process.env.APP_BASE_URL ?? "https://example.com",
    PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL ?? "https://example.com",
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY ?? "sk_test_dummy",
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_dummy",
    SUPPORT_EMAIL: process.env.SUPPORT_EMAIL ?? "support@example.com",
    STORAGE_PROVIDER: process.env.STORAGE_PROVIDER ?? "local",
    STORAGE_PUBLIC_BASE_URL: process.env.STORAGE_PUBLIC_BASE_URL ?? "https://example.com",
    CLAIM_SESSION_SECRET: process.env.CLAIM_SESSION_SECRET ?? "dev-secret"
  };
  const result = spawnSync(nodeCmd, ["--import", "tsx", "scripts/check-cookie-flags.ts"], {
    stdio: "inherit",
    env,
    shell: false
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!process.env.CHECK_MODE) {
  run("prod");
  run("dev");
  process.exit(0);
}

const mode = process.env.CHECK_MODE;
const { buildCookie } = await import("../src/utils/cookies.js");

const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
const cookie = buildCookie({ name: "odyssey_session", value: "token", expiresAt });

const hasHttpOnly = cookie.includes("HttpOnly");
const hasSecure = cookie.includes("Secure");
const hasSameSite = cookie.includes("SameSite=Lax");
const hasPath = cookie.includes("Path=/");
const maxAgeMatch = cookie.match(/Max-Age=(\d+)/);

if (!hasHttpOnly || !hasSameSite || !hasPath || !maxAgeMatch) {
  console.error("cookie flags missing", { cookie });
  process.exit(1);
}

if (mode === "prod" && !hasSecure) {
  console.error("cookie missing Secure flag in production", { cookie });
  process.exit(1);
}
if (mode === "dev" && hasSecure) {
  console.error("cookie should not include Secure in dev", { cookie });
  process.exit(1);
}

console.log(`check-cookie-flags ok (${mode})`);
