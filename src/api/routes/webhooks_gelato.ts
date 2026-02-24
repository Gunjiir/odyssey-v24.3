import { createHash, createHmac, timingSafeEqual } from "crypto";
import type { OrderStatus, Prisma, PrintStatus } from "@prisma/client";
import { FastifyInstance } from "fastify";
import fastifyRawBody from "fastify-raw-body";
import { z } from "zod";
import { env } from "../../infra/env.js";
import { prisma } from "../../infra/prisma.js";

const trackingSchema = z
  .object({
    url: z.string().optional(),
    number: z.string().optional(),
    carrier: z.string().optional()
  })
  .strict();

const webhookSchema = z
  .object({
    id: z.string().optional(),
    eventId: z.string().optional(),
    event: z.string(),
    orderId: z.string().optional(),
    orderReferenceId: z.string(),
    status: z.string(),
    createdAt: z.union([z.string(), z.number()]).optional(),
    tracking: trackingSchema.optional()
  })
  .passthrough();

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function mapStatus(status: string): PrintStatus {
  const normalized = status.toUpperCase();
  if (normalized.includes("DELIVERED")) return "DELIVERED";
  if (normalized.includes("SHIPPED") || normalized.includes("TRANSIT")) return "SHIPPED";
  if (normalized.includes("FAILED") || normalized.includes("ERROR") || normalized.includes("CANCEL")) {
    return "FAILED";
  }
  if (normalized.includes("PRODUCTION") || normalized.includes("PROCESS")) return "IN_PRODUCTION";
  if (normalized.includes("SUBMITTED") || normalized.includes("CREATED")) return "SUBMITTED";
  return "IN_PRODUCTION";
}

function resolveEventIso(value: string | number | undefined, fallbackIso: string): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const dt = new Date(ms);
    if (Number.isFinite(dt.getTime())) return dt.toISOString();
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed) {
      const numeric = Number(trimmed);
      if (Number.isFinite(numeric)) {
        const ms = numeric > 1e12 ? numeric : numeric * 1000;
        const dt = new Date(ms);
        if (Number.isFinite(dt.getTime())) return dt.toISOString();
      }
      const dt = new Date(trimmed);
      if (Number.isFinite(dt.getTime())) return dt.toISOString();
    }
  }
  return fallbackIso;
}

function mapOrderStatus(current: OrderStatus, printStatus: PrintStatus): OrderStatus {
  if (printStatus === "FAILED") return "ERROR";
  if (printStatus === "SHIPPED" || printStatus === "DELIVERED") return "SHIPPED";
  if (printStatus === "SUBMITTED" || printStatus === "IN_PRODUCTION") {
    return current === "DONE" || current === "PRINTING" ? "PRINTING" : current;
  }
  return current;
}

function toBuffer(input: string | Buffer): Buffer {
  return Buffer.isBuffer(input) ? input : Buffer.from(input);
}

function extractSignature(headerValue: string): string[] {
  const chunks = headerValue.split(",").map((part) => part.trim()).filter(Boolean);
  const values: string[] = [];
  for (const chunk of chunks) {
    if (chunk.includes("=")) {
      const [, raw] = chunk.split("=", 2);
      values.push(raw.trim());
      continue;
    }
    values.push(chunk);
  }
  return values.filter(Boolean);
}

function secureEquals(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left);
  const rightBuf = Buffer.from(right);
  if (leftBuf.length !== rightBuf.length) return false;
  return timingSafeEqual(leftBuf, rightBuf);
}

function verifyWebhookSignature(params: {
  secret: string;
  rawBody: Buffer | string;
  signatureHeader: string;
}) {
  const payload = toBuffer(params.rawBody);
  const expectedHex = createHmac("sha256", params.secret).update(payload).digest("hex");
  const expectedBase64 = createHmac("sha256", params.secret).update(payload).digest("base64");
  const candidates = extractSignature(params.signatureHeader);
  return candidates.some((candidate) => {
    const normalized = candidate.trim();
    return secureEquals(normalized, expectedHex) || secureEquals(normalized, expectedBase64);
  });
}

function buildEventKey(payload: z.infer<typeof webhookSchema>) {
  const explicit = String(payload.eventId ?? payload.id ?? "").trim();
  if (explicit) return explicit;
  const material = JSON.stringify({
    event: payload.event,
    status: payload.status,
    orderReferenceId: payload.orderReferenceId,
    orderId: payload.orderId ?? null,
    createdAt: payload.createdAt ?? null,
    tracking: payload.tracking ?? null
  });
  return createHash("sha256").update(material).digest("hex");
}

export async function gelatoWebhookRoutes(app: FastifyInstance) {
  await app.register(fastifyRawBody, {
    field: "rawBody",
    routes: ["POST /api/webhooks/gelato"],
    global: false,
    encoding: false,
    runFirst: true
  });

  app.post("/api/webhooks/gelato", { config: { rawBody: true } }, async (req, reply) => {
    if (env.GELATO_WEBHOOK_SECRET) {
      const headerValue =
        (Array.isArray(req.headers["x-gelato-signature"])
          ? req.headers["x-gelato-signature"][0]
          : req.headers["x-gelato-signature"]) ||
        (Array.isArray(req.headers["gelato-signature"])
          ? req.headers["gelato-signature"][0]
          : req.headers["gelato-signature"]) ||
        (Array.isArray(req.headers["x-webhook-signature"])
          ? req.headers["x-webhook-signature"][0]
          : req.headers["x-webhook-signature"]);
      const rawBody = req.rawBody as Buffer | string | undefined;
      if (!headerValue || !rawBody) {
        reply.code(401).send({ error: "Invalid signature" });
        return;
      }
      const isValid = verifyWebhookSignature({
        secret: env.GELATO_WEBHOOK_SECRET,
        rawBody,
        signatureHeader: headerValue
      });
      if (!isValid) {
        reply.code(401).send({ error: "Invalid signature" });
        return;
      }
    }

    const parsed = webhookSchema.safeParse(req.body);
    if (!parsed.success) {
      reply.code(400).send({ error: "Invalid webhook payload", issues: parsed.error.issues });
      return;
    }

    const event = parsed.data;
    const eventKey = buildEventKey(event);
    const webhookRecord = await prisma.webhookEvent.upsert({
      where: { provider_eventId: { provider: "GELATO", eventId: eventKey } },
      update: {},
      create: {
        provider: "GELATO",
        eventId: eventKey,
        payloadJson: event as Prisma.InputJsonValue
      }
    });
    if (webhookRecord.processedAt) {
      reply.send({ ok: true });
      return;
    }

    const order = await prisma.order.findUnique({
      where: { id: event.orderReferenceId }
    });
    if (!order) {
      await prisma.webhookEvent.update({
        where: { id: webhookRecord.id },
        data: { processedAt: new Date() }
      });
      reply.send({ ok: true });
      return;
    }

    const printStatus = mapStatus(event.status);
    const tracking = event.tracking ?? {};
    const nowIso = new Date().toISOString();
    const eventAtIso = resolveEventIso(event.createdAt, nowIso);
    const metadata = asRecord(order.metadata);
    const fulfillment = asRecord(metadata.fulfillment);
    const gelato = asRecord(fulfillment.gelato);
    const existingEvents = Array.isArray(gelato.events) ? gelato.events : [];
    const nextEvents = [
      ...existingEvents,
      {
        id: eventKey,
        type: event.event,
        status: event.status,
        at: eventAtIso
      }
    ].slice(-20);
    const previousStatus = order.printStatus;
    const nextOrderStatus = mapOrderStatus(order.status, printStatus);

    await prisma.printOrder.upsert({
      where: { orderId: order.id },
      update: {
        providerOrderId: event.orderId ?? undefined,
        providerReferenceId: event.orderReferenceId,
        status: printStatus,
        trackingUrl: tracking.url ?? undefined,
        trackingNumber: tracking.number ?? undefined,
        carrier: tracking.carrier ?? undefined,
        lastEventJson: event as Prisma.InputJsonValue,
        errorCode: printStatus === "FAILED" ? "GELATO_FAILED" : undefined,
        errorMessage: printStatus === "FAILED" ? "Gelato reported failure" : undefined
      },
      create: {
        orderId: order.id,
        provider: "GELATO",
        providerOrderId: event.orderId ?? `gelato_${order.id}`,
        providerReferenceId: event.orderReferenceId,
        status: printStatus,
        trackingUrl: tracking.url ?? undefined,
        trackingNumber: tracking.number ?? undefined,
        carrier: tracking.carrier ?? undefined,
        lastEventJson: event as Prisma.InputJsonValue,
        errorCode: printStatus === "FAILED" ? "GELATO_FAILED" : undefined,
        errorMessage: printStatus === "FAILED" ? "Gelato reported failure" : undefined
      }
    });

    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: nextOrderStatus,
        printStatus,
        trackingUrl: tracking.url ?? null,
        errorCode: printStatus === "FAILED" ? "GELATO_FAILED" : null,
        errorMessage: printStatus === "FAILED" ? "Gelato reported failure" : null,
        metadata: {
          ...metadata,
          fulfillment: {
            ...fulfillment,
            gelato: {
              ...gelato,
              gelatoOrderId: event.orderId ?? gelato.gelatoOrderId ?? order.gelatoOrderReferenceId ?? null,
              gelatoStatus: printStatus,
              lastStatus: printStatus,
              lastProviderStatus: event.status,
              lastEventType: event.event,
              lastEventAt: eventAtIso,
              lastWebhookAt: nowIso,
              events: nextEvents
            }
          }
        } as Prisma.InputJsonValue
      }
    });

    await prisma.webhookEvent.update({
      where: { id: webhookRecord.id },
      data: { processedAt: new Date() }
    });
    req.log.info(
      {
        event: "gelato_webhook_status_transition",
        orderId: order.id,
        gelatoOrderId: event.orderId ?? gelato.gelatoOrderId ?? order.gelatoOrderReferenceId ?? null,
        previousStatus,
        nextStatus: printStatus
      },
      "Gelato webhook processed"
    );

    reply.send({ ok: true });
  });
}
