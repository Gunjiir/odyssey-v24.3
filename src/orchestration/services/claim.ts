import { env } from "../../infra/env.js";
import { issueForOrder, verify as verifyToken } from "../../services/claimTokenService.js";

export function buildClaimUrl(token: string) {
  const base = env.APP_BASE_URL ?? "";
  return `${base}/claim/${token}`;
}

export async function ensureClaimToken(orderId: string) {
  const issued = await issueForOrder(orderId);
  return issued.token;
}

export async function verifyClaimToken(token: string): Promise<{ orderId: string } | null> {
  const verified = await verifyToken(token);
  return verified ? { orderId: verified.orderId } : null;
}
