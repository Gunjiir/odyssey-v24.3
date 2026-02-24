import { IMAGE_MASTER_PROMPT_TEMPLATE, IMAGE_MASTER_PROMPT_VERSION } from "./image.master.js";
import { IMAGE_MASTER_PROMPT_V1, IMAGE_RENDER_PROMPT_VERSION } from "./image.prompt.v1.js";
import { IMAGE_SCENERY_PROMPT_V1, IMAGE_SCENERY_PROMPT_VERSION } from "./image.scenery.v1.js";
import { IMAGE_IDENTITY_PROMPT_V1, IMAGE_IDENTITY_PROMPT_VERSION } from "./image.identity.v1.js";
import { STORY_MASTER_PROMPT_TEMPLATE, STORY_MASTER_PROMPT_VERSION } from "./story.master.js";
import { COVER_MASTER_PROMPT_TEMPLATE, COVER_MASTER_PROMPT_VERSION } from "./cover.master.js";
import { WORKBOOK_MASTER_PROMPT_TEMPLATE, WORKBOOK_MASTER_PROMPT_VERSION } from "./workbook.master.js";

type PromptVariable =
  | string
  | number
  | boolean
  | null
  | Record<string, unknown>
  | unknown[];

export interface GenerationContext {
  variables: Record<string, PromptVariable | undefined>;
}

export type PromptTemplateId =
  | "story"
  | "cover"
  | "image"
  | "workbook"
  | "image_render"
  | "image_scenery"
  | "image_identity";
export type PromptTemplateVersion = "v1" | "v1.1" | "v1.2";

export interface PromptBuildRequest {
  templateId: PromptTemplateId;
  version: PromptTemplateVersion;
  context: GenerationContext;
}

export class PromptBuildError extends Error {
  constructor(message: string, readonly details?: { missing?: string[]; unresolved?: string[] }) {
    super(message);
    this.name = "PromptBuildError";
  }
}

export const DEFAULT_PROMPT_VERSIONS = {
  story: STORY_MASTER_PROMPT_VERSION,
  cover: COVER_MASTER_PROMPT_VERSION,
  image: IMAGE_MASTER_PROMPT_VERSION,
  workbook: WORKBOOK_MASTER_PROMPT_VERSION,
  image_render: IMAGE_RENDER_PROMPT_VERSION,
  image_scenery: IMAGE_SCENERY_PROMPT_VERSION,
  image_identity: IMAGE_IDENTITY_PROMPT_VERSION
} as const;

const TEMPLATE_REGISTRY: Record<PromptTemplateId, Record<PromptTemplateVersion, string | undefined>> = {
  story: {
    v1: STORY_MASTER_PROMPT_TEMPLATE,
    "v1.1": STORY_MASTER_PROMPT_TEMPLATE,
    "v1.2": STORY_MASTER_PROMPT_TEMPLATE
  },
  cover: {
    v1: COVER_MASTER_PROMPT_TEMPLATE,
    "v1.1": COVER_MASTER_PROMPT_TEMPLATE,
    "v1.2": COVER_MASTER_PROMPT_TEMPLATE
  },
  image: {
    v1: IMAGE_MASTER_PROMPT_TEMPLATE,
    "v1.1": IMAGE_MASTER_PROMPT_TEMPLATE,
    "v1.2": IMAGE_MASTER_PROMPT_TEMPLATE
  },
  image_render: {
    v1: IMAGE_MASTER_PROMPT_V1,
    "v1.1": undefined,
    "v1.2": undefined
  },
  image_scenery: {
    v1: IMAGE_SCENERY_PROMPT_V1,
    "v1.1": IMAGE_SCENERY_PROMPT_V1,
    "v1.2": IMAGE_SCENERY_PROMPT_V1
  },
  image_identity: {
    v1: IMAGE_IDENTITY_PROMPT_V1,
    "v1.1": IMAGE_IDENTITY_PROMPT_V1,
    "v1.2": IMAGE_IDENTITY_PROMPT_V1
  },
  workbook: {
    v1: WORKBOOK_MASTER_PROMPT_TEMPLATE,
    "v1.1": WORKBOOK_MASTER_PROMPT_TEMPLATE,
    "v1.2": WORKBOOK_MASTER_PROMPT_TEMPLATE
  }
};

const PLACEHOLDER_REGEX = /{{\s*([A-Z0-9_]+)\s*}}/g;

function stringifyValue(value: PromptVariable | undefined): string {
  if (value === undefined) return "";
  if (value === null) return "null";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

function collectPlaceholders(template: string): string[] {
  const placeholders = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_REGEX)) {
    if (match[1]) placeholders.add(match[1]);
  }
  return Array.from(placeholders);
}

export function buildPrompt(request: PromptBuildRequest): string {
  const template = TEMPLATE_REGISTRY[request.templateId]?.[request.version];
  if (!template) {
    throw new PromptBuildError(
      `Unsupported prompt template ${request.templateId}@${request.version}`
    );
  }

  const placeholders = collectPlaceholders(template);
  const missing = placeholders.filter((key) => request.context.variables[key] === undefined);
  if (missing.length) {
    throw new PromptBuildError("Missing prompt variables", { missing });
  }

  const rendered = template.replace(PLACEHOLDER_REGEX, (_, rawKey: string) => {
    const key = rawKey.trim();
    return stringifyValue(request.context.variables[key]);
  });

  const unresolved = collectPlaceholders(rendered);
  if (unresolved.length) {
    throw new PromptBuildError("Unresolved prompt variables after rendering", { unresolved });
  }

  return rendered;
}
