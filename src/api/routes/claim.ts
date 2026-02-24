import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { getSessionUser } from "../auth/session.js";
import { verify as verifyClaimToken } from "../../services/claimTokenService.js";
import { createClaimSession } from "../../services/claimSession.js";
import { env } from "../../infra/env.js";
import { assignOrderNumber } from "../../services/orderNumberService.js";
import { buildCookie } from "../../utils/cookies.js";

export async function claimRoutes(app: FastifyInstance) {
  app.get("/api/claim/verify", async (req, reply) => {
    const token = (req.query as { token?: string }).token;
    if (!token) {
      reply.code(400).send({ error: "token required" });
      return;
    }
    const verified = await verifyClaimToken(token);
    if (!verified) {
      reply.code(400).send({ error: "invalid token" });
      return;
    }
    const order = await prisma.order.findUnique({ where: { id: verified.orderId } });
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (!(order as any).orderNumber) {
      await assignOrderNumber(order.id);
    }
    reply.send({
      ok: true,
      orderNumber: (order as any).orderNumber ?? null,
      expiresAt: verified.expiresAt
    });
  });

  app.post("/api/claim/session", async (req, reply) => {
    const body = (req.body ?? {}) as { token?: string };
    if (!body.token) {
      reply.code(400).send({ error: "token required" });
      return;
    }
    const verified = await verifyClaimToken(body.token);
    if (!verified) {
      reply.code(400).send({ error: "invalid token" });
      return;
    }
    const order = await prisma.order.findUnique({ where: { id: verified.orderId } });
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (!(order as any).orderNumber) {
      await assignOrderNumber(order.id);
    }
    const secret = env.CLAIM_SESSION_SECRET;
    if (!secret) {
      reply.code(500).send({ error: "claim session not configured" });
      return;
    }
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const cookie = createClaimSession(verified.orderId, expiresAt);
    reply.header(
      "Set-Cookie",
      buildCookie({ name: "claim_session", value: cookie, expiresAt })
    );
    reply.send({
      ok: true
    });
  });

  app.post("/api/claim/:claimToken", async (req, reply) => {
    const user = await getSessionUser(req);
    if (!user) {
      reply.code(401).send({ error: "Auth required" });
      return;
    }
    const claimToken = (req.params as { claimToken: string }).claimToken;
    const verified = await verifyClaimToken(claimToken);
    const order = verified
      ? await prisma.order.findUnique({ where: { id: verified.orderId } })
      : null;
    if (!order) {
      reply.code(404).send({ error: "Order not found" });
      return;
    }
    if (!(order as any).orderNumber) {
      await assignOrderNumber(order.id);
    }
    if (!order.userId) {
      await prisma.order.update({
        where: { id: order.id },
        data: { userId: user.id }
      });
      reply.send({ ok: true, claimed: true, orderNumber: (order as any).orderNumber ?? null });
      return;
    }
    if (order.userId === user.id) {
      reply.send({
        ok: true,
        claimed: true,
        status: "ALREADY_CLAIMED",
        orderNumber: (order as any).orderNumber ?? null
      });
      return;
    }
    reply.code(409).send({ error: "CLAIM_CONFLICT" });
  });
}
