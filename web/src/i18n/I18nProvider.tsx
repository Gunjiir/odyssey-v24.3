import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./locale";
import { getMessages } from "./index";
import { I18nClientProvider } from "./I18nClientProvider";

export async function I18nProvider({
  children,
  locale: localeOverride
}: {
  children: ReactNode;
  locale?: Locale;
}) {
  const cookieLocale = cookies().get("odyssey_locale")?.value ?? "";
  const resolvedLocale =
    localeOverride ?? (isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE);
  const messages = await getMessages(resolvedLocale);
  const fallbackMessages = resolvedLocale === DEFAULT_LOCALE
    ? messages
    : await getMessages(DEFAULT_LOCALE);

  return (
    <I18nClientProvider
      locale={resolvedLocale}
      messages={messages}
      fallbackMessages={fallbackMessages}
    >
      {children}
    </I18nClientProvider>
  );
}
