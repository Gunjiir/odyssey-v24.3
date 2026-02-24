import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { toPromptArtStyle } from "../styles/visualStyles.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PLACEHOLDER_REGEX = /\{\{\s*([A-Z0-9_]+)\s*\}\}/g;

function loadTemplate(filename: string): string {
  const candidatePaths = [
    path.resolve(__dirname, "../../../dist/src/generation/prompts", filename),
    path.resolve(__dirname, "prompts", filename),
    path.resolve(process.cwd(), "dist/src/generation/prompts", filename),
    path.resolve(process.cwd(), "src/domain/generation/prompts", filename)
  ];
  for (const filePath of candidatePaths) {
    if (existsSync(filePath)) {
      return readFileSync(filePath, "utf8");
    }
  }
  // Legacy template files are optional in local dev; keep pipeline running.
  if (filename === "master_story.txt") {
    return "STORY_INPUT_JSON:\n{{GENERATION_INPUT_JSON}}";
  }
  if (filename === "master_image.txt") {
    return "IMAGE_INPUT_JSON:\n{{GENERATION_INPUT_JSON}}\nPAGE:\n{{PAGE_NUMBER}}\n{{PAGE_DIRECTIVE_JSON}}";
  }
  if (filename === "master_workbook.txt") {
    return "WORKBOOK_INPUT_JSON:\n{{GENERATION_INPUT_JSON}}";
  }
  throw new Error(`Prompt template not found: ${filename}`);
}

function compileTemplate(template: string, variables: Record<string, unknown>): string {
  const required = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_REGEX)) {
    if (match[1]) required.add(match[1]);
  }
  const missing = Array.from(required).filter((key) => variables[key] === undefined);
  if (missing.length) {
    throw new Error(`Missing prompt variables: ${missing.join(", ")}`);
  }
  const rendered = template.replace(PLACEHOLDER_REGEX, (_, key: string) => {
    const value = variables[key];
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    return JSON.stringify(value);
  });
  const leftovers = Array.from(rendered.matchAll(PLACEHOLDER_REGEX)).map((match) => match[1]);
  if (leftovers.length) {
    throw new Error(`Unresolved placeholders: ${leftovers.join(", ")}`);
  }
  return rendered;
}

function mapGenerationInputForPrompts(gen: unknown): unknown {
  if (!gen || typeof gen !== "object") return gen;
  const clone = JSON.parse(JSON.stringify(gen));
  if (clone.visual && typeof clone.visual === "object") {
    clone.visual.style = toPromptArtStyle(clone.visual.style);
  }
  return clone;
}

export function compileStoryPrompt(gen: unknown): string {
  const template = loadTemplate("master_story.txt");
  const mapped = mapGenerationInputForPrompts(gen);
  return compileTemplate(template, {
    GENERATION_INPUT_JSON: JSON.stringify(mapped, null, 2)
  });
}

export function compileImagePrompt(gen: unknown, pageDirective: unknown, pageNumber: number): string {
  const template = loadTemplate("master_image.txt");
  const mapped = mapGenerationInputForPrompts(gen);
  return compileTemplate(template, {
    GENERATION_INPUT_JSON: JSON.stringify(mapped, null, 2),
    PAGE_DIRECTIVE_JSON: JSON.stringify(pageDirective, null, 2),
    PAGE_NUMBER: pageNumber
  });
}

export function compileWorkbookPrompt(gen: unknown): string {
  const template = loadTemplate("master_workbook.txt");
  const mapped = mapGenerationInputForPrompts(gen);
  return compileTemplate(template, {
    GENERATION_INPUT_JSON: JSON.stringify(mapped, null, 2)
  });
}
