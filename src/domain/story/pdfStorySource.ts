import type { GenerationInputV1 } from "../generation/generationInput.js";
import { normalizeStoryOutput } from "../generation/normalizeStoryOutput.js";
import { assertStoryOutputForInput } from "../validation/storedJson.js";

type OrderLikeStorySource = {
  storyJson?: unknown;
  generationPromptJson?: unknown;
  metadata?: unknown;
};

type StoryPageInput = {
  page?: number | null;
  text?: string | null;
};

type StructuralPattern = {
  label: string;
  regex: RegExp;
  normalized: boolean;
};

const STRUCTURAL_PDF_PATTERNS: StructuralPattern[] = [
  { label: "Le heros", regex: /\ble heros\b/i, normalized: true },
  { label: "premiere tentative echoue", regex: /\bpremiere tentative echoue\b/i, normalized: true },
  { label: "Acte <n>", regex: /\bacte\s*\d+\b/i, normalized: true },
  { label: "beat", regex: /\bbeat\b/i, normalized: true },
  { label: "{{...}}", regex: /{{.*}}/, normalized: false }
];

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function normalizeForStructuralScan(value: string): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function compactPreview(value: string, max = 200): string {
  const compact = String(value ?? "").replace(/\s+/g, " ").trim();
  if (compact.length <= max) return compact;
  return `${compact.slice(0, max)}...`;
}

function readMetaVersion(orderLike: OrderLikeStorySource): string | null {
  const prompt = asRecord(orderLike.generationPromptJson);
  const metadata = asRecord(orderLike.metadata);
  const storyMeta = asRecord(metadata.storyMeta);
  const qaMeta = asRecord(metadata.qa);
  const candidate =
    (typeof prompt.storyPromptVersion === "string" && prompt.storyPromptVersion.trim()) ||
    (typeof storyMeta.version === "string" && storyMeta.version.trim()) ||
    (typeof qaMeta.storyVersion === "string" && qaMeta.storyVersion.trim()) ||
    null;
  return candidate;
}

export type PdfStructuralViolation = {
  page: number;
  pattern: string;
  excerpt: string;
};

export type ResolvedPdfStoryFinal = {
  story: ReturnType<typeof normalizeStoryOutput>;
  storyPages: Array<{ page: number; text: string }>;
  storyScenes: Array<{ spread: number; blocks: string[] }>;
  sourceField: "metadata.finalStoryJson";
  sourceKeys: string[];
  metaVersion: string | null;
  page1Preview: string;
};

export function resolvePdfStoryFinalFromOrder(params: {
  orderLike: OrderLikeStorySource;
  generationInput: GenerationInputV1;
}): ResolvedPdfStoryFinal {
  const metadata = asRecord(params.orderLike.metadata);
  const finalStorySource = metadata.finalStoryJson;
  if (!finalStorySource) {
    const err = new Error("FINAL_STORY_JSON_MISSING");
    (err as any).code = "FINAL_STORY_JSON_MISSING";
    throw err;
  }
  const story = normalizeStoryOutput(
    assertStoryOutputForInput(finalStorySource, params.generationInput)
  );
  const storyScenes = Array.isArray((story as any).scenes)
    ? (story as any).scenes.map((scene: any) => ({
        spread: Number(scene.spread),
        blocks: Array.isArray(scene.blocks) ? scene.blocks.map((block: unknown) => String(block ?? "")) : []
      }))
    : [];
  const storyPages = Array.isArray(story.pages)
    ? story.pages.map((page) => ({
        page: Number(page.page),
        text: typeof page.text === "string" ? page.text : ""
      }))
    : [];
  const source = finalStorySource;
  const sourceKeys =
    source && typeof source === "object" && !Array.isArray(source)
      ? Object.keys(source as Record<string, unknown>).sort()
      : [];
  const firstPageText = storyPages.find((page) => page.page === 1)?.text ?? storyPages[0]?.text ?? "";

  return {
    story,
    storyPages,
    storyScenes,
    sourceField: "metadata.finalStoryJson",
    sourceKeys,
    metaVersion: readMetaVersion(params.orderLike),
    page1Preview: compactPreview(firstPageText)
  };
}

export function findPdfStructuralViolations(storyPages: StoryPageInput[]): PdfStructuralViolation[] {
  const violations: PdfStructuralViolation[] = [];
  for (const page of storyPages) {
    const pageNumber = typeof page?.page === "number" ? page.page : -1;
    const rawText = String(page?.text ?? "");
    const normalizedText = normalizeForStructuralScan(rawText);
    for (const pattern of STRUCTURAL_PDF_PATTERNS) {
      const haystack = pattern.normalized ? normalizedText : rawText;
      if (!pattern.regex.test(haystack)) continue;
      violations.push({
        page: pageNumber,
        pattern: pattern.label,
        excerpt: compactPreview(rawText, 160)
      });
      break;
    }
  }
  return violations;
}
