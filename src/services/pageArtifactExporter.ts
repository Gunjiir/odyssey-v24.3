import { promises as fs } from "node:fs";
import path from "node:path";
import type { GenerationInputV1 } from "../domain/generation/generationInput.js";
import { env } from "../infra/env.js";
import { generateImagePrompt } from "./imagePromptGenerator.js";
import { getImageModeForPage } from "../config/imagePlan.js";
import { composeImagePromptWithMode, type ImageMode } from "../domain/prompts/image.modeBlocks.v1.js";

type StoryPage = {
  page?: number;
  pageNumber?: number;
  text?: string | null;
  [key: string]: unknown;
};

type StorySummary = {
  page?: number;
  beat_tag?: string | null;
  short_summary?: string | null;
  [key: string]: unknown;
};

type StoryLike = {
  pages?: StoryPage[];
  page_summaries?: StorySummary[];
  [key: string]: unknown;
};

type ExportParams = {
  orderId: string;
  orderNumber?: string | null;
  generationInput: GenerationInputV1;
  story: StoryLike;
  seasonId?: string | null;
  styleToken: string;
  universe: string;
  childAvatarRef: string;
};

function normalizePages(story: StoryLike): Array<{ page: number; text: string }> {
  const pages = Array.isArray(story?.pages) ? story.pages : [];
  return pages
    .map((page, idx) => {
      const pageNumber = Number(page?.page ?? page?.pageNumber ?? idx + 1);
      const text = typeof page?.text === "string" ? page.text : "";
      return { page: pageNumber, text };
    })
    .filter((page) => Number.isFinite(page.page) && page.page > 0);
}

function buildSummaryMap(story: StoryLike): Map<number, StorySummary> {
  const map = new Map<number, StorySummary>();
  const summaries = Array.isArray(story?.page_summaries) ? story.page_summaries : [];
  for (const summary of summaries) {
    const page = Number(summary?.page);
    if (Number.isFinite(page) && page > 0) map.set(page, summary);
  }
  return map;
}

function padPage(page: number): string {
  return String(Math.max(1, Math.trunc(page))).padStart(2, "0");
}

function inferSceneIntent(params: { summary?: StorySummary; pageText: string }): string {
  const beat = typeof params.summary?.beat_tag === "string" ? params.summary.beat_tag.trim() : "";
  if (beat) return beat;
  return params.pageText.slice(0, 220).trim() || "scene narrative";
}

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

export async function exportPageArtifacts(params: ExportParams): Promise<{
  baseDir: string;
  printablePages: number;
  storyPages: number;
}> {
  const pages = normalizePages(params.story);
  const summaryMap = buildSummaryMap(params.story);
  const printablePages = pages.length;
  const rootDir = path.resolve(
    process.cwd(),
    env.STORAGE_LOCAL_DIR,
    "orders",
    params.orderId,
    "exports",
    "page-artifacts"
  );
  const storyDir = path.join(rootDir, "story");
  const promptDir = path.join(rootDir, "prompts");
  const replicateDir = path.join(rootDir, "replicate");

  await Promise.all([ensureDir(storyDir), ensureDir(promptDir), ensureDir(replicateDir)]);

  const fullStoryText = pages.map((page) => `Page ${page.page}\n${page.text}\n`).join("\n");
  await fs.writeFile(path.join(storyDir, "story-full.txt"), fullStoryText, "utf8");

  await fs.writeFile(
    path.join(rootDir, "manifest.json"),
    JSON.stringify(
      {
        orderId: params.orderId,
        orderNumber: params.orderNumber ?? null,
        createdAt: new Date().toISOString(),
        storyPages: pages.length,
        printablePages
      },
      null,
      2
    ),
    "utf8"
  );

  for (const page of pages) {
    const pageId = padPage(page.page);
    await fs.writeFile(path.join(storyDir, `page-${pageId}.story.txt`), page.text || "", "utf8");
  }

  for (const page of pages) {
    const pageIndex = Math.max(0, page.page - 1);
    const pageId = padPage(page.page);
    const summary = summaryMap.get(page.page);
    const mode = getImageModeForPage(pageIndex, printablePages) as ImageMode;
    const basePrompt = await generateImagePrompt({
      pageData: {
        pageNumber: page.page,
        text: page.text,
        sceneIntent: inferSceneIntent({ summary, pageText: page.text }),
        externalChallenge: null,
        internalChallenge: null,
        secondaryCharacters: []
      },
      styleToken: params.styleToken,
      universe: params.universe,
      season: params.seasonId ?? undefined,
      childAvatarRef: params.childAvatarRef
    });
    const prompt = composeImagePromptWithMode(basePrompt, mode);

    const promptTxt = [
      `ORDER_ID=${params.orderId}`,
      `ORDER_NUMBER=${params.orderNumber ?? ""}`,
      `PAGE=${page.page}`,
      `MODE=${mode}`,
      "",
      "STORY_TEXT:",
      page.text ?? "",
      "",
      "FORM_INPUT_JSON:",
      JSON.stringify(params.generationInput, null, 2),
      "",
      "IMAGE_PROMPT:",
      prompt
    ].join("\n");
    await fs.writeFile(path.join(promptDir, `page-${pageId}.prompt.txt`), promptTxt, "utf8");

    const replicatePayload = {
      version: "1.0",
      orderId: params.orderId,
      orderNumber: params.orderNumber ?? null,
      page: page.page,
      mode,
      model: env.REPLICATE_MODEL_IMAGE_BASE ?? env.REPLICATE_MODEL ?? "stability-ai/sdxl",
      input: {
        prompt,
        width: 1024,
        height: 1024
      },
      context: {
        styleToken: params.styleToken,
        universe: params.universe,
        seasonId: params.seasonId ?? null,
        childAvatarRef: params.childAvatarRef,
        storyText: page.text ?? "",
        generationInput: params.generationInput
      }
    };
    await fs.writeFile(
      path.join(replicateDir, `page-${pageId}.replicate.json`),
      JSON.stringify(replicatePayload, null, 2),
      "utf8"
    );
  }

  return { baseDir: rootDir, printablePages, storyPages: pages.length };
}
