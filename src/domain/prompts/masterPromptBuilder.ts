const PLACEHOLDER_REGEX = /{{\s*([A-Z0-9_]+)\s*}}/g;

export class PromptBuildError extends Error {
  constructor(
    message: string,
    readonly details?: { missing?: string[]; unresolved?: string[] }
  ) {
    super(message);
    this.name = "PromptBuildError";
  }
}

function collectPlaceholders(template: string): string[] {
  const placeholders = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_REGEX)) {
    if (match[1]) placeholders.add(match[1]);
  }
  return Array.from(placeholders);
}

function stringifyValue(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

export function buildPrompt(template: string, ctx: Record<string, unknown>): string {
  const placeholders = collectPlaceholders(template);
  const missing = placeholders.filter(
    (key) => ctx[key] === null || ctx[key] === undefined
  );
  if (missing.length) {
    throw new PromptBuildError("Missing prompt variables", { missing });
  }

  const rendered = template.replace(PLACEHOLDER_REGEX, (_, rawKey: string) => {
    const key = rawKey.trim();
    return stringifyValue(ctx[key]);
  });

  const unresolved = collectPlaceholders(rendered);
  if (unresolved.length) {
    throw new PromptBuildError("Unresolved prompt variables after rendering", { unresolved });
  }

  return rendered;
}
