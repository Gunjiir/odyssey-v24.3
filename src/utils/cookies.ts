import { env } from "../infra/env.js";

type CookieOptions = {
  name: string;
  value: string;
  expiresAt?: Date;
  httpOnly?: boolean;
  sameSite?: "Lax" | "Strict" | "None";
  path?: string;
  secure?: boolean;
};

export function buildCookie(options: CookieOptions): string {
  const {
    name,
    value,
    expiresAt,
    httpOnly = true,
    sameSite = "Lax",
    path = "/",
    secure
  } = options;

  const parts: string[] = [];
  parts.push(`${name}=${encodeURIComponent(value)}`);
  parts.push(`Path=${path}`);
  parts.push(`SameSite=${sameSite}`);
  if (httpOnly) parts.push("HttpOnly");

  if (expiresAt) {
    const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
    parts.push(`Max-Age=${maxAge}`);
    parts.push(`Expires=${expiresAt.toUTCString()}`);
  }

  const isSecure = secure ?? env.NODE_ENV === "production";
  if (isSecure) parts.push("Secure");

  return parts.join("; ");
}

export function buildExpiredCookie(name: string): string {
  return buildCookie({
    name,
    value: "",
    expiresAt: new Date(0),
    httpOnly: true,
    sameSite: "Lax",
    path: "/"
  });
}
