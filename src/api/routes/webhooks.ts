import { FastifyInstance } from "fastify";
import fastifyRawBody from "fastify-raw-body";
import Stripe from "stripe";
import { env } from "../../infra/env.js";
import { markOrderPaid } from "../../orchestration/services/orders.js";
import { prisma } from "../../infra/prisma.js";
import { applyOrderUpgrade, type UpgradeCode } from "../../services/orderUpgrades.js";
import { checkRateLimitTokenBucket } from "../../infra/rateLimit.js";
import { incCounter } from "../../infra/observability.js";
import { getClientIp } from "../../utils/request.js";

const stripeClient = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: "2022-11-15" })
  : null;

export async function webhookRoutes(app: FastifyInstance) {
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET;
  if (!stripeClient || !webhookSecret) {
    app.log.warn("Stripe credentials not fully configured; webhook will be disabled");
    return;
  }

  await app.register(fastifyRawBody, {
    field: "rawBody",
    routes: ["POST /api/webhooks/stripe"],
    global: false,
    // Stripe signature requires the exact raw payload bytes.
    encoding: false,
    runFirst: true
  });

  app.post("/api/webhooks/stripe", { config: { rawBody: true } }, async (req, reply) => {
    const ip = getClientIp(req);
    const rate = await checkRateLimitTokenBucket({
      key: `webhook:stripe:${ip}`,
      limit: env.RATE_LIMIT_WEBHOOKS_PER_MIN ?? 60,
      windowSec: 60
    });
    if (!rate.ok) {
      incCounter("webhook_rate_limited", { provider: "stripe" });
      incCounter("webhook_fail", { provider: "stripe", status: 429 });
      reply.code(429).send({ error: "Too many requests" });
      return;
    }

    const sigHeader = req.headers["stripe-signature"];
    const sig = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;
    if (!sig) {
      const bad = await checkRateLimitTokenBucket({
        key: `webhook:stripe:bad:${ip}`,
        limit: env.RATE_LIMIT_WEBHOOKS_BAD_SIG_PER_MIN ?? 10,
        windowSec: env.RATE_LIMIT_WEBHOOKS_BAD_SIG_WINDOW_SEC ?? 600
      });
      if (!bad.ok) {
        incCounter("webhook_rate_limited", { provider: "stripe" });
        incCounter("webhook_fail", { provider: "stripe", status: 429 });
        reply.code(429).send({ error: "Too many invalid signatures" });
        return;
      }
      incCounter("webhook_invalid_signature", { provider: "stripe" });
      incCounter("webhook_fail", { provider: "stripe", status: 400 });
      reply.code(400).send({ error: "Missing stripe-signature header" });
      return;
    }

    const rawBody = req.rawBody as Buffer | string | undefined;
    if (!rawBody) {
      incCounter("webhook_fail", { provider: "stripe", status: 400 });
      reply.code(400).send({ error: "Raw body required" });
      return;
    }

    let event: Stripe.Event;
    try {
      event = stripeClient.webhooks.constructEvent(rawBody, sig, webhookSecret);
    } catch (err: any) {
      const bad = await checkRateLimitTokenBucket({
        key: `webhook:stripe:bad:${ip}`,
        limit: env.RATE_LIMIT_WEBHOOKS_BAD_SIG_PER_MIN ?? 10,
        windowSec: env.RATE_LIMIT_WEBHOOKS_BAD_SIG_WINDOW_SEC ?? 600
      });
      if (!bad.ok) {
        incCounter("webhook_rate_limited", { provider: "stripe" });
        incCounter("webhook_fail", { provider: "stripe", status: 429 });
        reply.code(429).send({ error: "Too many invalid signatures" });
        return;
      }
      incCounter("webhook_invalid_signature", { provider: "stripe" });
      incCounter("webhook_fail", { provider: "stripe", status: 400 });
      reply.code(400).send({ error: "Invalid signature" });
      return;
    }

    const session = event.data.object as Stripe.Checkout.Session;
    const sessionId = session.id;
    const prismaAny = prisma as any;
    const upgrade =
      event.type === "checkout.session.completed"
        ? await prismaAny.orderUpgrade.findFirst({
            where: { stripeSessionId: sessionId }
          })
        : null;
    const isUpgrade = Boolean(upgrade);
    const logMeta = {
      stripeEventId: event.id,
      stripeSessionId: sessionId,
      orderId: upgrade?.orderId ?? null,
      upgradeCode: upgrade?.upgradeCode ?? null
    };
    req.log.info(logMeta, "Stripe webhook received");

    const existingStripeEvent = await prisma.stripeEvent.findUnique({
      where: { id: event.id }
    });
    if (existingStripeEvent) {
      reply.send({ ok: true });
      return;
    }

    const stripeEvent = await prisma.stripeEventProcessed.upsert({
      where: { stripeEventId: event.id },
      update: {},
      create: { stripeEventId: event.id }
    });
    if (stripeEvent.processedAt) {
      reply.send({ ok: true });
      return;
    }

    const webhookRecord = await prisma.webhookEvent.upsert({
      where: { provider_eventId: { provider: "STRIPE", eventId: event.id } },
      update: {},
      create: {
        provider: "STRIPE",
        eventId: event.id,
        payloadJson: {
          type: event.type,
          stripeSessionId: sessionId,
          orderId: upgrade?.orderId ?? null,
          created: event.created
        }
      }
    });
    if (webhookRecord.processedAt) {
      reply.send({ ok: true });
      return;
    }

    let handledUpgrade = false;
    if (isUpgrade) {
      if (event.type === "checkout.session.completed" && upgrade) {
        if (upgrade.status !== "PAID") {
          await applyOrderUpgrade({
            orderId: upgrade.orderId,
            upgradeCode: upgrade.upgradeCode as UpgradeCode
          });
          await prismaAny.orderUpgrade.update({
            where: { id: upgrade.id },
            data: { status: "PAID" }
          });
          req.log.info(logMeta, "Order upgrade marked paid from webhook");
        }
      }
      handledUpgrade = true;
    }

    if (!handledUpgrade && event.type === "checkout.session.completed") {
      const order = await prisma.order.findFirst({
        where: { stripeCheckoutSessionId: sessionId }
      });
      if (!order) {
        req.log.warn(logMeta, "Order not found for Stripe session");
        reply.send({ ok: true });
        return;
      }
      const orderId = order.id as string;
      if (order.status !== "PENDING") {
        req.log.info({ ...logMeta, orderId, status: order.status }, "Order already processed");
        reply.send({ ok: true });
        return;
      }
      const payerEmail =
        session.customer_details?.email || session.customer_email || null;
      await markOrderPaid(orderId, { payerEmail: payerEmail ?? null });
      req.log.info({ ...logMeta, orderId }, "Order marked paid from webhook");
    }

    try {
      await prisma.stripeEvent.create({
        data: {
          id: event.id,
          type: event.type,
          processedAt: new Date()
        }
      });
    } catch {
      // Ignore duplicate inserts caused by concurrent webhook deliveries.
    }

    await prisma.webhookEvent.update({
      where: { id: webhookRecord.id },
      data: { processedAt: new Date() }
    });
    await prisma.stripeEventProcessed.update({
      where: { stripeEventId: event.id },
      data: { processedAt: new Date() }
    });

    reply.send({ ok: true });
  });
}
