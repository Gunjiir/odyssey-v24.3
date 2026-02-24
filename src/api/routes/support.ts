import { FastifyInstance } from "fastify";
import { env } from "../../infra/env.js";
import { z } from "zod";
import { prisma } from "../../infra/prisma.js";
import { createEmailProvider } from "../../providers/email.js";
import { safeError } from "../../utils/logSanitizer.js";
import { sendSupportTicket, supportTicketSchema } from "../../services/supportTicket.js";

export async function supportRoutes(app: FastifyInstance) {
  const minimalSchema = z
    .object({
      email: z.string().email(),
      message: z.string().min(5).max(2000),
      orderId: z.string().min(3).max(64).optional(),
      locale: z.string().optional()
    })
    .strict();

  app.post("/api/support", async (req, reply) => {
    if (!env.SUPPORT_ENABLE) {
      reply.code(404).send({ error: "Not found" });
      return;
    }
    const parsed = minimalSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ error: "Invalid request" });
      return;
    }
    if (!env.SUPPORT_INBOX_EMAIL) {
      reply.code(503).send({ error: "Support unavailable" });
      return;
    }
    const payload = parsed.data;
    let orderNumber: string | null = null;
    if (payload.orderId) {
      if (payload.orderId.startsWith("ODY-")) {
        orderNumber = payload.orderId;
      } else {
        const order = await prisma.order.findFirst({
          where: { OR: [{ id: payload.orderId }, { orderNumber: payload.orderId }] },
          select: { orderNumber: true }
        });
        orderNumber = order?.orderNumber ?? null;
      }
    }

    const subject = `[Support] Order ${orderNumber ?? "N/A"}`;
    const body = [
      `orderNumber: ${orderNumber ?? "N/A"}`,
      `orderId: ${payload.orderId ?? "N/A"}`,
      `locale: ${payload.locale ?? "fr"}`,
      "",
      payload.message
    ].join("\n");
    const emailProvider = createEmailProvider({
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
    try {
      await emailProvider.send({
        to: env.SUPPORT_INBOX_EMAIL,
        subject,
        text: body
      });
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "support.send_failed",
          error: safeError(err, { includeMessage: env.NODE_ENV === "development" })
        })
      );
      reply.code(500).send({ error: "Support unavailable" });
      return;
    }
    reply.send({ ok: true });
  });

  app.post("/api/support/ticket", async (req, reply) => {
    if (!env.SUPPORT_ENABLE) {
      reply.code(404).send({ error: "Not found" });
      return;
    }
    const parsed = supportTicketSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ error: "Invalid request" });
      return;
    }
    if (!env.SUPPORT_INBOX_EMAIL) {
      reply.code(503).send({ error: "Support unavailable" });
      return;
    }
    const result = await sendSupportTicket({
      payload: parsed.data,
      inboxEmail: env.SUPPORT_INBOX_EMAIL
    });
    if (!result.ok) {
      reply.code(500).send({ error: "Support unavailable" });
      return;
    }
    reply.send({ ok: true });
  });
}
