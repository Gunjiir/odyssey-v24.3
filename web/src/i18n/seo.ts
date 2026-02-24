import type { Locale } from "./locale";
import { getMessage, getMessages } from "./index";

export type SeoEntry = {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
};

export async function getSeo(locale: Locale): Promise<SeoEntry> {
  const messages = await getMessages(locale);
  const fallback = locale === "fr" ? messages : await getMessages("fr");
  const title = String(getMessage(messages, fallback, "seo.title") ?? "Odyssey");
  const description = String(
    getMessage(messages, fallback, "seo.description") ?? "Odyssey"
  );
  return {
    title,
    description,
    ogTitle: title,
    ogDescription: description
  };
}
