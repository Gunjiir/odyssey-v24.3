import { prisma } from "../../infra/prisma.js";

export async function resetBySession(sessionId: string) {
  await prisma.onboardingEvent.deleteMany({ where: { sessionId } });
  await prisma.order.deleteMany({ where: { onboardingSessionId: sessionId } });
  await prisma.onboardingSession.deleteMany({ where: { id: sessionId } });
}

export async function resetByOrder(orderId: string) {
  await prisma.order.deleteMany({ where: { id: orderId } });
}



