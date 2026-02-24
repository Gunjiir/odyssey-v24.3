import { isLocale, type Locale } from "./locale";

export function parseLangParam(url: string): { locale: Locale | null; cleanedUrl: string } {
  const parsed = new URL(url);
  const lang = parsed.searchParams.get("lang");
  if (lang && isLocale(lang)) {
    parsed.searchParams.delete("lang");
    return { locale: lang, cleanedUrl: parsed.toString() };
  }
  return { locale: null, cleanedUrl: parsed.toString() };
}
