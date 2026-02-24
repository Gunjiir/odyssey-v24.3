import { FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "../../infra/prisma.js";
import { buildCookie, buildExpiredCookie } from "../../utils/cookies.js";

const COOKIE_NAME = "odyssey_session";

function parseCookie(header: string | undefined): Record<string, string> {
  if (!header) return {};
  return header.split(";").reduce<Record<string, string>>((acc, part) => {
    const [key, ...rest] = part.trim().split("=");
    if (!key) return acc;
    acc[key] = decodeURIComponent(rest.join("="));
    return acc;
  }, {});
}

export function getSessionToken(req: FastifyRequest): string | null {
  const cookies = parseCookie(req.headers.cookie as string | undefined);
  return cookies[COOKIE_NAME] ?? null;
}

export async function getSessionUser(req: FastifyRequest) {
  const token = getSessionToken(req);
  if (!token) return null;
  const session = await prisma.authSession.findUnique({
    where: { token },
    include: { user: true }
  });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) return null;
  return session.user;
}

export function setSessionCookie(reply: FastifyReply, token: string, expiresAt: Date) {
  reply.header("Set-Cookie", buildCookie({ name: COOKIE_NAME, value: token, expiresAt }));
}

export function clearSessionCookie(reply: FastifyReply) {
  reply.header("Set-Cookie", buildExpiredCookie(COOKIE_NAME));
}
