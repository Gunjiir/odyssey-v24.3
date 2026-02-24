import { createHash } from "crypto";
import { Prisma, type Order, type ShippingAddress } from "@prisma/client";
import { prisma } from "../../infra/prisma.js";
import { env } from "../../infra/env.js";
import { createStorageProvider } from "../storage.js";
import { getGelatoClient } from "./integrations/gelato/index.js";
import { buildGelatoItems } from "./integrations/gelato/catalog.js";

const GELATO_STUCK_HOURS = 6;
const GELATO_STUCK_SWEEP_LIMIT = 25;
const GELATO_URL_TTL_SECONDS = Math.max(86400, env.SIGNED_URL_TTL_SECONDS);

type PrintSubmitParams = {
  order: Order;
  shippingAddress: ShippingAddress | null;
  bookPdfUrl?: string | null;
  workbookPdfUrl?: string | null;
  bookPdfKey?: string | null;
  workbookPdfKey?: string | null;
  force?: boolean;
};

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function requestHash(payload: unknown): string {
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}

function createDefaultStorageProvider() {
  const localBase =
    env.STORAGE_PUBLIC_BASE_URL || env.APP_BASE_URL || `http://localhost:${env.PORT}`;
  const storageBase = env.STORAGE_PROVIDER === "s3" ? env.S3_PUBLIC_BASE_URL : localBase;
  return createStorageProvider({
    provider: env.STORAGE_PROVIDER,
    localDir: env.STORAGE_LOCAL_DIR,
    publicBaseUrl: storageBase ?? localBase,
    s3:
      env.STORAGE_PROVIDER === "s3"
        ? {
            endpoint: env.S3_ENDPOINT ?? "",
            region: env.S3_REGION ?? "",
            bucket: env.S3_BUCKET ?? "",
            accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
            secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
            forcePathStyle: env.S3_FORCE_PATH_STYLE
          }
        : undefined
  });
}

async function resolvePrintFileUrl(params: {
  storage: ReturnType<typeof createStorageProvider>;
  directUrl?: string | null;
  storageKey?: string | null;
}): Promise<{ url: string | null; expiresAt: string | null }> {
  const directUrl = String(params.directUrl ?? "").trim() || null;
  const storageKey = String(params.storageKey ?? "").trim() || null;

  if (env.USE_SIGNED_URLS && storageKey && params.storage.getSignedUrl) {
    const signed = await params.storage.getSignedUrl(storageKey, GELATO_URL_TTL_SECONDS);
    if (signed) {
      return {
        url: signed,
        expiresAt: new Date(Date.now() + GELATO_URL_TTL_SECONDS * 1000).toISOString()
      };
    }
  }

  if (directUrl) {
    return { url: directUrl, expiresAt: null };
  }
  if (storageKey) {
    return { url: params.storage.getPublicUrl(storageKey), expiresAt: null };
  }
  return { url: null, expiresAt: null };
}

function mergeFulfillmentMetadata(params: {
  metadata: unknown;
  updates: Record<string, unknown>;
  fulfillmentUpdates?: Record<string, unknown>;
}): Prisma.InputJsonValue {
  const root = asRecord(params.metadata);
  const fulfillment = asRecord(root.fulfillment);
  const gelato = asRecord(fulfillment.gelato);
  return {
    ...root,
    fulfillment: {
      ...fulfillment,
      ...(params.fulfillmentUpdates ?? {}),
      gelato: {
        ...gelato,
        ...params.updates
      }
    }
  } as Prisma.InputJsonValue;
}

async function flagStuckPrintIfNeeded(
  order: Pick<Order, "id" | "metadata" | "links">,
  printOrder: { updatedAt: Date; status: string } | null
) {
  if (!printOrder) return;
  if (printOrder.status !== "SUBMITTED" && printOrder.status !== "IN_PRODUCTION") return;
  const now = Date.now();
  const metadata = asRecord(order.metadata);
  const fulfillment = asRecord(metadata.fulfillment);
  const gelato = asRecord(fulfillment.gelato);
  const lastWebhookAt = String(gelato.lastWebhookAt ?? "").trim();
  const submittedAt = String(gelato.submittedToGelatoAt ?? "").trim();
  const refIso = lastWebhookAt || submittedAt || printOrder.updatedAt.toISOString();
  const refTs = Date.parse(refIso);
  if (!Number.isFinite(refTs)) return;
  if (now - refTs < GELATO_STUCK_HOURS * 60 * 60 * 1000) return;

  await prisma.order.update({
    where: { id: order.id },
    data: {
      metadata: mergeFulfillmentMetadata({
        metadata: order.metadata,
        updates: {
          needsAttention: true,
          needsAttentionAt: new Date(now).toISOString(),
          needsAttentionReason: "NO_GELATO_WEBHOOK",
          expectedWebhookBy: new Date(refTs + GELATO_STUCK_HOURS * 60 * 60 * 1000).toISOString()
        }
      }),
      links: {
        ...asRecord(order.links),
        printStatus: "NEEDS_ATTENTION"
      } as Prisma.InputJsonValue
    }
  });
  console.warn(
    JSON.stringify({
      event: "gelato_stuck_flagged",
      orderId: order.id,
      printOrderStatus: printOrder.status
    })
  );
}

export async function sweepStuckGelatoOrders(limit = GELATO_STUCK_SWEEP_LIMIT) {
  const candidates = await prisma.order.findMany({
    where: {
      printIncluded: true,
      printStatus: { in: ["SUBMITTED", "IN_PRODUCTION"] },
      printOrder: { isNot: null }
    },
    include: { printOrder: true },
    orderBy: { updatedAt: "asc" },
    take: Math.max(1, limit)
  });
  for (const order of candidates) {
    await flagStuckPrintIfNeeded(order, order.printOrder);
  }
}

export async function submitPrintIfNeeded(params: PrintSubmitParams) {
  const { shippingAddress, force } = params;
  if (!force && !env.PRINT_ENABLED) {
    return { skipped: true };
  }

  const currentOrder = await prisma.order.findUnique({
    where: { id: params.order.id },
    include: { printOrder: true }
  });
  if (!currentOrder) {
    throw new Error("Order not found for print submission");
  }

  if (!currentOrder.printIncluded) {
    return { skipped: true };
  }

  if (!force && currentOrder.printOrder) {
    await flagStuckPrintIfNeeded(currentOrder, currentOrder.printOrder);
    return { skipped: true, printOrderId: currentOrder.printOrder.id };
  }

  if (!shippingAddress) {
    throw new Error("Shipping address missing for print");
  }

  const storage = createDefaultStorageProvider();
  const bookFile = await resolvePrintFileUrl({
    storage,
    directUrl: params.bookPdfUrl,
    storageKey: params.bookPdfKey
  });
  const workbookFile = await resolvePrintFileUrl({
    storage,
    directUrl: params.workbookPdfUrl,
    storageKey: params.workbookPdfKey
  });

  const items = buildGelatoItems({
    productType: currentOrder.productType,
    bookPdfUrl: bookFile.url,
    workbookPdfUrl: workbookFile.url,
    quantity: currentOrder.quantity ?? 1
  });
  if (!items.length) {
    throw new Error("No printable items for order");
  }

  const payload = {
    orderReferenceId: currentOrder.id,
    customerReferenceId: shippingAddress.email ?? currentOrder.id,
    items,
    shippingAddress: {
      firstName: shippingAddress.firstName,
      lastName: shippingAddress.lastName,
      email: shippingAddress.email,
      phone: shippingAddress.phone ?? undefined,
      address1: shippingAddress.address1,
      address2: shippingAddress.address2 ?? undefined,
      city: shippingAddress.city,
      postalCode: shippingAddress.postalCode,
      region: shippingAddress.region ?? undefined,
      countryCode: shippingAddress.countryCode
    },
    currency: env.DEFAULT_CURRENCY,
    locale: "fr"
  };

  const fulfillmentMeta = asRecord(asRecord(currentOrder.metadata).fulfillment);
  const gelatoMeta = asRecord(fulfillmentMeta.gelato);
  const payloadHash = requestHash(payload);
  const existingOrderId = String(
    gelatoMeta.gelatoOrderId ??
      currentOrder.gelatoOrderReferenceId ??
      currentOrder.printOrder?.providerOrderId ??
      ""
  ).trim();
  if (!force && existingOrderId) {
    await flagStuckPrintIfNeeded(currentOrder, currentOrder.printOrder);
    return { skipped: true, providerOrderId: existingOrderId };
  }

  const gelato = getGelatoClient();
  const startedAt = new Date();

  let response: { id: string; status?: string } | null = null;
  let lastError: unknown = null;
  try {
    response = await gelato.createOrder(payload as any, {
      idempotencyKey: `odyssey:${currentOrder.id}:${currentOrder.productType}:v1`
    });
  } catch (err) {
    lastError = err;
  }

  if (!response) {
    await prisma.order.update({
      where: { id: currentOrder.id },
      data: {
        status: "ERROR",
        printStatus: "FAILED",
        errorCode: "GELATO_FAILED",
        errorMessage: "Gelato submission failed",
        metadata: mergeFulfillmentMetadata({
          metadata: currentOrder.metadata,
          updates: {
            gelatoRequestHash: payloadHash,
            gelatoStatus: "FAILED",
            lastStatus: "FAILED",
            lastError: String((lastError as any)?.message ?? lastError ?? "unknown_error"),
            lastEventAt: new Date().toISOString()
          }
        }),
        links: {
          ...asRecord(currentOrder.links),
          printStatus: "PRINT_FAILED"
        } as Prisma.InputJsonValue
      }
    });
    return { skipped: false, failed: true, error: String((lastError as any)?.message ?? lastError) };
  }

  const printOrder = await prisma.printOrder.upsert({
    where: { orderId: currentOrder.id },
    update: {
      providerOrderId: response.id,
      providerReferenceId: currentOrder.id,
      status: "SUBMITTED"
    },
    create: {
      orderId: currentOrder.id,
      provider: "GELATO",
      providerOrderId: response.id,
      providerReferenceId: currentOrder.id,
      status: "SUBMITTED"
    }
  });

  const nowIso = new Date().toISOString();
  await prisma.order.update({
    where: { id: currentOrder.id },
    data: {
      status: "PRINTING",
      printStatus: "SUBMITTED",
      gelatoOrderReferenceId: response.id,
      metadata: mergeFulfillmentMetadata({
        metadata: currentOrder.metadata,
        updates: {
          gelatoOrderId: response.id,
          gelatoRequestHash: payloadHash,
          gelatoStatus: "CREATED",
          submittedToGelatoAt: startedAt.toISOString(),
          gelatoCreatedAt: nowIso,
          lastStatus: "CREATED",
          lastEventAt: nowIso,
          printFiles: {
            bookPdfUrl: bookFile.url,
            workbookPdfUrl: workbookFile.url,
            createdAt: nowIso,
            expiresAt: bookFile.expiresAt ?? workbookFile.expiresAt ?? null
          },
          lastGelatoResponse: {
            id: response.id,
            status: response.status ?? null
          }
        },
        fulfillmentUpdates: {
          printFiles: {
            bookPdfUrl: bookFile.url,
            workbookPdfUrl: workbookFile.url,
            createdAt: nowIso,
            expiresAt: bookFile.expiresAt ?? workbookFile.expiresAt ?? null
          }
        }
      }),
      links: {
        ...asRecord(currentOrder.links),
        printStatus: "PRINT_SENT"
      } as Prisma.InputJsonValue
    }
  });
  console.log(
    JSON.stringify({
      event: "gelato_order_created",
      orderId: currentOrder.id,
      gelatoOrderId: response.id,
      productType: currentOrder.productType
    })
  );

  return { skipped: false, printOrderId: printOrder.id, providerOrderId: response.id };
}
