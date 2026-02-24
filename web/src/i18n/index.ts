import type { Locale } from "./locale";

export type Messages = Record<string, any>;

async function loadMessages(locale: Locale): Promise<Messages> {
  switch (locale) {
    case "en":
      return (await import("./messages/en.json")).default as Messages;
    case "es":
      return (await import("./messages/es.json")).default as Messages;
    case "de":
      return (await import("./messages/de.json")).default as Messages;
    case "fr":
    default:
      return (await import("./messages/fr.json")).default as Messages;
  }
}

export async function getMessages(locale: Locale): Promise<Messages> {
  return loadMessages(locale);
}

function resolveKey(messages: Messages, key: string): any {
  const parts = key.split(".");
  let current: any = messages;
  for (const part of parts) {
    if (!current || typeof current !== "object" || !(part in current)) return undefined;
    current = current[part];
  }
  return current;
}

export function getMessage(messages: Messages, fallback: Messages, key: string): any {
  const value = resolveKey(messages, key);
  if (value !== undefined) return value;
  return resolveKey(fallback, key);
}

export function createT(messages: Messages, fallback: Messages) {
  return (key: string, vars?: Record<string, string | number>): string => {
    const value = getMessage(messages, fallback, key);
    if (value === undefined) return key;
    let rendered = String(value);
    if (vars) {
      for (const [name, val] of Object.entries(vars)) {
        const token = `{${name}}`;
        rendered = rendered.split(token).join(String(val));
      }
    }
    return rendered;
  };
}
