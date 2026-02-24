"use client";

import type { ReactNode } from "react";
import { I18nContext } from "./context";
import type { Locale } from "./locale";
import type { Messages } from "./index";

export function I18nClientProvider({
  children,
  locale,
  messages,
  fallbackMessages
}: {
  children: ReactNode;
  locale: Locale;
  messages: Messages;
  fallbackMessages: Messages;
}) {
  return (
    <I18nContext.Provider value={{ locale, messages, fallbackMessages }}>
      {children}
    </I18nContext.Provider>
  );
}
