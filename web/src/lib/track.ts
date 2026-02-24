"use client";

export type AnalyticsConsent = "granted" | "denied" | "unset";

const CONSENT_COOKIE = "analytics_consent";
const MAX_AGE_DAYS = 365;

function isBrowser() {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

export function getAnalyticsConsent(cookieValue?: string): AnalyticsConsent {
  const source = cookieValue ?? (isBrowser() ? document.cookie : "");
  if (!source) return "unset";
  const match = source.match(new RegExp(`(?:^|;\\s*)${CONSENT_COOKIE}=([^;]+)`));
  const value = match?.[1] ? decodeURIComponent(match[1]) : "";
  if (value === "granted" || value === "denied") return value;
  return "unset";
}

export function setAnalyticsConsent(value: Exclude<AnalyticsConsent, "unset">) {
  if (!isBrowser()) return;
  const maxAge = MAX_AGE_DAYS * 24 * 60 * 60;
  document.cookie = `${CONSENT_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
}

function analyticsEnabled() {
  return process.env.NEXT_PUBLIC_ANALYTICS_ENABLED === "true";
}

function ensureGtagLoaded() {
  if (!isBrowser()) return;
  const gaId = process.env.NEXT_PUBLIC_GA_ID;
  if (!gaId) return;
  if (typeof (window as any).gtag === "function") return;
  const script = document.createElement("script");
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
  script.async = true;
  document.head.appendChild(script);
  (window as any).dataLayer = (window as any).dataLayer || [];
  const gtag = function gtag(...args: any[]) {
    (window as any).dataLayer.push(args);
  };
  (window as any).gtag = gtag;
  gtag("js", new Date());
  gtag("config", gaId, { anonymize_ip: true });
}

export function track(eventName: string, props?: Record<string, string | number | boolean>) {
  if (!analyticsEnabled()) return;
  if (getAnalyticsConsent() !== "granted") return;
  ensureGtagLoaded();
  if (typeof (window as any).gtag !== "function") return;
  (window as any).gtag("event", eventName, props ?? {});
}
