import { createHash } from "node:crypto";
import { compactSpec, type PromptMode } from "./compact.js";
import { buildBaseSpec, type PromptContext, type PromptSection, type PromptSpec } from "./promptSpec.js";

export type PromptStage = "outline" | "draft" | "refine" | "title" | "backCover";

export type StagePromptBuild = {
  system: string;
  prompt: string;
  meta: {
    version: string;
    mode: PromptMode;
    hash: string;
    sectionIds: string[];
    charLen: number;
  };
};

function normalizePromptMode(mode?: PromptMode): PromptMode {
  const nodeEnv = String(process.env.NODE_ENV ?? "development").toLowerCase();
  const envMode = String(process.env.PROMPT_MODE ?? "dev").toLowerCase() === "prod" ? "prod" : "dev";
  if (nodeEnv === "production") {
    if (mode && mode !== "prod") {
      throw new Error("PROMPT_MODE_INVALID: production requires mode=prod");
    }
    if (String(process.env.PROMPT_MODE ?? "").trim() && envMode !== "prod") {
      throw new Error("PROMPT_MODE_INVALID: NODE_ENV=production requires PROMPT_MODE=prod");
    }
    return "prod";
  }
  if (mode === "dev" || mode === "prod") return mode;
  return envMode;
}

function stageDelta(stage: PromptStage, _context: PromptContext): PromptSection[] {
  if (stage === "outline") {
    return [
      {
        id: "stage_outline",
        tier: "core",
        priority: 5,
        text: "Stage=outline. Return constraints/planning only, no final story pages."
      }
    ];
  }
  if (stage === "draft") {
    return [
      {
        id: "stage_draft",
        tier: "core",
        priority: 5,
        text: "Stage=draft. Build the complete story output."
      }
    ];
  }
  if (stage === "refine") {
    return [
      {
        id: "stage_refine",
        tier: "core",
        priority: 5,
        text: "Stage=refine. Edit only targeted pages; no full rewrite."
      }
    ];
  }
  if (stage === "title") {
    return [
      {
        id: "stage_title",
        tier: "core",
        priority: 5,
        text: "Stage=title. Return only title-compliant content for the top-level title field."
      }
    ];
  }
  return [
    {
      id: "stage_back_cover",
      tier: "core",
      priority: 5,
      text: "Stage=backCover. Return only compact back-cover JSON payload."
    }
  ];
}

function dedupeSections(sections: PromptSection[]): PromptSection[] {
  const byId = new Set<string>();
  const byText = new Set<string>();
  const out: PromptSection[] = [];
  for (const section of sections) {
    if (byId.has(section.id)) continue;
    const normalized = section.text.replace(/\s+/g, " ").trim().toLowerCase();
    if (byText.has(normalized)) continue;
    byId.add(section.id);
    byText.add(normalized);
    out.push(section);
  }
  return out;
}

function repeatedHeaderCount(prompt: string, header: string): number {
  return (prompt.match(new RegExp(header.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")) ?? []).length;
}

function assertNoStacking(prompt: string, mode: PromptMode) {
  const targets = ["ROLE:", "GLOBAL CONSTRAINTS", "STORY ENGINE"];
  for (const target of targets) {
    if (repeatedHeaderCount(prompt, target) > 1) {
      const error = new Error(`PROMPT_STACKING_DETECTED:${target}`);
      if (mode === "prod") throw error;
      throw error;
    }
  }
}

function stringifySpec(spec: PromptSpec, mode: PromptMode): { prompt: string; sectionIds: string[] } {
  const ordered = dedupeSections(spec.sections)
    .slice()
    .sort((a, b) => (a.priority === b.priority ? a.id.localeCompare(b.id) : a.priority - b.priority));
  const ids = ordered.map((section) => section.id);
  if (new Set(ids).size !== ids.length) {
    throw new Error("PROMPT_DUPLICATE_SECTION_HEADERS");
  }
  const blocks = [`### PROMPT_SPEC_VERSION: ${spec.version} ###`];
  for (const section of ordered) {
    blocks.push(`### ${section.id} ###\n${section.text}`);
  }
  blocks.push(`### output_schema ###\n${spec.outputSchemaText}`);
  const prompt = blocks.join("\n\n");
  const headerIds = Array.from(prompt.matchAll(/^###\s+([^#\n]+?)\s+###$/gm)).map((m) => m[1]?.trim() ?? "");
  if (new Set(headerIds).size !== headerIds.length) {
    throw new Error("PROMPT_DUPLICATE_SECTION_HEADERS");
  }
  assertNoStacking(prompt, mode);
  return { prompt, sectionIds: ordered.map((section) => section.id) };
}

export function buildStagePrompt(
  stage: PromptStage,
  context: PromptContext & { mode?: PromptMode }
): StagePromptBuild {
  const mode = normalizePromptMode(context.mode);
  const base = buildBaseSpec(context);
  const withStage = {
    ...base,
    sections: [...stageDelta(stage, context), ...base.sections]
  };
  const compacted = compactSpec(withStage, mode);
  const built = stringifySpec(compacted, mode);
  const hash = createHash("sha256").update(`${stage}|${mode}|${built.prompt}`).digest("hex");
  return {
    system: base.system,
    prompt: built.prompt,
    meta: {
      version: base.version,
      mode,
      hash,
      sectionIds: built.sectionIds,
      charLen: built.prompt.length
    }
  };
}
