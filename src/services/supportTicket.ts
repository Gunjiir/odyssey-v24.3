import { z } from "zod";
import { env } from "../infra/env.js";
import { type EmailProvider, createEmailProvider } from "../providers/email.js";
import { renderEmail, resolveEmailLocale } from "../domain/email/templates.js";
import { safeError } from "../utils/logSanitizer.js";

export const supportTicketSchema = z
  .object({
    email: z.string().email(),
    message: z.string().min(5).max(2000),
    orderNumber: z.string().min(3).max(32).optional(),
    locale: z.string().optional()
  })
  .strict();

type SupportTicketInput = z.infer<typeof supportTicketSchema>;

function getEmailProvider(): EmailProvider {
  return createEmailProvider({
    provider: env.EMAIL_PROVIDER,
    from: env.EMAIL_FROM,
    smtp:
      env.EMAIL_PROVIDER === "smtp"
        ? {
            host: env.SMTP_HOST ?? "",
            port: env.SMTP_PORT,
            user: env.SMTP_USER ?? "",
            pass: env.SMTP_PASS ?? ""
          }
        : undefined
  });
}

export async function sendSupportTicket(params: {
  payload: SupportTicketInput;
  inboxEmail: string;
  provider?: EmailProvider;
}): Promise<{ ok: boolean; supportMessageId?: string | null; ackMessageId?: string | null }> {
  const provider = params.provider ?? getEmailProvider();
  const locale = resolveEmailLocale(params.payload.locale);
  const orderNumber = params.payload.orderNumber ?? "";
  const supportSubject = `[ODYSSEY Support] ${orderNumber || "no order"}`;
  const supportBody = [
    `orderNumber: ${orderNumber || "n/a"}`,
    `email: ${params.payload.email}`,
    `locale: ${locale}`,
    "",
    params.payload.message
  ].join("\n");

  let supportMessageId: string | null = null;
  let ackMessageId: string | null = null;
  try {
    const supportResult = await provider.send({
      to: params.inboxEmail,
      subject: supportSubject,
      text: supportBody
    });
    supportMessageId = supportResult?.messageId ?? null;
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "support.send_failed",
        error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
      })
    );
    return { ok: false };
  }

  if (!env.EMAIL_SOLO_MODE) {
    const ack = await renderEmail({
      templateId: "SUPPORT_TICKET_ACK",
      locale,
      variables: { orderNumber: orderNumber || undefined }
    });

    try {
      const ackResult = await provider.send({
        to: params.payload.email,
        subject: ack.subject,
        text: ack.text
      });
      ackMessageId = ackResult?.messageId ?? null;
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "support.ack_failed",
          error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
        })
      );
      return { ok: false, supportMessageId };
    }
  }

  return { ok: true, supportMessageId, ackMessageId };
}
