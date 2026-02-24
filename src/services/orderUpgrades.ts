import { Prisma, type Order, type ShippingAddress } from "@prisma/client";
import { prisma } from "../infra/prisma.js";
import { submitPrintIfNeeded } from "../providers/print/print.js";

export const UPGRADE_PRICING_CENTS = {
  bookPdf: 799,
  bookPrint: 2490,
  workbookPdf: 699,
  packPrintBookWorkbookPdf: 3290,
  premiumPack: 3690
} as const;

export type OrderEntitlements = {
  hasBookPdf: boolean;
  hasBookPrint: boolean;
  hasWorkbookPdf: boolean;
  hasWorkbookPrint: boolean;
  hasCorrectionsPdf: boolean;
};

export type UpgradeCode =
  | "ADD_BOOK_PRINT"
  | "ADD_WORKBOOK_PDF"
  | "ADD_WORKBOOK_PRINT"
  | "UPGRADE_PREMIUM";

export type UpgradeOption = {
  upgradeCode: UpgradeCode;
  label: string;
  description: string;
  deltaPriceCents: number;
};

function readEntitlementsFromMetadata(order: any): Partial<OrderEntitlements> {
  const metadata = order?.metadata;
  if (!metadata || typeof metadata !== "object") return {};
  const entitlements = (metadata as any).entitlements;
  if (!entitlements || typeof entitlements !== "object") return {};
  return {
    hasBookPdf: Boolean((entitlements as any).hasBookPdf),
    hasBookPrint: Boolean((entitlements as any).hasBookPrint),
    hasWorkbookPdf: Boolean((entitlements as any).hasWorkbookPdf),
    hasWorkbookPrint: Boolean((entitlements as any).hasWorkbookPrint),
    hasCorrectionsPdf: Boolean((entitlements as any).hasCorrectionsPdf)
  };
}

export function getOrderEntitlements(order: any): OrderEntitlements {
  const explicit = readEntitlementsFromMetadata(order);
  const productType = String(order?.productType ?? "");
  const assets = (order?.assetsJson ?? {}) as Record<string, any>;
  const artifacts = Array.isArray(order?.artifacts) ? order.artifacts : [];

  let hasBookPdf =
    explicit.hasBookPdf ??
    (productType === "BOOK" || productType === "PACK");
  let hasWorkbookPdf =
    explicit.hasWorkbookPdf ??
    (productType === "WORKBOOK" || productType === "PACK");
  const hasBookPrint =
    explicit.hasBookPrint ??
    (Boolean(order?.printIncluded) && (productType === "BOOK" || productType === "PACK"));
  const hasWorkbookPrint =
    explicit.hasWorkbookPrint ??
    (Boolean(order?.printIncluded) && (productType === "WORKBOOK" || productType === "PACK"));
  let hasCorrectionsPdf = explicit.hasCorrectionsPdf ?? Boolean(order?.workbookCorrectionsJson);

  if (assets.bookPdfKey || order?.bookPdfUrl) hasBookPdf = true;
  if (assets.workbookPdfKey || order?.workbookPdfUrl) hasWorkbookPdf = true;
  if (assets.packPdfKey) {
    hasBookPdf = true;
    hasWorkbookPdf = true;
  }
  if (artifacts.some((a: any) => a.type === "PDF_BOOK")) hasBookPdf = true;
  if (artifacts.some((a: any) => a.type === "PDF_WORKBOOK")) hasWorkbookPdf = true;
  if (artifacts.some((a: any) => a.type === "PDF_CORRECTIONS")) hasCorrectionsPdf = true;

  if (hasBookPrint) hasBookPdf = true;
  if (hasWorkbookPrint) hasWorkbookPdf = true;

  return {
    hasBookPdf,
    hasBookPrint,
    hasWorkbookPdf,
    hasWorkbookPrint,
    hasCorrectionsPdf
  };
}

export function getAlreadyPaidTotalCents(entitlements: OrderEntitlements): number {
  if (entitlements.hasBookPrint && entitlements.hasWorkbookPrint) {
    return UPGRADE_PRICING_CENTS.premiumPack;
  }
  if (entitlements.hasBookPrint && entitlements.hasWorkbookPdf) {
    return UPGRADE_PRICING_CENTS.packPrintBookWorkbookPdf;
  }
  if (entitlements.hasBookPrint) {
    return UPGRADE_PRICING_CENTS.bookPrint;
  }
  if (entitlements.hasBookPdf && entitlements.hasWorkbookPdf) {
    return UPGRADE_PRICING_CENTS.bookPdf + UPGRADE_PRICING_CENTS.workbookPdf;
  }
  if (entitlements.hasBookPdf) return UPGRADE_PRICING_CENTS.bookPdf;
  if (entitlements.hasWorkbookPdf) return UPGRADE_PRICING_CENTS.workbookPdf;
  return 0;
}

function clampDelta(targetTotal: number, alreadyPaid: number) {
  return Math.max(0, targetTotal - alreadyPaid);
}

export function getAvailableUpgrades(entitlements: OrderEntitlements): UpgradeOption[] {
  const alreadyPaid = getAlreadyPaidTotalCents(entitlements);
  const upgrades: UpgradeOption[] = [];

  if (entitlements.hasBookPdf && !entitlements.hasBookPrint) {
    const targetTotal = entitlements.hasWorkbookPdf
      ? UPGRADE_PRICING_CENTS.packPrintBookWorkbookPdf
      : UPGRADE_PRICING_CENTS.bookPrint;
    upgrades.push({
      upgradeCode: "ADD_BOOK_PRINT",
      label: "Ajouter l’impression du livre",
      description: "Recevez la version imprimée du livre personnalisé.",
      deltaPriceCents: clampDelta(targetTotal, alreadyPaid)
    });
  }

  if (!entitlements.hasWorkbookPdf) {
    const targetTotal = entitlements.hasBookPrint
      ? UPGRADE_PRICING_CENTS.packPrintBookWorkbookPdf
      : UPGRADE_PRICING_CENTS.bookPdf + UPGRADE_PRICING_CENTS.workbookPdf;
    upgrades.push({
      upgradeCode: "ADD_WORKBOOK_PDF",
      label: "Ajouter le cahier PDF",
      description: "Activités ludiques et corrigés inclus.",
      deltaPriceCents: clampDelta(targetTotal, alreadyPaid)
    });
  }

  if (entitlements.hasWorkbookPdf && !entitlements.hasWorkbookPrint) {
    const targetTotal = UPGRADE_PRICING_CENTS.premiumPack;
    upgrades.push({
      upgradeCode: "ADD_WORKBOOK_PRINT",
      label: "Ajouter l’impression du cahier",
      description: "Le cahier imprimé en complément de votre pack.",
      deltaPriceCents: clampDelta(targetTotal, alreadyPaid)
    });
  }

  const premiumMissing =
    !entitlements.hasBookPdf ||
    !entitlements.hasWorkbookPdf ||
    !entitlements.hasBookPrint ||
    !entitlements.hasWorkbookPrint;
  if (premiumMissing) {
    upgrades.push({
      upgradeCode: "UPGRADE_PREMIUM",
      label: "Passer au Pack Premium",
      description: "Livre imprimé, cahier imprimé et tous les PDFs.",
      deltaPriceCents: clampDelta(UPGRADE_PRICING_CENTS.premiumPack, alreadyPaid)
    });
  }

  return upgrades.filter((upgrade) => upgrade.deltaPriceCents > 0);
}

export function applyUpgradeEntitlements(
  entitlements: OrderEntitlements,
  upgradeCode: UpgradeCode
): OrderEntitlements {
  const next = { ...entitlements };
  if (upgradeCode === "ADD_BOOK_PRINT") {
    next.hasBookPrint = true;
    next.hasBookPdf = true;
  }
  if (upgradeCode === "ADD_WORKBOOK_PDF") {
    next.hasWorkbookPdf = true;
    next.hasCorrectionsPdf = true;
  }
  if (upgradeCode === "ADD_WORKBOOK_PRINT") {
    next.hasWorkbookPrint = true;
    next.hasWorkbookPdf = true;
  }
  if (upgradeCode === "UPGRADE_PREMIUM") {
    next.hasBookPdf = true;
    next.hasBookPrint = true;
    next.hasWorkbookPdf = true;
    next.hasWorkbookPrint = true;
    next.hasCorrectionsPdf = true;
  }
  return next;
}

function mergeMetadata(order: any, entitlements: OrderEntitlements) {
  const metadata =
    order?.metadata && typeof order.metadata === "object"
      ? { ...(order.metadata as Record<string, any>) }
      : {};
  return {
    ...metadata,
    entitlements: { ...entitlements }
  };
}

function updateProgressSteps(
  current: unknown,
  printIncluded: boolean
): Record<string, unknown> | undefined {
  if (!printIncluded) return current as Record<string, unknown> | undefined;
  const base = current && typeof current === "object" ? { ...(current as Record<string, unknown>) } : {};
  if (!("print" in base) || base.print === "skipped") {
    base.print = "pending";
  }
  return base;
}

export async function applyOrderUpgrade(params: { orderId: string; upgradeCode: UpgradeCode }) {
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    include: { shippingAddress: true, printOrder: true }
  });
  if (!order) throw new Error("Order not found");

  const entitlements = getOrderEntitlements(order);
  const nextEntitlements = applyUpgradeEntitlements(entitlements, params.upgradeCode);
  const shouldEnablePrint = nextEntitlements.hasBookPrint || nextEntitlements.hasWorkbookPrint;
  const nextPrintIncluded = Boolean(order.printIncluded || shouldEnablePrint);

  const updated = await prisma.$transaction(async (tx) =>
    tx.order.update({
      where: { id: order.id },
      data: {
        metadata: mergeMetadata(order, nextEntitlements),
        printIncluded: nextPrintIncluded,
        progressSteps: updateProgressSteps(order.progressSteps, nextPrintIncluded) as
          | Prisma.InputJsonValue
          | undefined
      }
    })
  );

  if (nextPrintIncluded) {
    const shippingAddress = order.shippingAddress as ShippingAddress | null;
    const assets = (updated.assetsJson ?? {}) as Record<string, unknown>;
    try {
      await submitPrintIfNeeded({
        order: updated as Order,
        shippingAddress,
        bookPdfUrl: updated.bookPdfUrl,
        workbookPdfUrl: updated.workbookPdfUrl,
        bookPdfKey: typeof assets.bookPrintPdfKey === "string" ? assets.bookPrintPdfKey : (typeof assets.bookPdfKey === "string" ? assets.bookPdfKey : null),
        workbookPdfKey:
          typeof assets.workbookPrintPdfKey === "string"
            ? assets.workbookPrintPdfKey
            : (typeof assets.workbookPdfKey === "string" ? assets.workbookPdfKey : null)
      });
    } catch {
      // Print submission failures should not block entitlement updates.
    }
  }
}
