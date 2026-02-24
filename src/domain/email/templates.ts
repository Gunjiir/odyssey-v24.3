import { readFile } from "node:fs/promises";
import { env } from "../../infra/env.js";

export type EmailTemplateId =
  | "PDF_READY"
  | "ORDER_CONFIRMED"
  | "GENERATION_STARTED"
  | "GENERATION_READY"
  | "PRINT_STATUS_UPDATE"
  | "PASSWORD_RESET"
  | "ACCOUNT_DELETED"
  | "SUPPORT_TICKET_ACK";

const EMAIL_LOCALES = ["fr", "en", "de", "es"] as const;
export type EmailLocale = (typeof EMAIL_LOCALES)[number];

type TemplateVars = Record<string, string | number | undefined>;

type EmailMessages = Record<string, any>;

const cache = new Map<string, EmailMessages>();

function resolveLocale(input?: string | null): EmailLocale {
  const fallback = (env.EMAIL_LOCALE_FALLBACK ?? "fr").toLowerCase();
  const normalized = String(input ?? fallback).toLowerCase();
  if (EMAIL_LOCALES.includes(normalized as EmailLocale)) {
    return normalized as EmailLocale;
  }
  if (EMAIL_LOCALES.includes(fallback as EmailLocale)) {
    return fallback as EmailLocale;
  }
  return "fr";
}

async function loadMessages(locale: EmailLocale): Promise<EmailMessages> {
  if (cache.has(locale)) return cache.get(locale) as EmailMessages;
  const url = new URL(`./messages/${locale}.json`, import.meta.url);
  const raw = await readFile(url, "utf-8");
  const data = JSON.parse(raw) as EmailMessages;
  cache.set(locale, data);
  return data;
}

function getMessage(messages: EmailMessages, key: string): string {
  const parts = key.split(".");
  let current: any = messages;
  for (const part of parts) {
    if (!current || typeof current !== "object") return "";
    current = current[part];
  }
  return typeof current === "string" ? current : "";
}

function formatMessage(value: string, vars: TemplateVars): string {
  return value.replace(/\{(\w+)\}/g, (_, key) => {
    const replacement = vars[key];
    return replacement === undefined || replacement === null ? "" : String(replacement);
  });
}

type LineSpec = string | { key: string; when?: keyof TemplateVars };

const TEMPLATE_MAP: Record<EmailTemplateId, { subject: string; lines: LineSpec[] }> = {
  PDF_READY: {
    subject: "pdfReady.subject",
    lines: [
      "pdfReady.line1",
      { key: "pdfReady.orderNumber", when: "orderNumber" },
      { key: "pdfReady.access", when: "accessUrl" },
      "pdfReady.line2"
    ]
  },
  ORDER_CONFIRMED: {
    subject: "orderConfirmed.subject",
    lines: [
      "orderConfirmed.line1",
      { key: "orderConfirmed.orderNumber", when: "orderNumber" },
      "orderConfirmed.line2",
      { key: "orderConfirmed.access", when: "accessUrl" },
      "orderConfirmed.line3"
    ]
  },
  GENERATION_STARTED: {
    subject: "generationStarted.subject",
    lines: [
      "generationStarted.line1",
      { key: "generationStarted.orderNumber", when: "orderNumber" },
      { key: "generationStarted.access", when: "accessUrl" }
    ]
  },
  GENERATION_READY: {
    subject: "generationReady.subject",
    lines: [
      "generationReady.line1",
      { key: "generationReady.orderNumber", when: "orderNumber" },
      { key: "generationReady.access", when: "accessUrl" },
      "generationReady.line2"
    ]
  },
  PRINT_STATUS_UPDATE: {
    subject: "printStatusUpdate.subject",
    lines: [
      "printStatusUpdate.line1",
      { key: "printStatusUpdate.orderNumber", when: "orderNumber" },
      "printStatusUpdate.line2"
    ]
  },
  PASSWORD_RESET: {
    subject: "passwordReset.subject",
    lines: [
      "passwordReset.line1",
      "passwordReset.line2",
      "passwordReset.line3"
    ]
  },
  ACCOUNT_DELETED: {
    subject: "accountDeleted.subject",
    lines: ["accountDeleted.line1", { key: "accountDeleted.line2", when: "supportEmail" }]
  },
  SUPPORT_TICKET_ACK: {
    subject: "supportTicketAck.subject",
    lines: [
      "supportTicketAck.line1",
      { key: "supportTicketAck.orderNumber", when: "orderNumber" },
      "supportTicketAck.line2"
    ]
  }
};

export async function renderEmail(params: {
  templateId: EmailTemplateId;
  locale?: string | null;
  variables?: TemplateVars;
}): Promise<{ subject: string; text: string }> {
  const locale = resolveLocale(params.locale);
  const messages = await loadMessages(locale);
  const template = TEMPLATE_MAP[params.templateId];
  const vars = params.variables ?? {};
  const subject = formatMessage(getMessage(messages, template.subject), vars).trim();
  const lines = template.lines
    .map((line) => {
      if (typeof line === "string") return formatMessage(getMessage(messages, line), vars);
      if (line.when && !vars[line.when]) return "";
      return formatMessage(getMessage(messages, line.key), vars);
    })
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  return { subject, text: lines.join("\n") };
}

export function resolveEmailLocale(input?: string | null) {
  return resolveLocale(input);
}
