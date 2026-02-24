import crypto from "node:crypto";
import { env } from "../infra/env.js";

function sign(value: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

export function createClaimSession(orderId: string, expiresAt: Date) {
  const secret = env.CLAIM_SESSION_SECRET;
  if (!secret) {
    throw new Error("CLAIM_SESSION_SECRET not configured");
  }
  const payload = JSON.stringify({ orderId, exp: expiresAt.getTime() });
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  const signature = sign(encoded, secret);
  return `${encoded}.${signature}`;
}

export function verifyClaimSession(value: string): { orderId: string } | null {
  const secret = env.CLAIM_SESSION_SECRET;
  if (!secret) return null;
  const [encoded, signature] = value.split(".");
  if (!encoded || !signature) return null;
  const expected = sign(encoded, secret);
  if (expected !== signature) return null;
  try {
    const json = Buffer.from(encoded, "base64url").toString("utf8");
    const parsed = JSON.parse(json) as { orderId?: string; exp?: number };
    if (!parsed.orderId || !parsed.exp) return null;
    if (Date.now() > parsed.exp) return null;
    return { orderId: parsed.orderId };
  } catch {
    return null;
  }
}
