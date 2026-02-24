import Stripe from "stripe";
import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { env } from "../../infra/env.js";
import { checkoutSchema } from "../../domain/contracts/checkout.schema.js";
import { checkRateLimit } from "../../infra/rateLimit.js";
import { findOrderByNumber } from "../../services/orderLookup.js";
import { assignOrderNumber } from "../../services/orderNumberService.js";
import { markOrderPaid } from "../../orchestration/services/orders.js";

const stripe = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: "2022-11-15" })
  : null;

function toStripeSafeReference(value: string | null | undefined): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return raw.replace(/:/g, "-").slice(0, 200);
}

export async function checkoutRoutes(app: FastifyInstance) {
  const checkoutReturnBaseUrl =
    env.PUBLIC_SITE_URL ?? env.SITE_URL ?? env.APP_BASE_URL ?? "";
  async function safeMarkOrderPaid(orderId: string, req: any) {
    try {
      await markOrderPaid(orderId);
      return true;
    } catch (err) {
      req.log.warn(
        {
          event: "checkout_mark_paid_fallback",
          orderId,
          error: (err as Error)?.message ?? String(err)
        },
        "markOrderPaid failed; using local fallback"
      );
      await prisma.order.update({
        where: { id: orderId },
        data: { status: "PAID", errorCode: null, errorMessage: null }
      });
      return false;
    }
  }

  app.get("/api/pricing", async () => {
    return {
      ebookPrint: 29,
      workbookPrint: 39,
      packPrint: 49,
      currency: env.DEFAULT_CURRENCY ?? "EUR"
    };
  });

  app.post("/api/checkout", async (req, reply) => {
    const body = (req.body ?? {}) as {
      orderNumber?: string;
      orderId?: string;
      checkout?: unknown;
      consent?: {
        termsAccepted?: boolean;
        privacyAccepted?: boolean;
        marketingOptIn?: boolean;
        version?: string;
      };
      productType?: string;
      print?: unknown;
      printIncluded?: boolean;
      shippingAddress?: unknown;
      quantity?: number;
      locale?: string;
    };
    const orderNumber = body.orderNumber;
    if (!orderNumber && !body.orderId) {
      reply.code(400).send({ error: "orderNumber required" });
      return;
    }
    const ip = req.ip ?? "unknown";
    const perMin = await checkRateLimit({
      key: `checkout:min:${ip}`,
      limit: env.RATE_LIMIT_ORDERS_PER_MIN,
      windowSec: 60
    });
    const perDay = await checkRateLimit({
      key: `checkout:day:${ip}`,
      limit: env.RATE_LIMIT_ORDERS_PER_DAY,
      windowSec: 24 * 60 * 60
    });
    if (!perMin.ok || !perDay.ok) {
      reply.code(429).send({ error: "Rate limit exceeded" });
      return;
    }

    if (!checkoutReturnBaseUrl) {
      reply.code(500).send({ error: "SITE_URL/PUBLIC_SITE_URL/APP_BASE_URL not configured" });
      return;
    }

    const order =
      orderNumber
        ? await findOrderByNumber(orderNumber)
        : await prisma.order.findUnique({ where: { id: body.orderId } });
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (!(order as any).orderNumber) {
      await assignOrderNumber(order.id);
    }
    const onboardingSession = await prisma.onboardingSession.findUnique({
      where: { id: order.onboardingSessionId }
    });
    if (!onboardingSession?.consentAt) {
      reply.code(403).send({ error: "Parent consent required" });
      return;
    }

    const consentVersion =
      typeof body.consent?.version === "string" && body.consent.version.trim()
        ? body.consent.version.trim()
        : env.CONSENT_VERSION;
    const termsAccepted = body.consent?.termsAccepted === true;
    const privacyAccepted = body.consent?.privacyAccepted === true;
    const marketingOptIn = body.consent?.marketingOptIn === true;
    if (!termsAccepted || !privacyAccepted) {
      reply.code(400).send({ error: "Checkout consent required" });
      return;
    }
    const now = new Date();
    const marketingOptInValue = order.marketingOptIn || marketingOptIn;
    const consentUpdate = {
      termsAcceptedAt: order.termsAcceptedAt ?? now,
      termsVersion: order.termsVersion ?? consentVersion,
      privacyAcceptedAt: order.privacyAcceptedAt ?? now,
      privacyVersion: order.privacyVersion ?? consentVersion,
      marketingOptIn: marketingOptInValue,
      marketingOptInAt: order.marketingOptInAt ?? (marketingOptInValue ? now : null),
      marketingVersion: order.marketingVersion ?? consentVersion
    };

    let updated = false;
    if (body.checkout || body.print || body.shippingAddress || body.productType) {
      const checkoutPayload =
        body.checkout && typeof body.checkout === "object"
          ? checkoutSchema.safeParse(body.checkout)
          : checkoutSchema.safeParse({
              productType: body.productType,
              print:
                body.print ??
                (typeof body.printIncluded === "boolean"
                  ? { enabled: body.printIncluded, included: body.printIncluded }
                  : undefined),
              shippingAddress: body.shippingAddress,
              quantity: body.quantity,
              locale: body.locale
            });
      if (!checkoutPayload.success) {
        reply.code(400).send({ error: "Invalid checkout payload", issues: checkoutPayload.error.issues });
        return;
      }
      const checkout = checkoutPayload.data;
      const email = checkout.shippingAddress?.email;
      if (email) {
        const emailMin = await checkRateLimit({
          key: `checkout:min:email:${email.toLowerCase()}`,
          limit: env.RATE_LIMIT_ORDERS_PER_MIN,
          windowSec: 60
        });
        const emailDay = await checkRateLimit({
          key: `checkout:day:email:${email.toLowerCase()}`,
          limit: env.RATE_LIMIT_ORDERS_PER_DAY,
          windowSec: 24 * 60 * 60
        });
        if (!emailMin.ok || !emailDay.ok) {
          reply.code(429).send({ error: "Rate limit exceeded" });
          return;
        }
      }
      const normalizedProduct =
        checkout.productType === "EBOOK" ? "BOOK" : checkout.productType;
      if (normalizedProduct !== order.productType) {
        reply.code(409).send({ error: "Order productType mismatch" });
        return;
      }
      let shippingAddressId: string | null = order.shippingAddressId ?? null;
      if (checkout.shippingAddress) {
        const created = await prisma.shippingAddress.create({
          data: {
            firstName: checkout.shippingAddress.firstName,
            lastName: checkout.shippingAddress.lastName,
            email: checkout.shippingAddress.email,
            phone: checkout.shippingAddress.phone ?? null,
            address1: checkout.shippingAddress.address1,
            address2: checkout.shippingAddress.address2 ?? null,
            city: checkout.shippingAddress.city,
            postalCode: checkout.shippingAddress.postalCode,
            region: checkout.shippingAddress.region ?? null,
            countryCode: checkout.shippingAddress.countryCode
          }
        });
        shippingAddressId = created.id;
      }
      const progressSteps =
        order.progressSteps && typeof order.progressSteps === "object"
          ? {
              ...(order.progressSteps as Record<string, unknown>),
              print: checkout.print.included ? "pending" : "skipped"
            }
          : {
              text: "pending",
              images: order.productType === "WORKBOOK" ? "skipped" : "pending",
              layout: "pending",
              print: checkout.print.included ? "pending" : "skipped"
            };
      await prisma.order.update({
        where: { id: order.id },
        data: {
          ...consentUpdate,
          printIncluded: checkout.print.included,
          quantity: checkout.quantity,
          shippingAddressId,
          progressSteps
        }
      });
      updated = true;
    }
    if (!updated) {
      await prisma.order.update({
        where: { id: order.id },
        data: consentUpdate
      });
    }

    if (order.status !== "PENDING") {
      reply
        .code(409)
        .send({ error: "Order must be in PENDING status to create checkout" });
      return;
    }

    const simulatedCheckoutEnabled =
      env.NODE_ENV !== "production" && env.DEV_TOOLS_ENABLED && env.STRIPE_TEST_MODE;
    if (simulatedCheckoutEnabled) {
      await safeMarkOrderPaid(order.id, req);
      return {
        checkoutUrl: `${checkoutReturnBaseUrl}/status?orderNumber=${encodeURIComponent(
          (order as any).orderNumber ?? ""
        )}&sim=1`
      };
    }
    if (!stripe) {
      if (env.NODE_ENV !== "production" && env.DEV_TOOLS_ENABLED) {
        await safeMarkOrderPaid(order.id, req);
        return {
          checkoutUrl: `${checkoutReturnBaseUrl}/status?orderNumber=${encodeURIComponent(
            (order as any).orderNumber ?? ""
          )}&sim=1`
        };
      }
      reply.code(500).send({ error: "Stripe is not configured" });
      return;
    }

    const lineItems = env.STRIPE_PRICE_ID
      ? [{ price: env.STRIPE_PRICE_ID, quantity: 1 }]
      : [
          {
            price_data: {
              currency: env.STRIPE_CURRENCY,
              product_data: { name: env.STRIPE_PRODUCT_NAME },
              unit_amount: 990
            },
            quantity: 1
          }
        ];

    const stripeReference = toStripeSafeReference(
      (order as any).orderNumber ?? order.id
    );
    const stripeSession = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      line_items: lineItems,
      success_url: `${checkoutReturnBaseUrl}/success?orderNumber=${encodeURIComponent(
        (order as any).orderNumber ?? ""
      )}`,
      cancel_url: `${checkoutReturnBaseUrl}/cancel?orderNumber=${encodeURIComponent(
        (order as any).orderNumber ?? ""
      )}`,
      metadata: { orderNumber: (order as any).orderNumber ?? "" },
      client_reference_id: stripeReference
    });

    await prisma.order.update({
      where: { id: order.id },
      data: {
        stripeCheckoutSessionId: stripeSession.id,
        stripePaymentIntentId:
          typeof stripeSession.payment_intent === "string" ? stripeSession.payment_intent : null,
        paymentProvider: "STRIPE"
      }
    });

    if (!stripeSession.url) {
      reply.code(500).send({ error: "Stripe did not return a checkout URL" });
      return;
    }

    return { checkoutUrl: stripeSession.url };
  });
}
