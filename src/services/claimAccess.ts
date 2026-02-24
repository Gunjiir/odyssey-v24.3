import { verify as verifyClaimToken } from "./claimTokenService.js";
import { verifyClaimSession } from "./claimSession.js";

type ClaimContext = { orderId: string; source: "token" | "session" } | null;

function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  return header.split(";").reduce((acc, part) => {
    const [key, ...rest] = part.trim().split("=");
    if (!key) return acc;
    acc[key] = decodeURIComponent(rest.join("=") || "");
    return acc;
  }, {} as Record<string, string>);
}

export async function getClaimContext(req: any): Promise<ClaimContext> {
  const queryToken = (req.query as any)?.token;
  if (typeof queryToken === "string" && queryToken.length) {
    const verified = await verifyClaimToken(queryToken);
    if (verified) return { orderId: verified.orderId, source: "token" };
  }

  const auth = req.headers?.authorization;
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    const token = auth.slice(7);
    const verified = await verifyClaimToken(token);
    if (verified) return { orderId: verified.orderId, source: "token" };
  }

  const cookies = parseCookies(req.headers?.cookie);
  const cookie = cookies["claim_session"];
  if (cookie) {
    const verified = verifyClaimSession(cookie);
    if (verified) return { orderId: verified.orderId, source: "session" };
  }
  return null;
}

export async function getClaimOrderId(req: any): Promise<string | null> {
  const auth = req.headers?.authorization;
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    const token = auth.slice(7);
    const verified = await verifyClaimToken(token);
    return verified ? verified.orderId : null;
  }

  const cookies = parseCookies(req.headers?.cookie);
  const cookie = cookies["claim_session"];
  if (!cookie) return null;
  const verified = verifyClaimSession(cookie);
  return verified ? verified.orderId : null;
}
