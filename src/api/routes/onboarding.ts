import { FastifyInstance } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { env } from "../../infra/env.js";
import { eventInputSchema } from "../../domain/validation/events.js";
import { recordEvent, aggregateSession } from "../../orchestration/services/onboarding.js";
import { z } from "zod";
import { randomUUID } from "crypto";

export async function onboardingRoutes(app: FastifyInstance) {
  app.post("/api/onboarding/start", async () => {
    const retentionUntil = new Date(
      Date.now() + env.DATA_RETENTION_DAYS * 24 * 60 * 60 * 1000
    );
    const uploadToken = randomUUID();
    const uploadTokenExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    const session = await prisma.onboardingSession.create({
      data: { retentionUntil, uploadToken, uploadTokenExpiresAt }
    });
    return { sessionId: session.id, uploadToken };
  });

  app.post("/api/consent", async (req, reply) => {
    const schema = z
      .object({
        schemaVersion: z.literal(1),
        sessionId: z.string().min(1),
        consented: z.literal(true),
        consentVersion: z.string().min(1)
      })
      .strict();
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      reply
        .code(400)
        .send({ error: "Consent validation failed", details: parsed.error.format() });
      return;
    }
    const { sessionId, consentVersion } = parsed.data;
    const updated = await prisma.onboardingSession.update({
      where: { id: sessionId },
      data: { consentVersion, consentAt: new Date() }
    });
    return { ok: true, sessionId: updated.id };
  });

  app.post("/api/onboarding/:sessionId/event", async (req, reply) => {
    const sessionId = (req.params as { sessionId: string }).sessionId;
    const parsed = eventInputSchema.safeParse(req.body);
    if (!parsed.success) {
      reply
        .code(400)
        .send({ error: "Event validation failed", details: parsed.error.format() });
      return;
    }
    const { event_type, payload, scene_id, schema_version } = parsed.data;
    try {
      await recordEvent(sessionId, scene_id, event_type, payload, schema_version ?? 1);
    } catch (err) {
      if (err instanceof z.ZodError) {
        reply.code(400).send({ error: "Invalid payload", details: err.flatten() });
        return;
      }
      throw err;
    }
    return { ok: true };
  });

  app.get("/api/onboarding/:sessionId/summary", async (req, reply) => {
    const sessionId = (req.params as { sessionId: string }).sessionId;
    const session = await prisma.onboardingSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      reply.code(404).send({ error: "Session not found" });
      return;
    }
    const derived = session.derivedProfile ?? (await aggregateSession(sessionId));
    const modeEvent = await prisma.onboardingEvent.findFirst({
      where: { sessionId, eventType: "experience_mode_selected" },
      orderBy: { createdAt: "desc" }
    });
    const experience_mode =
      (modeEvent?.payload as { experience_mode?: string } | null)?.experience_mode === "ADVENTURE"
        ? "ADVENTURE"
        : "EXPRESS";
    return { sessionId, derived_profile_json: derived, status: session.status, experience_mode };
  });
}


