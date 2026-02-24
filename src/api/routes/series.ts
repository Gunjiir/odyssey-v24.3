import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { getSessionUser } from "../auth/session.js";
import { computeChildFingerprint } from "../../services/seriesService.js";

export async function seriesRoutes(app: FastifyInstance) {
  app.get("/api/series/hint", async (req, reply) => {
    const user = await getSessionUser(req);
    if (!user) {
      reply.send({ hasSeries: false, lastVolumeNumber: null });
      return;
    }
    const query = req.query as Record<string, unknown>;
    const childName = typeof query.childName === "string" ? query.childName.trim() : "";
    const childAgeRaw = typeof query.childAge === "string" ? Number(query.childAge) : Number(query.childAge);
    const childAge = Number.isFinite(childAgeRaw) ? Math.trunc(childAgeRaw) : null;
    if (!childName || childAge === null) {
      reply.send({ hasSeries: false, lastVolumeNumber: null });
      return;
    }
    const fingerprint = computeChildFingerprint({
      childName,
      childAge,
      parentUserId: user.id,
      parentEmail: user.email ?? null
    });
    const series = await prisma.series.findFirst({
      where: { childFingerprint: fingerprint, parentUserId: user.id }
    });
    if (!series) {
      reply.send({ hasSeries: false, lastVolumeNumber: null });
      return;
    }
    const last = await prisma.volume.findFirst({
      where: { seriesId: series.id },
      orderBy: { volumeNumber: "desc" }
    });
    reply.send({
      hasSeries: true,
      lastVolumeNumber: last?.volumeNumber ?? 1
    });
  });
}
