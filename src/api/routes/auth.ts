import { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../infra/prisma.js";
import { clearSessionCookie, getSessionToken, setSessionCookie } from "../auth/session.js";
import crypto from "node:crypto";
import { deleteAccountAndData } from "../../services/accountDeletionService.js";
import { env } from "../../infra/env.js";
import { sendEmailTemplate } from "../../services/transactionalEmail.js";

const startSchema = z
  .object({
    email: z.string().email()
  })
  .strict();

const verifySchema = z
  .object({
    token: z.string().min(10)
  })
  .strict();

function randomToken() {
  return crypto.randomBytes(24).toString("hex");
}

async function issueLoginToken(email: string) {
  const normalized = email.toLowerCase();
  const user = await prisma.user.upsert({
    where: { email: normalized },
    create: { email: normalized },
    update: {}
  });
  const token = randomToken();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await prisma.authSession.create({
    data: {
      userId: user.id,
      token,
      purpose: "login",
      expiresAt
    }
  });
  return { token, expiresAt };
}

export async function authRoutes(app: FastifyInstance) {
  app.post("/api/auth/start", async (req, reply) => {
    const parsed = startSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ error: "Invalid email" });
      return;
    }
    const { token, expiresAt } = await issueLoginToken(parsed.data.email);
    reply.send({
      ok: true,
      devToken: process.env.NODE_ENV !== "production" ? token : undefined,
      expiresInSec: 15 * 60
    });
  });

  app.post("/api/auth/recover", async (req, reply) => {
    const parsed = startSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ error: "Invalid email" });
      return;
    }
    const { token } = await issueLoginToken(parsed.data.email);
    if (!env.EMAIL_SOLO_MODE) {
      const baseUrl = env.PUBLIC_SITE_URL ?? env.APP_BASE_URL ?? "";
      await sendEmailTemplate({
        to: parsed.data.email,
        templateId: "PASSWORD_RESET",
        locale: env.EMAIL_LOCALE_FALLBACK,
        variables: {
          token,
          expiresMinutes: 15,
          accessUrl: baseUrl ? `${baseUrl.replace(/\/$/, "")}/auth` : undefined
        }
      });
    }
    reply.send({
      ok: true,
      devToken: process.env.NODE_ENV !== "production" ? token : undefined,
      expiresInSec: 15 * 60
    });
  });

  app.post("/api/auth/verify", async (req, reply) => {
    const parsed = verifySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      reply.code(400).send({ error: "Invalid token" });
      return;
    }
    const token = parsed.data.token;
    const session = await prisma.authSession.findUnique({ where: { token } });
    if (!session || session.expiresAt.getTime() < Date.now()) {
      reply.code(401).send({ error: "Token expired" });
      return;
    }
    const sessionToken = randomToken();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await prisma.authSession.create({
      data: {
        userId: session.userId,
        token: sessionToken,
        purpose: "session",
        expiresAt
      }
    });
    await prisma.authSession.delete({ where: { id: session.id } });
    setSessionCookie(reply, sessionToken, expiresAt);
    const user = await prisma.user.findUnique({ where: { id: session.userId } });
    reply.send({ ok: true, user: user ? { id: user.id, email: user.email } : null });
  });

  app.post("/api/auth/logout", async (req, reply) => {
    const token = getSessionToken(req);
    if (token) {
      await prisma.authSession.deleteMany({ where: { token } });
    }
    clearSessionCookie(reply);
    reply.send({ ok: true });
  });

  app.get("/api/me", async (req, reply) => {
    const token = getSessionToken(req);
    if (!token) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const session = await prisma.authSession.findUnique({
      where: { token },
      include: { user: true }
    });
    if (!session || session.expiresAt.getTime() < Date.now()) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    reply.send({ user: { id: session.user.id, email: session.user.email } });
  });

  app.delete("/api/me/account", async (req, reply) => {
    const token = getSessionToken(req);
    if (!token) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const session = await prisma.authSession.findUnique({
      where: { token },
      include: { user: true }
    });
    if (!session || session.expiresAt.getTime() < Date.now()) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const userEmail = session.user.email;
    const result = await deleteAccountAndData(session.user.id);
    clearSessionCookie(reply);
    if (userEmail && !env.EMAIL_SOLO_MODE) {
      await sendEmailTemplate({
        to: userEmail,
        templateId: "ACCOUNT_DELETED",
        locale: env.EMAIL_LOCALE_FALLBACK,
        variables: {
          supportEmail: env.SUPPORT_EMAIL ?? env.SUPPORT_INBOX_EMAIL ?? ""
        }
      });
    }
    reply.send({ ok: true, result });
  });
}
