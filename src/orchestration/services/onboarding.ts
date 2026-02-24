import { prisma } from "../../infra/prisma.js";
import { payloadSchemas, EventType } from "../../domain/validation/events.js";

export async function recordEvent(
  sessionId: string,
  sceneId: string,
  eventType: EventType,
  payload: unknown,
  schemaVersion = 1
) {
  const schema = payloadSchemas[eventType];
  const parsed = schema.parse(payload);
  return prisma.onboardingEvent.create({
    data: {
      sessionId,
      sceneId,
      eventType,
      payload: parsed,
      schemaVersion
    }
  });
}

export async function aggregateSession(sessionId: string) {
  const events = await prisma.onboardingEvent.findMany({
    where: { sessionId },
    orderBy: { createdAt: "asc" }
  });

  const totals = {
    count: events.length,
    avg_duration_ms: 0,
    avg_logic: 0,
    avg_focus: 0,
    avg_empathy: 0
  };

  const trialEvents = events.filter((e) => e.eventType === "trial_result");
  if (trialEvents.length > 0) {
    totals.avg_duration_ms = Math.round(
      trialEvents.reduce((acc, e) => acc + (e.payload as any).duration_ms, 0) / trialEvents.length
    );
    totals.avg_logic = Number(
      (trialEvents.reduce((acc, e) => acc + (e.payload as any).logic_score, 0) / trialEvents.length).toFixed(2)
    );
    totals.avg_focus = Number(
      (trialEvents.reduce((acc, e) => acc + (e.payload as any).focus_score, 0) / trialEvents.length).toFixed(2)
    );
    totals.avg_empathy = Number(
      (trialEvents.reduce((acc, e) => acc + (e.payload as any).empathy_score, 0) / trialEvents.length).toFixed(2)
    );
  }

  const derived_profile_json = {
    aging_index: totals.avg_duration_ms > 0 ? Math.min(1, totals.avg_duration_ms / 120000) : 0,
    profil_emergent: {
      logic: totals.avg_logic,
      focus: totals.avg_focus,
      empathy: totals.avg_empathy
    },
    counts: {
      total_events: totals.count,
      trial_events: trialEvents.length
    }
  };

  await prisma.onboardingSession.update({
    where: { id: sessionId },
    data: {
      derivedProfile: derived_profile_json,
      status: "COMPLETED"
    }
  });

  return derived_profile_json;
}



