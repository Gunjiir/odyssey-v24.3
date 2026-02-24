import crypto from "node:crypto";
import { env } from "../infra/env.js";

function resolveSecret(): string {
  const value =
    env.REDIRECT_TOKEN_SECRET ??
    env.CLAIM_SESSION_SECRET ??
    env.SEED_SALT ??
    "dev-redirect-secret";
  return value.trim() || "dev-redirect-secret";
}

function deriveKey(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret).digest();
}

function encodePayload(rawPayload: string): string {
  const key = deriveKey(resolveSecret());
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: 12
  });
  const ciphertext = Buffer.concat([
    cipher.update(rawPayload, "utf8"),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64url");
}

function decodePayload(token: string): string | null {
  try {
    const decoded = Buffer.from(token, "base64url");
    if (decoded.length <= 24) return null;
    const iv = decoded.subarray(0, 12);
    const tag = decoded.subarray(12, 24);
    const ciphertext = decoded.subarray(24);
    const key = deriveKey(resolveSecret());
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: 12
    });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export function issueRedirectToken(params: {
  orderId: string;
  ttlDays?: number;
}): string {
  const now = Date.now();
  const ttlDays = Number.isFinite(Number(params.ttlDays))
    ? Number(params.ttlDays)
    : Number(env.REDIRECT_TOKEN_TTL_DAYS ?? 365);
  const ttlMs = Math.max(1, ttlDays) * 24 * 60 * 60 * 1000;
  const exp = Math.floor((now + ttlMs) / 1000);
  const compactPayload = `${params.orderId}|${exp.toString(36)}`;
  return encodePayload(compactPayload);
}

export function verifyRedirectToken(token: string): { orderId: string; issuedAt: number } | null {
  const payload = decodePayload(token);
  if (!payload) return null;
  const [orderIdRaw, expRaw] = payload.split("|");
  const orderId = String(orderIdRaw ?? "").trim();
  const exp = parseInt(String(expRaw ?? ""), 36);
  if (!orderId || !Number.isFinite(exp)) return null;
  if (exp * 1000 < Date.now()) return null;
  return { orderId, issuedAt: 0 };
}

export function buildRedirectUrl(token: string): string {
  const base =
    env.SITE_URL ??
    env.PUBLIC_SITE_URL ??
    env.PUBLIC_BASE_URL ??
    env.APP_BASE_URL ??
    `http://localhost:${env.PORT}`;
  return `${base.replace(/\/$/, "")}/r/${token}`;
}
