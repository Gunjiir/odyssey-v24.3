import { FastifyInstance } from "fastify";
import Stripe from "stripe";
import { prisma } from "../../infra/prisma.js";
import { env } from "../../infra/env.js";
import { getSessionUser } from "../auth/session.js";
import { getClaimContext } from "../../services/claimAccess.js";
import { findOrderByNumber } from "../../services/orderLookup.js";
import {
  applyOrderUpgrade,
  getAvailableUpgrades,
  getOrderEntitlements,
  type UpgradeCode
} from "../../services/orderUpgrades.js";

const stripe = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: "2022-11-15" })
  : null;

async function resolveOrderRef(orderRef: string) {
  const byNumber = await findOrderByNumber(orderRef);
  if (byNumber) return byNumber;
  return null;
}

async function loadOrderForAccess(req: any, orderRef: string, reply: any) {
  const user = await getSessionUser(req);
  const order = await resolveOrderRef(orderRef);
  if (!order) {
    reply.code(404).send({ error: "Order not found" });
    return null;
  }
  if (user) {
    const allowed =
      order.userId === user.id ||
      (user.email && order.payerEmail && order.payerEmail.toLowerCase() === user.email.toLowerCase());
    if (!allowed) {
      reply.code(404).send({ error: "Order not found" });
      return null;
    }
    return order;
  }

  const claim = await getClaimContext(req);
  if (!claim) {
    reply.code(401).send({ error: "Auth required" });
    return null;
  }
  if (claim.orderId !== order.id) {
    reply.code(401).send({ error: "Auth required" });
    return null;
  }
  return order;
}

function resolveBaseUrl(req: any) {
  if (env.APP_BASE_URL) return env.APP_BASE_URL;
  const protoHeader = req.headers?.["x-forwarded-proto"];
  const proto = Array.isArray(protoHeader) ? protoHeader[0] : protoHeader;
  const protocol = proto || req.protocol || "http";
  const host = req.headers?.host ?? "localhost:3000";
  return `${protocol}://${host}`;
}

export async function orderUpgradeRoutes(app: FastifyInstance) {
  app.get("/api/orders/:id/upgrade-options", async (req, reply) => {
    const orderRef = (req.params as { id: string }).id;
    const order = await loadOrderForAccess(req, orderRef, reply);
    if (!order) return;

    const entitlements = getOrderEntitlements(order);
    const availableUpgrades = getAvailableUpgrades(entitlements);
    reply.send({ entitlements, availableUpgrades });
  });

  app.post("/api/orders/:id/upgrade-checkout", async (req, reply) => {
    const orderRef = (req.params as { id: string }).id;
    const order = await loadOrderForAccess(req, orderRef, reply);
    if (!order) return;

    const body = (req.body ?? {}) as { upgradeCode?: UpgradeCode };
    if (!body.upgradeCode) {
      reply.code(400).send({ error: "upgradeCode required" });
      return;
    }

    const entitlements = getOrderEntitlements(order);
    const availableUpgrades = getAvailableUpgrades(entitlements);
    const upgrade = availableUpgrades.find((item) => item.upgradeCode === body.upgradeCode);
    if (!upgrade) {
      reply.code(400).send({ error: "Upgrade not available" });
      return;
    }

    if (!stripe) {
      if (env.NODE_ENV === "production") {
        reply.code(500).send({ error: "Stripe is not configured" });
        return;
      }
      const prismaAny = prisma as any;
      await prismaAny.orderUpgrade.create({
        data: {
          orderId: order.id,
          upgradeCode: upgrade.upgradeCode,
          amountCents: upgrade.deltaPriceCents,
          stripeSessionId: null,
          status: "PAID"
        }
      });
      await applyOrderUpgrade({ orderId: order.id, upgradeCode: upgrade.upgradeCode });
      const checkoutRef = order.orderNumber ?? order.id;
      reply.send({ checkoutUrl: `/orders/${checkoutRef}/upgrade?success=1&sim=1` });
      return;
    }

    const checkoutRef = order.orderNumber ?? order.id;
    const baseUrl = resolveBaseUrl(req);
    const stripeSession = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency: env.STRIPE_CURRENCY,
            product_data: { name: upgrade.label },
            unit_amount: upgrade.deltaPriceCents
          },
          quantity: 1
        }
      ],
      success_url: `${baseUrl}/orders/${checkoutRef}/upgrade?success=1`,
      cancel_url: `${baseUrl}/orders/${checkoutRef}/upgrade?canceled=1`,
      metadata: {
        orderId: order.id,
        upgradeCode: upgrade.upgradeCode,
        upgradeType: "ORDER_UPGRADE"
      },
      client_reference_id: order.id
    });

    const prismaAny = prisma as any;
    await prismaAny.orderUpgrade.create({
      data: {
        orderId: order.id,
        upgradeCode: upgrade.upgradeCode,
        amountCents: upgrade.deltaPriceCents,
        stripeSessionId: stripeSession.id,
        status: "PENDING"
      }
    });

    if (!stripeSession.url) {
      reply.code(500).send({ error: "Stripe did not return a checkout URL" });
      return;
    }

    reply.send({ checkoutUrl: stripeSession.url });
  });
}
