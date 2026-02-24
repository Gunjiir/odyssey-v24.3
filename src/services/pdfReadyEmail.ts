import { prisma } from "../infra/prisma.js";
import { env } from "../infra/env.js";
import { ensureClaimToken, buildClaimUrl } from "../orchestration/services/claim.js";
import { assignOrderNumber } from "./orderNumberService.js";
import { sendEmailTemplate } from "./transactionalEmail.js";

async function hasReadyPdf(orderId: string, order: any) {
  const assets = (order.assetsJson ?? {}) as Record<string, any>;
  if (assets.bookPdfKey) return true;
  const artifact = await prisma.artifact.findFirst({
    where: { orderId, type: "PDF_BOOK" },
    select: { id: true }
  });
  return Boolean(artifact);
}

export async function sendPdfReadyEmail(params: {
  orderId: string;
  force?: boolean;
}): Promise<{ sent: boolean; messageId?: string | null }> {
  const order = await prisma.order.findUnique({ where: { id: params.orderId } });
  if (!order?.payerEmail) return { sent: false };
  if (!(await hasReadyPdf(params.orderId, order))) return { sent: false };
  if (!params.force && order.pdfReadyEmailSentAt) return { sent: false };

  if (!(order as any).orderNumber) {
    await assignOrderNumber(params.orderId);
  }
  const refreshed = (order as any).orderNumber
    ? order
    : await prisma.order.findUnique({ where: { id: params.orderId } });
  const orderNumber = (refreshed as any)?.orderNumber ?? null;

  const token = await ensureClaimToken(params.orderId);
  const claimUrl = buildClaimUrl(token);

  const locale = (order as any).languagePrimary ?? env.EMAIL_LOCALE_FALLBACK;
  const result = await sendEmailTemplate({
    to: order.payerEmail,
    templateId: "PDF_READY",
    locale,
    variables: {
      orderNumber: orderNumber ?? undefined,
      accessUrl: claimUrl
    }
  });
  if (!result.sent) {
    return { sent: false };
  }

  await prisma.order.update({
    where: { id: params.orderId },
    data: { pdfReadyEmailSentAt: new Date() }
  });

  return { sent: true, messageId: result?.messageId ?? null };
}
