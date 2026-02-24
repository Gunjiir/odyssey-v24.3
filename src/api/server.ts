import Fastify from "fastify";
import { env } from "../infra/env.js";
import { validateEnv } from "../config/validateEnv.js";
import { onboardingRoutes } from "./routes/onboarding.js";
import { orderRoutes } from "./routes/orders.js";
import { checkoutRoutes } from "./routes/checkout.js";
import { webhookRoutes } from "./routes/webhooks.js";
import { gelatoWebhookRoutes } from "./routes/webhooks/gelato.js";
import { devRoutes } from "./routes/dev.js";
import { workbookRoutes } from "./routes/workbook.js";
import { assetRoutes } from "./routes/assets.js";
import { dashboardRoutes } from "./routes/dashboard.js";
import { dataRoutes } from "./routes/data.js";
import { authRoutes } from "./routes/auth.js";
import { claimRoutes } from "./routes/claim.js";
import { accountDashboardRoutes } from "./routes/accountDashboard.js";
import { artifactRoutes } from "./routes/artifacts.js";
import { internalRoutes } from "./routes/internal.js";
import { seriesRoutes } from "./routes/series.js";
import { orderUpgradeRoutes } from "./routes/orderUpgrades.js";
import { supportRoutes } from "./routes/support.js";
import fastifyStatic from "@fastify/static";
import { resolve } from "path";
import { safeError } from "../utils/logSanitizer.js";
import { assertRedisAvailable } from "../infra/redis.js";
import { mkdir } from "node:fs/promises";
import cors from "@fastify/cors";
import { startMonitoringTicker } from "../orchestration/monitoringTicker.js";
import { assertVariationPools } from "../domain/story/variationPools.js";

const app = Fastify({ logger: true });

validateEnv();
assertVariationPools(env.NODE_ENV === "production");

function originFromUrl(value?: string | null) {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function parseAllowedOrigins() {
  const raw = env.ALLOWED_ORIGINS ?? "";
  const list = raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (list.length) return list;
  if (env.NODE_ENV !== "production") {
    return [
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "http://localhost:3001",
      "http://127.0.0.1:3001"
    ];
  }
  return [];
}

const apiOrigin = originFromUrl(env.APP_BASE_URL);
const siteOrigin = originFromUrl(env.SITE_URL ?? env.PUBLIC_BASE_URL);
const crossOrigin = Boolean(apiOrigin && siteOrigin && apiOrigin !== siteOrigin);
let allowedOrigins = parseAllowedOrigins();
if (allowedOrigins.length === 0 && !crossOrigin) {
  allowedOrigins = [apiOrigin, siteOrigin].filter((value): value is string => Boolean(value));
}
if (env.NODE_ENV === "production" && crossOrigin && allowedOrigins.length === 0) {
  throw new Error("ALLOWED_ORIGINS is required for cross-origin requests in production");
}

await app.register(cors, {
  origin: (origin: string | undefined, cb: (err: Error | null, allow?: any) => void) => {
    if (!origin) {
      cb(null, true);
      return;
    }
    if (allowedOrigins.includes(origin)) {
      cb(null, true);
      return;
    }
    cb(new Error("CORS not allowed"), false);
  },
  credentials: true,
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "content-type",
    "authorization",
    "x-dashboard-token",
    "x-internal-key",
    "x-odyssey-sim-secret",
    "x-odyssey-dev-secret"
  ]
} as any);

app.setErrorHandler((err, req, reply) => {
  console.error(
    JSON.stringify({
      event: "api.error",
      path: req.url,
      error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
    })
  );
  const message = String((err as any)?.message ?? "");
  if (message.includes("P1001") || message.includes("ECONNREFUSED") || message.includes("database")) {
    reply.code(503).send({ error: "Database unavailable" });
    return;
  }
  reply.code(500).send({ error: "Internal Server Error" });
});

await onboardingRoutes(app);
await assetRoutes(app);
await orderRoutes(app);
await checkoutRoutes(app);
await authRoutes(app);
await claimRoutes(app);
await seriesRoutes(app);
await accountDashboardRoutes(app);
await artifactRoutes(app);
await orderUpgradeRoutes(app);
await webhookRoutes(app);
await gelatoWebhookRoutes(app);
await workbookRoutes(app);
await dashboardRoutes(app);
await dataRoutes(app);
await supportRoutes(app);
await internalRoutes(app);
if (!env.EMAIL_SOLO_MODE) {
  startMonitoringTicker();
}

if (env.NODE_ENV !== "production" && env.DEV_TOOLS_ENABLED) {
  await app.register(devRoutes);
}

if (env.STORAGE_PROVIDER === "local") {
  await mkdir(env.STORAGE_LOCAL_DIR, { recursive: true });
  await app.register(fastifyStatic, {
    root: resolve(env.STORAGE_LOCAL_DIR),
    prefix: "/storage/"
  });
}

app.get("/healthz", async () => {
  await assertRedisAvailable();
  return { ok: true, redis: "ok" };
});

await assertRedisAvailable();

await app.listen({ port: env.PORT, host: "0.0.0.0" });
