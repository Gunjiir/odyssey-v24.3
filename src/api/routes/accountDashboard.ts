import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { getSessionUser } from "../auth/session.js";
import { getClaimContext, getClaimOrderId } from "../../services/claimAccess.js";
import { findOrderByNumber } from "../../services/orderLookup.js";
import { assignOrderNumber } from "../../services/orderNumberService.js";
import { getAvailableUpgrades, getOrderEntitlements } from "../../services/orderUpgrades.js";

function maskEmail(email?: string | null) {
  if (!email) return null;
  const [user, domain] = email.split("@");
  if (!domain) return null;
  const safeUser = user.length <= 2 ? `${user[0]}*` : `${user.slice(0, 2)}***`;
  const domainParts = domain.split(".");
  const domainName = domainParts[0] ?? "";
  const safeDomain =
    domainName.length <= 2 ? `${domainName[0]}*` : `${domainName.slice(0, 2)}***`;
  const domainSuffix = domainParts.slice(1).join(".");
  return `${safeUser}@${safeDomain}${domainSuffix ? `.${domainSuffix}` : ""}`;
}

function safeChildName(order: any) {
  const gen = order.generationInputJson as any;
  if (gen?.child?.name) return gen.child.name as string;
  const parent = order.parentOptions as any;
  const form = parent?.form ?? parent;
  if (form?.childName) return String(form.childName);
  return null;
}

function buildCorrections(order: any) {
  const payload = order.workbookCorrectionsJson ?? order.workbookJson ?? order.workbookPromptsJson;
  if (!payload) return [];
  const corrections = Array.isArray(payload) ? payload : Array.isArray((payload as any).corrections)
    ? (payload as any).corrections
    : [];
  return corrections.slice(-5).map((item: any) => ({
    page: item.page,
    correction: item.correction ?? ""
  }));
}

function hasPdfKey(order: any, key: string) {
  const assets = (order.assetsJson ?? {}) as Record<string, any>;
  return Boolean(assets[key]);
}

function buildDownloadLinks(orderNumber: string) {
  return {
    book: `/api/download/${orderNumber}/book`,
    workbook: `/api/download/${orderNumber}/workbook`,
    corrections: `/api/download/${orderNumber}/corrections`
  };
}

function buildAvailability(order: any, entitlements: ReturnType<typeof getOrderEntitlements>) {
  return {
    bookPdfAvailable: entitlements.hasBookPdf || hasPdfKey(order, "bookPdfKey"),
    workbookPdfAvailable: entitlements.hasWorkbookPdf || hasPdfKey(order, "workbookPdfKey"),
    correctionsPdfAvailable:
      entitlements.hasCorrectionsPdf || Boolean(order.workbookCorrectionsJson),
    packPdfAvailable: hasPdfKey(order, "packPdfKey")
  };
}

function resolveStage(order: any) {
  const steps = (order.progressSteps ?? {}) as Record<string, any>;
  if (order.status === "ERROR") return "error";
  if (steps.print === "running") return "print";
  if (steps.layout === "running") return "layout";
  if (steps.images === "running") return "images";
  if (steps.text === "running") return "text";
  if (order.status === "PRINTING" || order.status === "SHIPPED") return "print";
  if (order.status === "DONE") return "done";
  if (order.status === "GENERATING") return "generating";
  if (order.status === "QUEUED") return "queued";
  if (order.status === "PAID") return "paid";
  if (order.status === "PENDING") return "pending";
  return "unknown";
}

async function loadSeriesInfo(orderId: string) {
  const volume = await prisma.volume.findUnique({ where: { orderId } });
  if (!volume) return null;
  return { volumeNumber: volume.volumeNumber, totalVolumes: 6 };
}

function buildDashboardOrder(
  order: any,
  orderNumber: string | null,
  series?: { volumeNumber: number; totalVolumes: number } | null
) {
  const entitlements = getOrderEntitlements(order);
  const upgradesAvailable = getAvailableUpgrades(entitlements).length > 0;
  const resolvedNumber = orderNumber ?? "order";
  return {
    orderNumber,
    createdAt: order.createdAt,
    productType: order.productType,
    status: order.status,
    stage: resolveStage(order),
    payerEmail: maskEmail(order.payerEmail),
    download: buildDownloadLinks(resolvedNumber),
    series: series ?? null,
    upgradesAvailable,
    ...buildAvailability(order, entitlements)
  };
}

export async function accountDashboardRoutes(app: FastifyInstance) {
  app.get("/api/dashboard", async (req, reply) => {
    const user = await getSessionUser(req);
    if (user) {
      const where =
        user.email
          ? { OR: [{ userId: user.id }, { payerEmail: user.email }] }
          : { userId: user.id };
      const orders = await prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" }
      });
      const items = await Promise.all(
        orders.map(async (order) => {
          const orderNumber = (order as any).orderNumber ?? (await assignOrderNumber(order.id));
          const series = await loadSeriesInfo(order.id);
          return buildDashboardOrder(order, orderNumber ?? null, series);
        })
      );
      reply.send({ orders: items });
      return;
    }
    const claimOrderId = await getClaimOrderId(req);
    if (!claimOrderId) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const order = await prisma.order.findUnique({ where: { id: claimOrderId } });
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    const orderNumber = (order as any).orderNumber ?? (await assignOrderNumber(order.id));
    const series = await loadSeriesInfo(order.id);
    reply.send({
      orders: [buildDashboardOrder(order, orderNumber ?? null, series)]
    });
  });

  app.get("/api/dashboard/orders", async (req, reply) => {
    const user = await getSessionUser(req);
    if (user) {
      const where =
        user.email
          ? { OR: [{ userId: user.id }, { payerEmail: user.email }] }
          : { userId: user.id };
      const orders = await prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" }
      });
      const items = await Promise.all(
        orders.map(async (order) => {
          let orderNumber = (order as any).orderNumber ?? null;
          if (!orderNumber) {
            orderNumber = await assignOrderNumber(order.id);
          }
          const series = await loadSeriesInfo(order.id);
          return {
            orderNumber,
            productType: order.productType,
            status: order.status,
            createdAt: order.createdAt,
            childName: safeChildName(order),
            download: buildDownloadLinks(orderNumber ?? "order"),
            series
          };
        })
      );
      reply.send({ orders: items });
      return;
    }
    const claim = await getClaimContext(req);
    if (!claim) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const order = await prisma.order.findUnique({ where: { id: claim.orderId } });
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    let orderNumber = (order as any).orderNumber ?? null;
    if (!orderNumber) {
      orderNumber = await assignOrderNumber(order.id);
    }
    const series = await loadSeriesInfo(order.id);
    reply.send({
      orders: [
        {
          orderNumber,
          productType: order.productType,
          status: order.status,
          createdAt: order.createdAt,
          childName: safeChildName(order),
          download: buildDownloadLinks(orderNumber ?? "order"),
          series
        }
      ]
    });
  });

  app.get("/api/dashboard/orders/:orderNumber", async (req, reply) => {
    const user = await getSessionUser(req);
    const orderNumber = (req.params as { orderNumber: string }).orderNumber;
    let order = null as any;
    if (user) {
      order = await findOrderByNumber(orderNumber, {
        include: { printOrder: true }
      });
      if (!order) {
        reply.code(404).send({ error: "Order not found" });
        return;
      }
      const allowed =
        order.userId === user.id ||
        (user.email && order.payerEmail && order.payerEmail.toLowerCase() === user.email.toLowerCase());
      if (!allowed) {
        reply.code(404).send({ error: "Order not found" });
        return;
      }
    } else {
      const claim = await getClaimContext(req);
      if (!claim) {
        reply.code(401).send({ error: "Auth required" });
        return;
      }
      order = await findOrderByNumber(orderNumber, {
        include: { printOrder: true }
      });
      if (!order) {
        reply.code(404).send({ error: "Order not found" });
        return;
      }
      if (order.id !== claim.orderId) {
        reply.code(401).send({ error: "Auth required" });
        return;
      }
    }
    let resolvedOrderNumber = (order as any).orderNumber ?? null;
    if (!resolvedOrderNumber) {
      resolvedOrderNumber = await assignOrderNumber(order.id);
    }
    const artifacts = await prisma.artifact.findMany({
      where: { orderId: order.id, type: { in: ["PDF_BOOK", "PDF_WORKBOOK", "PDF_CORRECTIONS"] } },
      orderBy: { createdAt: "desc" }
    });
    const hasBook = hasPdfKey(order, "bookPdfKey") || artifacts.some((a) => a.type === "PDF_BOOK");
    const hasWorkbook =
      hasPdfKey(order, "workbookPdfKey") || artifacts.some((a) => a.type === "PDF_WORKBOOK");
    const hasCorrections = artifacts.some((a) => a.type === "PDF_CORRECTIONS");
    const hasPack = hasPdfKey(order, "packPdfKey");
    const series = await loadSeriesInfo(order.id);
    reply.send({
      orderNumber: resolvedOrderNumber,
      productType: order.productType,
      status: order.status,
      createdAt: order.createdAt,
      series,
      bookPdfAvailable: hasBook,
      activityPdfAvailable: hasWorkbook,
      correctionsPdfAvailable: hasCorrections,
      packPdfAvailable: hasPack,
      download: buildDownloadLinks(resolvedOrderNumber ?? "order"),
      printStatus: order.printStatus ?? null,
      trackingUrl: order.trackingUrl ?? order.printOrder?.trackingUrl ?? null,
      corrections: buildCorrections(order)
    });
  });
}
