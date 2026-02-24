import { env } from "../infra/env.js";
import { createEmailProvider, type EmailProvider } from "../providers/email.js";
import { renderEmail, resolveEmailLocale, type EmailTemplateId } from "../domain/email/templates.js";
import { safeError } from "../utils/logSanitizer.js";
import { prisma } from "../infra/prisma.js";

type TemplateVars = Record<string, string | number | undefined>;

export function getEmailProvider(): EmailProvider {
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

export async function sendEmailTemplate(params: {
  to: string;
  templateId: EmailTemplateId;
  locale?: string | null;
  variables?: TemplateVars;
  provider?: EmailProvider;
}): Promise<{ sent: boolean; messageId?: string | null }> {
  if (env.EMAIL_SOLO_MODE && params.templateId !== "PDF_READY") {
    return { sent: false };
  }
  const locale = resolveEmailLocale(params.locale);
  const { subject, text } = await renderEmail({
    templateId: params.templateId,
    locale,
    variables: params.variables
  });
  const provider = params.provider ?? getEmailProvider();
  try {
    const result = await provider.send({
      to: params.to,
      subject,
      text
    });
    return { sent: true, messageId: result?.messageId ?? null };
  } catch (err) {
    console.error(
      JSON.stringify({
        event: "email.send_failed",
        templateId: params.templateId,
        error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
      })
    );
    return { sent: false };
  }
}

type OrderLike = {
  id: string;
  metadata?: unknown | null;
  languagePrimary?: string | null;
};

function normalizeMetadata(metadata: unknown | null | undefined): Record<string, any> {
  if (!metadata || typeof metadata !== "object") return {};
  return { ...(metadata as Record<string, any>) };
}

function getEmailFlags(metadata: Record<string, any>): Record<string, string> {
  const emails = metadata.emails;
  if (!emails || typeof emails !== "object") return {};
  return { ...(emails as Record<string, string>) };
}

export async function sendOrderEmailOnce(params: {
  order: OrderLike;
  to: string;
  templateId: EmailTemplateId;
  flagKey: string;
  variables?: TemplateVars;
  force?: boolean;
}): Promise<{ sent: boolean; messageId?: string | null }> {
  const metadata = normalizeMetadata(params.order.metadata);
  const flags = getEmailFlags(metadata);
  if (!params.force && flags[params.flagKey]) {
    return { sent: false };
  }
  const result = await sendEmailTemplate({
    to: params.to,
    templateId: params.templateId,
    locale: params.order.languagePrimary ?? env.EMAIL_LOCALE_FALLBACK,
    variables: params.variables
  });
  if (!result.sent) return result;
  flags[params.flagKey] = new Date().toISOString();
  await prisma.order.update({
    where: { id: params.order.id },
    data: {
      metadata: {
        ...metadata,
        emails: flags
      }
    }
  });
  return result;
}
