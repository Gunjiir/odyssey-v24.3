export const LOCALES = ["fr", "en", "es", "de"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "fr";

export function isLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

export function getLocaleFromCookie(cookieHeader?: string): Locale {
  if (!cookieHeader) return DEFAULT_LOCALE;
  const match = cookieHeader.match(/(?:^|;\s*)odyssey_locale=([^;]+)/i);
  const candidate = match?.[1] ? decodeURIComponent(match[1]) : "";
  return isLocale(candidate) ? candidate : DEFAULT_LOCALE;
}
