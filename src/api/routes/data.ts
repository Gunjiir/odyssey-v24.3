import { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "../../infra/prisma.js";
import { deleteStorageKey } from "../../providers/storageCleanup.js";

export async function dataRoutes(app: FastifyInstance) {
  app.delete("/api/data", async (req, reply) => {
    const schema = z
      .object({
        schemaVersion: z.literal(1),
        sessionId: z.string().optional(),
        orderId: z.string().optional(),
        email: z.string().email().optional()
      })
      .strict()
      .refine((val) => val.sessionId || val.orderId || val.email, {
        message: "sessionId, orderId, or email required"
      });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      reply.code(400).send({ error: "Invalid request", details: parsed.error.format() });
      return;
    }

    const { sessionId, orderId, email } = parsed.data;
    const request = await prisma.dataDeletionRequest.create({
      data: { sessionId, orderId, email, status: "REQUESTED" }
    });

    const deleteArtifactsForOrder = async (id: string) => {
      const artifacts = await prisma.artifact.findMany({ where: { orderId: id } });
      for (const artifact of artifacts) {
        await deleteStorageKey(artifact.storageKey);
      }
    };

    if (sessionId) {
      const orders = await prisma.order.findMany({ where: { onboardingSessionId: sessionId } });
      for (const order of orders) {
        await deleteArtifactsForOrder(order.id);
      }
      const assets = await prisma.asset.findMany({ where: { sessionId } });
      for (const asset of assets) {
        await deleteStorageKey(asset.storageKey);
      }
      await prisma.onboardingSession.delete({ where: { id: sessionId } });
    }

    if (orderId) {
      const order = await prisma.order.findUnique({ where: { id: orderId } });
      if (order) {
        await deleteArtifactsForOrder(order.id);
        if (order.onboardingSessionId) {
          const assets = await prisma.asset.findMany({
            where: { sessionId: order.onboardingSessionId }
          });
          for (const asset of assets) {
            await deleteStorageKey(asset.storageKey);
          }
        }
        await prisma.order.delete({ where: { id: orderId } });
      }
    }

    await prisma.dataDeletionRequest.update({
      where: { id: request.id },
      data: { status: "COMPLETED", completedAt: new Date() }
    });

    reply.send({ ok: true, requestId: request.id });
  });
}

