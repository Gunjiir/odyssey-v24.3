import { createContext } from "react";
import type { Locale } from "./locale";
import type { Messages } from "./index";

export type I18nContextValue = {
  locale: Locale;
  messages: Messages;
  fallbackMessages: Messages;
};

export const I18nContext = createContext<I18nContextValue | null>(null);
