import crypto from "node:crypto";
import { prisma } from "../infra/prisma.js";

const TOKEN_BYTES = 32;
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function generateToken(): string {
  return crypto.randomBytes(TOKEN_BYTES).toString("base64url");
}

export async function issueForOrder(orderId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);
  await prisma.claimToken.create({
    data: {
      orderId,
      tokenHash: hashToken(token),
      expiresAt
    }
  });
  return { token, expiresAt };
}

export async function verify(token: string): Promise<{ orderId: string; expiresAt: Date } | null> {
  if (!token) return null;
  const now = new Date();
  const found = await prisma.claimToken.findFirst({
    where: {
      tokenHash: hashToken(token),
      revokedAt: null,
      expiresAt: { gt: now }
    }
  });
  if (!found) return null;
  return { orderId: found.orderId, expiresAt: found.expiresAt };
}

export async function revokeForOrder(orderId: string) {
  await prisma.claimToken.updateMany({
    where: { orderId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
}
