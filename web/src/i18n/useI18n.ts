import { useContext, useMemo, type ReactNode } from "react";
import { I18nContext } from "./context";
import { createT, getMessage } from "./index";

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  const t = useMemo(
    () => createT(ctx.messages, ctx.fallbackMessages),
    [ctx.messages, ctx.fallbackMessages]
  );
  const get = (key: string) => getMessage(ctx.messages, ctx.fallbackMessages, key);
  const rich = (
    key: string,
    components: Record<string, (chunks: string) => ReactNode>
  ) => {
    const template = String(get(key) ?? key);
    const parts: ReactNode[] = [];
    let remaining = template;
    const tagRegex = /<([a-zA-Z0-9_]+)>(.*?)<\/\1>/;
    let searching = true;
    while (searching) {
      const match = remaining.match(tagRegex);
      if (!match || match.index === undefined) {
        if (remaining) parts.push(remaining);
        searching = false;
        continue;
      }
      const [full, tag, inner] = match;
      if (match.index > 0) {
        parts.push(remaining.slice(0, match.index));
      }
      const renderer = components[tag];
      parts.push(renderer ? renderer(inner) : inner);
      remaining = remaining.slice(match.index + full.length);
    }
    return parts;
  };
  return { locale: ctx.locale, t, get, rich };
}
