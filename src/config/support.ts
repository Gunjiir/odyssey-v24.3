import { env } from "../infra/env.js";

export const SUPPORT_EMAIL_PLACEHOLDER = "support@odyssey.example";
export const SUPPORT_EMAIL = env.SUPPORT_EMAIL ?? SUPPORT_EMAIL_PLACEHOLDER;

if (env.NODE_ENV !== "production" && SUPPORT_EMAIL === SUPPORT_EMAIL_PLACEHOLDER) {
  console.warn("SUPPORT_EMAIL is using placeholder value");
}
